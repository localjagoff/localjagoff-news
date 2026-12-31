"""Local owner desk. No listener beyond 127.0.0.1 and no public write API."""

import base64, datetime, hmac, json, os, re, secrets, subprocess, time, webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib import request, parse, error
from socket import getaddrinfo
import ipaddress, runpy

ROOT = Path(__file__).resolve().parent
PRIVATE = Path(os.environ.get("LOCALAPPDATA", ROOT)) / "LocalJagoff" / "NewsDesk"
API = "https://api.github.com/repos/localjagoff/localjagoff-news"
NEWS = "https://news.localjagoff.com/api/news.json"
RADIO = runpy.run_path(str(ROOT / "radio.py"))
FEATURES = [
    "Comment of the Day",
    "Jagoff of the Day",
    "Facebook University",
    "Armchair Coaches",
    "Yinz Actually Said That?",
    "Meanwhile, in Pittsburgh",
]
TOKEN = secrets.token_urlsafe(36)
START = time.monotonic()


def require(v):
    if not v:
        raise ValueError("Invalid value")


def auth():
    git = (
        Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
        / "Git"
        / "cmd"
        / "git.exe"
    )
    p = subprocess.run(
        [str(git), "credential", "fill"],
        cwd=os.environ.get("SystemRoot", r"C:\Windows"),
        input="protocol=https\nhost=github.com\nusername=localjagoff\n\n",
        text=True,
        capture_output=True,
        timeout=18,
        env={**os.environ, "GCM_INTERACTIVE": "never", "GIT_TERMINAL_PROMPT": "0"},
    )
    key = dict(line.split("=", 1) for line in p.stdout.splitlines() if "=" in line).get(
        "password"
    )
    require(key)
    headers = {
        "Authorization": "Bearer " + key,
        "Accept": "application/vnd.github+json",
    }
    if (
        fetch("https://api.github.com/user", headers)["login"] != "localjagoff"
        or not fetch(API, headers)["permissions"]["push"]
    ):
        raise PermissionError()
    return headers


def fetch(url, headers=None, obj=None):
    data = None if obj is None else json.dumps(obj).encode()
    r = request.Request(
        url,
        data,
        {
            "User-Agent": "LocalJagoff-Owner",
            "Content-Type": "application/json",
            **(headers or {}),
        },
        method="GET" if data is None else "PUT",
    )
    with request.urlopen(r, timeout=17) as f:
        return json.load(f)


def safe(url):
    u = parse.urlsplit(url)
    require(
        u.scheme == "https"
        and u.hostname
        and not u.username
        and not u.password
        and u.port in (None, 443)
        and not re.search(r"[\s\\]", url)
    )
    return u.hostname


