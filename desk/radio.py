"""Read-only production gate. No speech or billing endpoint is called."""

import datetime as dt
import json
import os
from pathlib import Path
import ctypes as ct
from urllib import request

from difflib import SequenceMatcher
import re

VOICE = "iP95p4xoKVk53GoZ742B"
END = dt.date(2026, 12, 31)
RESET = 1799899641
RESERVE, WARNING, CAP = 5000, 10000, 2500
RECURRING = False
BASE = Path(os.environ.get("LOCALAPPDATA", ".")) / "LocalJagoff" / "NewsDesk"


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise PermissionError()


class Blob(ct.Structure):
    _fields_ = [("size", ct.c_uint32), ("ptr", ct.c_void_p)]


def subscription():
    encrypted = bytes.fromhex(
        (BASE / "eleven-news.dpapi").read_text("utf-8-sig").strip()
    )
    buffer = ct.create_string_buffer(encrypted)
    blob = Blob(len(encrypted), ct.addressof(buffer))
    plain = Blob()
    if not ct.windll.crypt32.CryptUnprotectData(
        ct.byref(blob), None, None, None, None, 1, ct.byref(plain)
    ):
        raise PermissionError()
    try:
        key = ct.string_at(plain.ptr, plain.size).decode("utf-16-le")
        req = request.Request(
            "https://api.elevenlabs.io/v1/user/subscription",
            headers={"xi-api-key": key},
        )
        with request.build_opener(NoRedirect()).open(req, timeout=8) as stream:
            return json.load(stream)
    finally:
        ct.memset(plain.ptr, 0, plain.size)
        ct.windll.kernel32.LocalFree(ct.c_void_p(plain.ptr))


def status(info, today, used=0):
    reset = int(info["next_character_count_reset_unix"])
    left = int(info["character_limit"]) - int(info["character_count"])
    used += (405 + 463 + 206) if reset == RESET else 0
    budget = max(0, min(CAP - used, left - RESERVE))
    locked = (
        info.get("allowed_to_extend_character_limit") is not False
        or info.get("can_extend_character_limit") is not False
        or info.get("status") != "active"
    )
    if locked or today > END:
        budget = 0
    return dict(
        remaining=left,
        available=budget,
        cap=CAP,
        reserve=RESERVE,
        warning=left < WARNING,
        reset=reset,
        retired=today > END,
        recurring=False,
        locked=locked,
    )


def dashboard():
    try:
        today = dt.datetime.now(dt.timezone.utc).date()
        return status(subscription(), today)
    except Exception:
        return dict(warning=True, available=0, recurring=False, offline=True)


def plan(draft, archive, balance):
    # Treat punctuation, casing and small copy edits as the same recording.
    clean = lambda t: " ".join(re.findall(r"\w+", t.casefold()))
    for r in archive:
        if (draft["edition"], draft["date"]) != (r["edition"], r["date"]):
            continue
        a, b = clean(draft["transcript"]), clean(r["transcript"])
        if a == b or (
            not draft.get("verifiedCorrection")
            and SequenceMatcher(None, a, b, autojunk=False).ratio() >= 0.90
        ):
            return "reuse"
        if not (draft.get("verifiedCorrection") or draft.get("significantUpdate")):
            return "review"
    if not draft.get("approved") or draft.get("voiceId") != VOICE:
        return "review"
    if (
        balance.get("offline")
        or balance.get("retired")
        or balance.get("locked")
        or len(draft["transcript"]) > balance.get("available", 0)
    ):
        return "text"
    if not RECURRING:
        return "manual review"
    return "review"
