import unittest, tempfile, datetime
from pathlib import Path
from unittest.mock import patch
from desk import desk, radio


class Budget(unittest.TestCase):
    def test_gate(self):
        info = dict(
            character_limit=131000,
            character_count=125555,
            next_character_count_reset_unix=radio.RESET,
            status="active",
            allowed_to_extend_character_limit=False,
            can_extend_character_limit=False,
        )
        today = datetime.date(2026, 12, 30)
        live = radio.status(info, today)
        self.assertEqual(live["available"], 445)
        self.assertTrue(live["warning"])
        self.assertFalse(live["recurring"])
        self.assertEqual(radio.status(info, datetime.date(2027, 1, 1))["available"], 0)
        self.assertEqual(
            radio.status(dict(info, can_extend_character_limit=True), today)[
                "available"
            ],
            0,
        )
        self.assertEqual(radio.status(info, today, 2000)["available"], 0)
        draft = dict(
            date="2026-12-30",
            edition="Evening",
            transcript="Overnight test. " * 60,
            approved=True,
            voiceId=radio.VOICE,
        )
        self.assertEqual(radio.plan(draft, [], live), "text")
        self.assertEqual(
            radio.plan(
                draft, [dict(draft, transcript=draft["transcript"].upper())], live
            ),
            "reuse",
        )
        with patch.object(radio, "subscription", side_effect=OSError):
            self.assertTrue(radio.dashboard()["offline"])


class Inbox(unittest.TestCase):
    def test_private(self):
        with tempfile.TemporaryDirectory() as d, patch.object(desk, "PRIVATE", Path(d)):
            a = dict(
                type="summary",
                text="Private material",
                date="2026-12-30T18:00:00-05:00",
                story="https://example.org/story",
                source="Test",
            )
            desk.receive(a)
            self.assertEqual(desk.inbox(), [a])
            self.assertEqual(desk.queue(), [])
            for bad in [
                dict(a, approved=True),
                dict(a, story="javascript:bad"),
                dict(a, type="reaction", post="https://fakefacebook.com/"),
            ]:
                with self.assertRaises(ValueError):
                    desk.receive(bad)
            r = dict(
                id="a" * 16,
                status="Approved",
                public="test",
                reaction="private",
                feature=desk.FEATURES[1],
                date=a["date"],
                source="Test",
            )
            with self.assertRaises(ValueError):
                desk.save(r)
            desk.save(dict(r, post="https://www.facebook.com/example"))
            self.assertEqual(len(desk.queue()), 1)
