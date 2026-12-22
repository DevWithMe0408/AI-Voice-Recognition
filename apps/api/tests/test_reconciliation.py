import unicodedata

from app.schemas.domain import TimedToken
from app.services.reconciliation import reconcile_tokens


def _tok(
    tok_id: str,
    text: str,
    start_ms: int,
    end_ms: int,
    lock_state: str = "AUTO",
) -> TimedToken:
    return TimedToken(
        id=tok_id,
        text=text,
        startMs=start_ms,
        endMs=end_ms,
        lockState=lock_state,  # type: ignore[arg-type]
    )


def test_reconcile_preserves_user_locked_and_upgrades_auto_spans():
    pass1 = [
        _tok("p1-1", "Hôm ", 0, 400, "AUTO"),
        _tok("p1-2", "nay ", 400, 800, "AUTO"),
        _tok("p1-3", "Dijkstra ", 800, 1600, "USER_LOCKED"),
        _tok("p1-4", "rất ", 1600, 2000, "AUTO"),
        _tok("p1-5", "quan trọng", 2000, 2600, "AUTO"),
    ]
    pass2 = [
        _tok("p2-1", "Hôm ", 0, 380),
        _tok("p2-2", "nay ", 380, 790),
        _tok("p2-3", "đai ", 810, 1150),
        _tok("p2-4", "tra ", 1150, 1550),
        _tok("p2-5", "rất ", 1610, 1980),
        _tok("p2-6", "quan ", 1980, 2250),
        _tok("p2-7", "trọng.", 2250, 2620),
    ]

    merged = reconcile_tokens(pass1, pass2)

    assert [t.text for t in merged] == ["Hôm ", "nay ", "Dijkstra ", "rất ", "quan ", "trọng."]
    locked = merged[2]
    assert locked.lock_state == "USER_LOCKED"
    assert locked.pass2_alternative == "đai tra"
    assert all(t.lock_state == "AUTO" for idx, t in enumerate(merged) if idx != 2)


def test_reconcile_handles_cjk_without_spaces_and_normalizes_nfc():
    nfd_vietnamese = unicodedata.normalize("NFD", "Tiếng Việt")
    pass1 = [_tok("c1", nfd_vietnamese, 0, 1000, "USER_LOCKED")]
    pass2 = [
        _tok("c2-1", "今天", 0, 500),
        _tok("c2-2", "学习", 500, 1000),
        _tok("c2-3", "机器学习", 1000, 2000),
    ]

    merged = reconcile_tokens(pass1, pass2)

    assert len(merged) == 2
    assert unicodedata.is_normalized("NFC", merged[0].text)
    assert merged[0].text == unicodedata.normalize("NFC", "Tiếng Việt")
    assert merged[0].pass2_alternative == "今天学习"
    assert merged[1].text == "机器学习"
