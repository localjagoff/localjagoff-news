import unittest
from unittest.mock import patch
from urllib.error import HTTPError
import collect as c


class News(unittest.TestCase):
    def setUp(self):
        self.s = dict(
            id="local",
            url="https://www.wtae.com/local-news-rss",
            name="WTAE",
            minutes=10,
            kind="rss",
        )
        self.a = c.article(
            self.s, "Fire aboard Gateway Clipper boat", "https://www.wtae.com/1", c.NOW
        )

    def test_duplicates(self):
        b = c.article(
            self.s,
            "Fire crews attend Gateway Clipper boat",
            "https://www.wtae.com/2",
            c.NOW,
        )
        result = c.index([self.a, b, b], {"edits": {}})
        self.assertEqual(len(result), 1)
        self.assertEqual(len(result[0]["links"]), 2)

    def test_expire(self):
        self.a["date"] = c.iso(c.NOW - 4 * 86400)
        self.assertFalse(c.index([self.a], {"edits": {}}))

    def test_hidden(self):
        self.assertFalse(
            c.index([self.a], {"edits": {"https://www.wtae.com/1": {"hidden": True}}})
        )

    def test_bad(self):
        self.assertFalse(c.article(self.s, "Test unsafe URL", "javascript:0", c.NOW))
        self.assertRaises(ValueError, c.parse, self.s, b"<!DOCTYPE a>")

    def test_backoff(self):
        for code in [304, 429, 503]:
            with patch.object(
                c,
                "get",
                side_effect=HTTPError("", code, "", {"Retry-After": "3600"}, None),
            ):
                h, a = c.refresh(
                    self.s, dict(key=c.uid(self.s["url"]), interval=10), False, [self.a]
                )
                self.assertEqual(a, [self.a])
                if code != 304:
                    self.assertGreaterEqual(h["next"], c.NOW + 3600)
                else:
                    self.assertEqual(h["fail"], 0)

    def test_brief(self):
        self.assertEqual(len(c.briefing([self.a], {})["editions"]), 3)

    def test_weather(self):
        b = c.json.dumps(
            {
                "properties": {
                    "temperature": {"unitCode": "wmoUnit:degC", "value": 10},
                    "timestamp": c.iso(c.NOW),
                    "textDescription": "Clear",
                }
            }
        )
        self.assertEqual(c.parse({"kind": "obs"}, b)["f"], 50)

    def test_dont_poll(self):
        with patch.object(c, "get") as get:
            c.refresh(
                self.s,
                dict(key=c.uid(self.s["url"]), interval=10, next=c.NOW + 30),
                False,
                [self.a],
            )
            get.assert_not_called()
