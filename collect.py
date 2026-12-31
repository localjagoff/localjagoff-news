"""Static Pittsburgh news index. No credentials or third-party packages needed on Ubuntu."""

import concurrent.futures, datetime as dt, email.utils, hashlib, html, ipaddress, json, os, re, socket, time
from zoneinfo import ZoneInfo
from pathlib import Path
import urllib.parse as up, urllib.request as req, urllib.error as err, xml.etree.ElementTree as ET

ETZ = ZoneInfo("America/New_York")
NOW = int(time.time())
API = "https://localjagoff.github.io/localjagoff-news/"
OUT = Path("dist")


def iso(t):
    return (
        dt.datetime.fromtimestamp(t, dt.timezone.utc).isoformat().replace("+00:00", "Z")
    )


def stamp(s):
    try:
        return int(dt.datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp())
    except ValueError:
        return int(email.utils.parsedate_to_datetime(s).timestamp())


def uid(s):
    return hashlib.sha256(s.encode()).hexdigest()[:16]


def clean(s):
    return " ".join(
        html.unescape(re.sub("<[^>]*>", " ", s or "")).replace("\ufeff", "").split()
    )[:300]


def valid(url):
    site = up.urlsplit(url)
    return (
        site.scheme == "https"
        and site.hostname
        and not site.username
        and site.port in (None, 443)
        and "\\" not in url
        and not re.search(r"\s", url)
    )


class NoRedirect(req.HTTPRedirectHandler):
    def redirect_request(self, *a):
        return None


def get(url, headers=None):
    assert valid(url)
    if not all(
        ipaddress.ip_address(x[4][0]).is_global
        for x in socket.getaddrinfo(up.urlsplit(url).hostname, 443)
    ):
        raise ValueError("not a public host")
    with req.build_opener(NoRedirect).open(
        req.Request(
            url,
            headers={
                "User-Agent": "LocalJagoffNews/1.0 (+https://news.localjagoff.com/)",
                **(headers or {}),
            },
        ),
        timeout=15,
    ) as r:
        b = r.read(2200001)
        if len(b) > 2200000:
            raise ValueError("body too large")
        return b, r.headers


def category(t, src=""):
    if src == "sports" or re.search(
        r"\b(steelers?|pens|penguins?|pirates?|pitt|penn state|wpial|panthers|pnc park|nfl|nhl)\b",
        t,
        re.I,
    ):
        return "sports"
    if re.search(
        r"\b(tunnel|parkway|traffic|detour|commut\w*|lane|roadway|tolling|I-\d+|turnpike|crash\w*|road clos\w*|bridge clos\w*|PRT)\b",
        t,
        re.I,
    ):
        return "traffic"
    if re.search(
        r"\b(concerts?|events?|festivals?|weekend|first night|celebration|ski|laurel mountain|parade|things to do|fireworks|ice rink|museum)\b",
        t,
        re.I,
    ):
        return "events"
    if re.search(
        r"\b(shooting|threat|dead|fugitive|fire|killed|missing|fatal|murder)\b", t, re.I
    ):
        return "latest"
    if (
        re.search(
            r"\b(restaurant|business|neighborhood|opens?|clos\w*|tea|cafe|pizza|bakery|bar|coffee|zoo|brewery|food|school)\b",
            t,
            re.I,
        )
        or src == "public"
    ):
        return "around"
    return "latest"