def validate(c):
    require(
        set(c["shop"]) == {"title", "url", "enabled"}
        and all(isinstance(x, str) for x in c["sections"].values())
    )
    require(set(c) == {"enabled", "sources", "sections", "edits", "posts", "shop"})
    require(
        type(c["enabled"]) is bool and safe(c["shop"]["url"]) == "www.localjagoff.com"
    )
    require(len(c["sources"]) <= 24 and len(c["posts"]) <= 300)
    ids = set()
    for s in c["sources"]:
        require(set(s) == {"id", "url", "name", "kind", "minutes", "enabled"})
        require(re.fullmatch("[a-z0-9_-]{2,25}", s["id"]) and s["id"] not in ids)
        ids.add(s["id"])
        require(
            s["kind"] in ("rss", "press", "obs", "forecast", "alert")
            and type(s["minutes"]) is int
            and 5 <= s["minutes"] <= 1440
        )
        host = safe(s["url"])
        require(
            all(ipaddress.ip_address(a[4][0]).is_global for a in getaddrinfo(host, 443))
        )
        require(not re.search("token|password|api[_-]?key|secret", s["url"], re.I))
    for key, v in c["edits"].items():
        require(
            set(v)
            <= {
                "title",
                "summary",
                "body",
                "category",
                "pin",
                "hidden",
                "breaking",
                "correction",
                "commentary",
                "until",
            }
        )
        if "body" in v:
            require(
                isinstance(v["body"], list)
                and len(v["body"]) <= 12
                and all(isinstance(x, str) and len(x) < 4000 for x in v["body"])
            )
        if v.get("until"):
            datetime.datetime.fromisoformat(v["until"])
    for p in c["posts"]:
        if "body" in p:
            require(
                isinstance(p["body"], list)
                and len(p["body"]) <= 12
                and all(isinstance(x, str) and len(x) < 4000 for x in p["body"])
            )
        require(
            set(p)
            <= {
                "id",
                "feature",
                "body",
                "date",
                "title",
                "summary",
                "category",
                "links",
                "commentary",
                "pin",
                "breaking",
                "until",
            }
        )
        require(
            re.fullmatch("[a-f0-9]{16}", p["id"])
            and p["category"] in c["sections"]
            and p["title"].strip()
        )
        datetime.datetime.fromisoformat(p["date"])
        for l in p["links"]:
            require(set(l) == {"name", "date", "url"})
            host = safe(l["url"])
            require(
                not re.search(r"(^|\.)(facebook\.com|fb\.com|fb\.watch)$", host, re.I)
            )
        if p["category"] == "reactions":
            require(p.get("feature") in FEATURES and not p.get("body"))
            evidence = next((a for a in queue() if a["id"] == p["id"]), None)
            require(
                evidence
                and evidence["status"] == "Approved"
                and evidence.get("feature") == p["feature"]
                and (p["summary"] or p["title"]) == evidence["public"]
                and evidence.get("caption", "") == p.get("commentary", "")
            )
            require(
                p["id"] not in c["edits"]
                and p["title"]
                == (
                    evidence["public"][:92] + "…"
                    if len(evidence["public"]) > 95
                    else evidence["public"]
                )
            )
            require(
                [l["url"] for l in p["links"]]
                == ([evidence["story"]] if evidence.get("story") else [])
            )
            require(
                not re.search(
                    r"@|https?://|\b\d{3}[- .]\d{3}[- .]\d{4}\b",
                    p["title"] + p["summary"] + p.get("commentary", ""),
                )
            )
    require(len(json.dumps(c)) < 350000)


def queue():
    return [
        json.loads(x.read_text(encoding="utf8"))
        for x in sorted(PRIVATE.glob("*.json"), reverse=True)
    ]


def save(d):
    require(
        set(d)
        <= {
            "id",
            "story",
            "post",
            "reaction",
            "source",
            "date",
            "joke",
            "status",
            "shot",
            "public",
            "caption",
            "feature",
        }
    )
    require(
        re.fullmatch("[a-f0-9]{16}", d["id"])
        and d["status"] in ("Pending", "Approved", "Rejected")
    )
    require(d.get("post") or d.get("reaction") or d.get("shot"))
    if d["status"] == "Approved":
        require(
            d.get("feature") in FEATURES
            and d.get("public", "").strip()
            and d.get("date")
            and d.get("source")
        )
        require(
            (
                d.get("shot")
                or (
                    d.get("post")
                    and re.search(r"(^|\.)facebook\.com$", safe(d["post"]))
                )
            )
            and (d.get("reaction") or d.get("shot"))
        )
    if d.get("shot"):
        require(
            re.fullmatch(
                r"data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]{1,6500000}",
                d["shot"],
            )
        )
    PRIVATE.mkdir(parents=True, exist_ok=True)
    path = PRIVATE / (d["id"] + ".json")
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(d), encoding="utf8")
    tmp.replace(path)


def inbox():
    return [
        json.loads(p.read_text("utf8"))
        for p in sorted(
            (PRIVATE / "dot").glob("*.json"),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )[:100]
    ]


