import unittest, tempfile, threading, base64, json
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from pathlib import Path
from unittest.mock import patch
from desk import desk


class Owner(unittest.TestCase):
    def setUp(self):
        self.server = desk.HTTPServer(("127.0.0.1", 0), desk.Desk)
        self.url = "http://127.0.0.1:" + str(self.server.server_port)
        self.t = threading.Thread(
            target=self.server.serve_forever, args=(0.01,), daemon=True
        )
        self.t.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.t.join()

    def post(self, path="/state", data=None, token=None, origin=None):
        headers = {
            "Origin": origin or self.url,
            "Authorization": "Bearer " + (token or desk.TOKEN),
            "Content-Type": "application/json",
        }
        with urlopen(
            Request(self.url + path, json.dumps(data or {}).encode(), headers)
        ) as res:
            return json.load(res)

    def test_unauthorized(self):
        for kwargs in [dict(token="wrong"), dict(origin="https://example.org")]:
            with self.assertRaises(HTTPError) as cm:
                self.post(**kwargs)
            self.assertEqual(cm.exception.code, 403)
        with patch.object(desk, "auth", side_effect=PermissionError):
            with self.assertRaises(HTTPError) as cm:
                self.post()
            self.assertEqual(cm.exception.code, 403)

    def test_moderation(self):
        with (
            tempfile.TemporaryDirectory() as folder,
            patch.object(desk, "PRIVATE", Path(folder)),
            patch.object(desk, "auth", return_value={}),
            patch.object(desk, "fetch") as remote,
        ):
            draft = dict(
                id="abcde12345678901",
                reaction="PRIVATE",
                status="Pending",
                shot="data:image/png;base64,aGVsbG8=",
            )
            self.assertEqual(self.post("/queue", draft)["queue"][0], draft)
            remote.assert_not_called()
            with self.assertRaises(HTTPError):
                self.post("/queue", {**draft, "id": "../../file"})

    def test_reviewed(self):
        c = json.loads(Path("settings.json").read_bytes())
        with (
            patch.object(desk, "auth", return_value={}),
            patch.object(
                desk, "getaddrinfo", return_value=[(0, 0, 0, 0, ("1.1.1.1", 443))]
            ),
            patch.object(
                desk,
                "fetch",
                return_value={"commit": {"sha": "x"}, "content": {"sha": "y"}},
            ) as remote,
        ):
            d = dict(sha="prior", settings=c, reviewed=False)
            with self.assertRaises(HTTPError):
                self.post("/publish", d)
            remote.assert_not_called()
            self.assertEqual(
                self.post("/publish", {**d, "reviewed": True})["commit"], "x"
            )
            self.assertEqual(
                remote.call_args.args[0], desk.API + "/contents/settings.json"
            )
            self.assertEqual(
                json.loads(base64.b64decode(remote.call_args.args[2]["content"])), c
            )
            c["queue"] = ["SECRET"]
            with self.assertRaises(HTTPError):
                self.post("/publish", {**d, "reviewed": True})
            self.assertEqual(remote.call_count, 1)