def article(s, t, u, d, by="", day=False):
    if not valid(u) or up.urlsplit(u).hostname != up.urlsplit(s["url"]).hostname:
        return
    t = clean(t)
    if len(t) < 9 or d > NOW + 60 or NOW - d > 7 * 86400:
        return
    if s["id"] == "pgh" and re.search(
        "mayor.{0,40}schedule|Public-Safety-Blotter", t + u, re.I
    ):
        return
    if s["id"] == "capital" and (
        not by or re.search("staff favorites|most read|commentary|opinion", t, re.I)
    ):
        return
    if s["id"] == "sports" and not re.search(
        r"Pitt\b|Pittsburgh|Steelers?|McCarthy|Allar|Penguins?|Pirates?|Penn State|WPIAL|Roethlisberger|Big Ben|Pitt Panthers|Steel City|Mason Rudolph|Crosby",
        t,
        re.I,
    ):
        return
    link = dict(
        name=s["name"], source=s["id"], url=u, date=iso(d), by=clean(by), day=day
    )
    return dict(
        id=uid(u),
        title=t,
        date=iso(d),
        day=day,
        category=category(t, s["id"]),
        links=[link],
    )


def parse(s, b):
    k = s["kind"]
    if k in ("obs", "forecast", "alert"):
        obj = json.loads(b)
        if k == "alert":
            return [
                dict(
                    title=x["properties"]["event"],
                    end=x["properties"]["expires"],
                    url="https://forecast.weather.gov/MapClick.php?lat=40.4406&lon=-79.9959",
                    severity=x["properties"]["severity"],
                )
                for x in obj["features"]
                if x["properties"]["status"] == "Actual"
                and x["properties"]["messageType"] != "Cancel"
                and stamp(x["properties"]["expires"]) > NOW
            ]
        p = obj["properties"]
        if k == "obs":
            v = p["temperature"]
            if (
                v["unitCode"] != "wmoUnit:degC"
                or not isinstance(v["value"], (float, int))
                or NOW - stamp(p["timestamp"]) > 7200
            ):
                raise ValueError("old observation")
            return dict(
                f=round(v["value"] * 1.8 + 32),
                text=p["textDescription"],
                date=p["timestamp"],
            )
        if not p["periods"] or stamp(p["periods"][0]["endTime"]) < NOW:
            raise ValueError("old forecast")
        return [
            {
                a: x[a]
                for a in (
                    "name",
                    "shortForecast",
                    "temperature",
                    "temperatureUnit",
                    "startTime",
                    "endTime",
                )
            }
            for x in p["periods"][:6]
        ]
    rows = []
    if k == "press":
        pairs = re.findall(
            r'<a\s+href="(https://[^"]+)"[^>]*>\s*<h[23][^>]*class="list-item-title"[^>]*>(.*?)</h[23]>(?:(?!</a>).)*?Published on\s+([A-Za-z]+ \d{1,2}, \d{4})',
            b.decode(),
            re.S | re.I,
        )
        if not pairs:
            raise ValueError("press layout")
        for u, t, d in pairs:
            rows.append(
                article(
                    s,
                    t,
                    html.unescape(u),
                    int(
                        dt.datetime.strptime(d, "%B %d, %Y")
                        .replace(tzinfo=ETZ)
                        .timestamp()
                    ),
                    day=True,
                )
            )
    else:
        if re.search(b"<!DOCTYPE|<!ENTITY", b, re.I):
            raise ValueError("unsafe xml")
        items = ET.fromstring(b).findall(".//item")
        if not items:
            raise ValueError("empty RSS")
        for x in items[:50]:
            try:
                rows.append(
                    article(
                        s,
                        x.findtext("title"),
                        x.findtext("link", "").strip(),
                        stamp(x.findtext("pubDate", "")),
                        x.findtext("{*}creator", ""),
                    )
                )
            except (ValueError, TypeError, OverflowError):
                continue
    return [r for r in rows if r]