def receive(d):
    require(
        isinstance(d, dict)
        and set(d) <= {"type", "text", "source", "date", "story", "post", "commentary"}
    )
    require(
        d["type"]
        in (
            "breaking",
            "research",
            "summary",
            "reaction",
            "commentary",
            "update",
            "script",
        )
    )
    require(
        all(isinstance(x, str) and 0 < len(x.strip()) <= 12000 for x in d.values())
        and d["text"].strip()
        and d["source"].strip()
    )
    require(datetime.datetime.fromisoformat(d["date"]).tzinfo is not None)
    for key in ("story", "post"):
        if key in d:
            safe(d[key])
    if d["type"] == "reaction":
        require(re.search(r"(^|\.)facebook\.com$", safe(d["post"])))
    elif d["type"] in ("breaking", "research", "summary", "update"):
        require(d.get("story"))
    folder = PRIVATE / "dot"
    folder.mkdir(parents=True, exist_ok=True)
    file = folder / (secrets.token_hex(12) + ".json")
    file.write_text(json.dumps(d), encoding="utf8")


def metrics():
    key = os.environ.get("LJ_NEWS_ANALYTICS_TOKEN")
    if not key:
        return {}
    headers = {"Authorization": "Bearer " + key}
    zone = fetch(
        "https://api.cloudflare.com/client/v4/zones?name=localjagoff.com", headers
    )["result"][0]["id"]
    now = datetime.datetime.now(datetime.timezone.utc)
    query = '{viewer{zones(filter:{zoneTag:"ZONE"}){httpRequestsAdaptiveGroups(limit:1000,filter:{datetime_geq:"START",datetime_lt:"END",clientRequestHTTPHost:"news.localjagoff.com",clientRequestPath:"/count.txt"}){count dimensions{clientRequestQuery}}}}}'
    q = (
        query.replace("ZONE", zone)
        .replace(
            "START",
            (now - datetime.timedelta(hours=23, minutes=59)).strftime(
                "%Y-%m-%dT%H:%M:%SZ"
            ),
        )
        .replace("END", now.strftime("%Y-%m-%dT%H:%M:%SZ"))
    )
    r = request.Request(
        "https://api.cloudflare.com/client/v4/graphql",
        json.dumps(dict(query=q)).encode(),
        {**headers, "Content-Type": "application/json"},
        method="POST",
    )
    with request.urlopen(r, timeout=10) as res:
        rows = json.load(res)["data"]["viewer"]["zones"][0][
            "httpRequestsAdaptiveGroups"
        ]
    result = {}
    for row in rows:
        event = parse.parse_qs(row["dimensions"]["clientRequestQuery"].lstrip("?")).get(
            "e", [""]
        )[0]
        if re.fullmatch("[a-z0-9-]{1,60}", event):
            result[event] = row["count"]
    return result