def refresh(s, old, weather, prior):
    i = s["id"]
    h = old.copy() if old.get("key") == uid(s["url"]) else {}
    if h.get("interval") != s["minutes"]:
        h = {}
    if not h and old.get("key") != uid(s["url"]):
        prior = []
    if NOW < h.get("next", 0):
        return h, prior
    headers = {
        k: h[v]
        for k, v in [("If-None-Match", "etag"), ("If-Modified-Since", "modified")]
        if h.get(v)
    }
    h.update(
        key=uid(s["url"]),
        interval=s["minutes"],
        attempts=h.get("attempts", 0) + 1,
        checked=iso(NOW),
    )
    retry = 0
    if not prior and i not in ("alert", "city", "county"):
        headers = {}
    try:
        try:
            b, meta = get(s["url"], headers)
            value = parse(s, b)
            h.update(
                etag=meta.get("ETag"), modified=meta.get("Last-Modified"), bytes=len(b)
            )
        except err.HTTPError as e:
            if e.code != 304:
                delay = e.headers.get("Retry-After", "0")
                try:
                    retry = int(delay) if delay.isdigit() else stamp(delay) - NOW
                except Exception:
                    retry = 0
                raise
            value = prior
        h.update(
            success=iso(NOW),
            fail=0,
            error="",
            next=NOW + max(300, s["minutes"] * 60) - 30,
        )
        return h, value
    except Exception as e:
        n = h.get("fail", 0) + 1
        h.update(
            error=str(getattr(e, "code", type(e).__name__)),
            fail=n,
            errors=h.get("errors", 0) + 1,
            next=NOW
            + max(retry, min(21600, max(300, s["minutes"] * 60) * 2 ** min(5, n - 1))),
        )
        return h, prior


def tokens(t):
    return {
        w
        for w in re.findall(r"[a-z0-9]+", t.lower())
        if w
        not in "the in on of to with after and as by at for is a an police say says pittsburgh update officials over from".split()
    }


def same(a, b):
    if a["id"] == b["id"]:
        return True
    x, y = tokens(a["title"]), tokens(b["title"])
    if x == y and len(x) >= 3:
        return True
    if abs(stamp(a["date"]) - stamp(b["date"])) > 129600:
        return False
    if len(x & y) >= 4 and len(x & y) / len(x | y) >= 0.52:
        return True
    return {"gateway", "clipper", "fire"} <= x & y and abs(
        stamp(a["date"]) - stamp(b["date"])
    ) < 86400


def index(rows, c):
    stories = []
    for a in sorted(rows, key=lambda x: x["date"], reverse=True):
        edit = c["edits"].get(
            a["id"],
            c["edits"].get(a["links"][0]["url"], {})
            if a["links"] and a["links"][0].get("source")
            else {},
        )
        if edit.get("hidden") or (a.get("until") and stamp(a["until"]) <= NOW):
            continue
        if edit.get("until") and stamp(edit["until"]) <= NOW:
            continue
        a = {**a, **edit, "links": list(a["links"])}
        ttl = (
            7 * 86400
            if a["category"] in ["events", "around", "jagoff", "reactions"]
            else 72 * 3600
        )
        if stamp(a["date"]) + ttl < NOW:
            continue
        a["expires"] = iso(
            min(
                stamp(a["date"]) + ttl,
                stamp(a["until"]) if a.get("until") else NOW + ttl,
            )
        )
        if a.get("breaking") and (a.get("day") or NOW - stamp(a["date"]) > 3600):
            a["breaking"] = False
        other = next(
            (
                x
                for x in stories
                if x["id"] == a["id"] or (a["category"] != "reactions" and same(x, a))
            ),
            None,
        )
        if other:
            other["links"] += [
                l
                for l in a["links"]
                if l["url"] not in {j["url"] for j in other["links"]}
            ]
        else:
            stories.append(a)
    return sorted(stories, key=lambda x: not x.get("pin", False))[:110]


def briefing(stories, wx):
    now = dt.datetime.fromtimestamp(NOW, ETZ)
    editions = {}
    eligible = [
        a
        for a in stories
        if not a.get("day")
        and NOW - stamp(a["date"]) < 86400
        and a["category"] not in ("odd", "jagoff", "reactions", "traffic")
    ]
    for name, order in [
        ("Morning", ["latest", "around", "sports"]),
        ("Afternoon", ["around", "latest", "events"]),
        ("Evening", ["events", "sports", "latest"]),
    ]:
        chosen = []
        for cat in order:
            item = next((a for a in eligible if a["category"] == cat), None)
            if item:
                chosen.append(item)
        chosen += [x for x in eligible if x not in chosen][: 4 - len(chosen)]
        sentences = [
            f"Good {name.lower()}, Pittsburgh. Here's your Local Jagoff roundup for {now.strftime('%A, %B')} {now.day}."
        ]
        if wx.get("obs") and NOW - stamp(wx["obs"]["date"]) < 5400:
            sentences.append(
                f"At Allegheny County Airport, it's {wx['obs']['f']} degrees Fahrenheit."
            )
        for a in chosen:
            credit = a["links"][0]["name"] if a["links"] else "Local Jagoff"
            spoken = a.get("summary") or a["title"]
            if len(spoken) > 235:
                spoken = a["title"]
            sentences.append(f"From {credit}. " + spoken.rstrip(".") + ".")
        if not chosen:
            sentences.append("No fresh headlines are available for this edition.")
        editions[name] = dict(text=" ".join(sentences), ids=[x["id"] for x in chosen])
    return dict(
        updated=iso(NOW),
        edition="Morning"
        if now.hour < 12
        else ("Afternoon" if now.hour < 17 else "Evening"),
        editions=editions,
    )


def run():
    c = json.loads(Path("settings.json").read_text(encoding="utf8"))
    try:
        prev = json.loads(get(API + "headlines.json")[0])
    except Exception:
        prev = (
            json.loads((OUT / "headlines.json").read_bytes())
            if (OUT / "headlines.json").exists()
            else {}
        )
    health = {}
    wx = {}
    rows = []
    if not prev and not c["enabled"]:
        raise RuntimeError("Previous index unavailable while paused")
    active = [s for s in c["sources"] if s["enabled"]]

    def task(s):
        i = s["id"]
        prior = prev.get("raw", {}).get(i, [])

        if not c["enabled"]:
            return prev.get("health", {}).get(i, {}), prior
        return refresh(s, prev.get("health", {}).get(i, {}), False, prior)

    raw = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        for s, (h, value) in zip(active, pool.map(task, active)):
            i = s["id"]
            h["name"] = s["name"]
            health[i] = h
            raw[i] = value
            if s["kind"] in ("obs", "alert", "forecast"):
                if (
                    value
                    and h.get("success")
                    and NOW - stamp(h["success"]) < (900 if i == "alert" else 7200)
                ):
                    wx[i] = value
            else:
                rows += value
            print(i, h.get("error") or "ok", len(value))
    if (
        c["enabled"]
        and not prev
        and not rows
        and any(s["kind"] == "rss" for s in active)
        and not any(
            health[s["id"]].get("success") for s in active if s["kind"] == "rss"
        )
    ):
        raise RuntimeError("No cached index or usable RSS response")
    stories = index(rows + c["posts"], c)
    brief = briefing(stories, wx)
    data = dict(
        updated=iso(NOW),
        paused=not c["enabled"],
        health=health,
        stories=stories,
        weather=wx,
        brief=brief,
        sections=c["sections"],
        shop=c["shop"],
    )
    # Keep only visible entries as conditional-request fallback. Removed material must not reappear.
    known = {x["url"] for a in stories for x in a["links"]}
    for s in active:
        i = s["id"]
        if s["kind"] in ("rss", "press"):
            raw[i] = [a for a in raw[i] if a["links"][0]["url"] in known]
    if (
        not stories
        and c["enabled"]
        and active
        and not any(h.get("success") for h in health.values())
    ):
        raise RuntimeError("No valid sources")
    OUT.mkdir(exist_ok=True)
    for k, v in [
        ("headlines", {**data, "raw": raw}),
        ("briefing", brief),
        ("news", data),
    ]:
        (OUT / (k + ".json")).write_text(
            json.dumps(v, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
        )
    print(len(stories), "stories,", (OUT / "news.json").stat().st_size, "bytes")


if __name__ == "__main__":
    print("collector pid", os.getpid())
    run()