def action(path, obj):
    h = auth()
    if path == "/state":
        cfg = fetch(API + "/contents/settings.json", h)
        try:
            news = fetch(NEWS)
        except Exception:
            news = fetch("https://localjagoff.github.io/localjagoff-news/news.json")
        runs = fetch(API + "/actions/runs?per_page=5", h)["workflow_runs"]
        try:
            agg = metrics()
        except Exception:
            agg = {}
        return dict(
            metrics=agg,
            radio=RADIO["dashboard"](),
            features=FEATURES,
            inbox=inbox(),
            settings=json.loads(base64.b64decode(cfg["content"])),
            sha=cfg["sha"],
            news=news,
            queue=queue(),
            runs=[
                dict(
                    time=r["created_at"],
                    event=r["event"],
                    status=r["conclusion"] or r["status"],
                )
                for r in runs
            ],
        )
    if path == "/dot":
        receive(obj)
        return dict(inbox=inbox())
    if path == "/budget":
        return RADIO["dashboard"]()
    if path == "/quote":
        script = obj["transcript"].strip()
        require(
            0 < len(script) <= 5000
            and obj["edition"] in ("Morning", "Afternoon", "Evening")
        )
        datetime.date.fromisoformat(obj["date"])
        versions = fetch("https://news.localjagoff.com/audio/editions.json")
        limits = RADIO["dashboard"]()
        draft = dict(
            date=obj["date"],
            edition=obj["edition"],
            voiceId=RADIO["VOICE"],
            transcript=script,
            approved=True,
            significantUpdate=obj.get("significant") is True,
            verifiedCorrection=obj.get("correction") is True,
        )
        return dict(
            radio=limits,
            estimate=len(script),
            result=RADIO["plan"](draft, versions, limits),
        )
    if path == "/queue":
        save(obj)
        return dict(queue=queue())
    if path == "/publish":
        c = obj["settings"]
        validate(c)
        require(obj["reviewed"] is True)
        data = base64.b64encode(
            (json.dumps(c, ensure_ascii=False, indent=2) + "\n").encode()
        ).decode()
        res = fetch(
            API + "/contents/settings.json",
            h,
            dict(
                message="Owner editorial update",
                content=data,
                sha=obj["sha"],
                branch="main",
                committer={
                    "name": "Local Jagoff News",
                    "email": "localjagoff@users.noreply.github.com",
                },
            ),
        )
        return dict(sha=res["content"]["sha"], commit=res["commit"]["sha"])
    raise PermissionError()


class Desk(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(12)

    def log_message(self, *a):
        pass

    def send(self, status, d, mime="application/json"):
        b = d if isinstance(d, bytes) else json.dumps(d).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        )
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def host(self):
        return self.headers.get("Host") == "127.0.0.1:" + str(self.server.server_port)

    def do_GET(self):
        files = {
            "/": ("desk.html", "text/html"),
            "/desk.js": ("desk.js", "text/javascript"),
            "/desk.css": ("desk.css", "text/css"),
        }
        if not self.host() or self.path not in files:
            return self.send(404, {})
        f, t = files[self.path]
        self.send(200, (ROOT / f).read_bytes(), t)

    def do_POST(self):
        if (
            not self.host()
            or self.headers.get("Origin") != "http://" + self.headers["Host"]
            or not hmac.compare_digest(
                self.headers.get("Authorization", ""), "Bearer " + TOKEN
            )
            or time.monotonic() - START > 3600
        ):
            return self.send(
                403, dict(error="Private session required. Reopen News Desk.")
            )
        try:
            n = int(self.headers.get("Content-Length", "0"))
            require(
                0 < n <= 6800000
                and self.headers.get("Content-Type") == "application/json"
            )
            data = json.loads(self.rfile.read(n))
            if self.path == "/close":
                self.server.done = True
                return self.send(200, {})
            self.send(200, action(self.path, data))
        except error.HTTPError as e:
            self.send(
                409,
                dict(
                    error="Remote change or access error ("
                    + str(e.code)
                    + "). Reload the desk before editing."
                ),
            )
        except (ValueError, KeyError, TypeError):
            self.send(
                400,
                dict(
                    error="Check fields, URLs, intervals, dates, image size and GitHub login."
                ),
            )
        except Exception:
            self.send(
                403,
                dict(
                    error="Unable to verify the owner or load the index. Check Git Credential Manager and connectivity."
                ),
            )


def main():
    try:
        auth()
    except Exception:
        raise SystemExit(
            "Sign in to Git Credential Manager as localjagoff and try again."
        )
    with HTTPServer(("127.0.0.1", 0), Desk) as server:
        server.timeout = 1
        server.done = False
        print(
            "Local Jagoff News Desk PID",
            os.getpid(),
            "- Close this window to end the session.",
        )
        webbrowser.open("http://127.0.0.1:" + str(server.server_port) + "/#" + TOKEN)
        while not server.done and time.monotonic() - START < 3600:
            server.handle_request()


if __name__ == "__main__":
    main()
