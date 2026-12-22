"""Time-Anchored Reconciliation (ADR-03, FR-PASS2-02).

Merges Pass 1 tokens (which may contain USER_LOCKED manual edits) with higher-accuracy
Pass 2 tokens in O(N + M) time using audio timestamp intervals [startMs, endMs]:
1. USER_LOCKED spans are preserved verbatim as ground truth; overlapping Pass 2 text is
   captured in `pass2Alternative` for optional user inspection.
2. AUTO spans are replaced cleanly with Pass 2 tokens.
3. Works identically across space-delimited (vi/en/fr/ko) and non-space scripts (zh/ja).
"""

from app.schemas.domain import TimedToken, normalize_nfc


def _overlaps(a_start: int, a_end: int, b_start: int, b_end: int) -> bool:
    """Check overlap between two timestamp spans, safely handling zero-length tokens."""
    if a_start == a_end:
        return b_start <= a_start <= b_end
    if b_start == b_end:
        return a_start <= b_start <= a_end
    return a_start < b_end and b_start < a_end


def reconcile_tokens(
    pass1_tokens: list[TimedToken],
    pass2_tokens: list[TimedToken],
) -> list[TimedToken]:
    """Reconcile Pass 1 and Pass 2 TimedToken sequences in O(N + M) time."""
    locked = sorted(
        (token for token in pass1_tokens if token.lock_state == "USER_LOCKED"),
        key=lambda t: (t.start_ms, t.end_ms),
    )
    p2 = sorted(pass2_tokens, key=lambda t: (t.start_ms, t.end_ms))

    if not locked:
        return [
            token.model_copy(update={"lock_state": "AUTO", "text": normalize_nfc(token.text)})
            for token in p2
        ]

    merged: list[TimedToken] = []
    p2_idx = 0
    total_p2 = len(p2)

    for locked_tok in locked:
        # 1. Emit all Pass 2 tokens strictly before this USER_LOCKED span.
        while p2_idx < total_p2 and p2[p2_idx].end_ms <= locked_tok.start_ms:
            if p2[p2_idx].start_ms == p2[p2_idx].end_ms == locked_tok.start_ms:
                break
            tok = p2[p2_idx]
            merged.append(
                tok.model_copy(update={"lock_state": "AUTO", "text": normalize_nfc(tok.text)})
            )
            p2_idx += 1

        # 2. Collect all Pass 2 tokens overlapping the USER_LOCKED span as pass2Alternative.
        alt_parts: list[str] = []
        while p2_idx < total_p2 and _overlaps(
            locked_tok.start_ms,
            locked_tok.end_ms,
            p2[p2_idx].start_ms,
            p2[p2_idx].end_ms,
        ):
            alt_parts.append(p2[p2_idx].text)
            p2_idx += 1

        alt_text = normalize_nfc("".join(alt_parts).strip()) if alt_parts else None
        preserved_text = normalize_nfc(locked_tok.text)
        merged.append(
            locked_tok.model_copy(
                update={
                    "text": preserved_text,
                    "lock_state": "USER_LOCKED",
                    "pass2_alternative": alt_text if alt_text != preserved_text.strip() else None,
                }
            )
        )

    # 3. Emit any remaining Pass 2 tokens after the final USER_LOCKED span.
    while p2_idx < total_p2:
        tok = p2[p2_idx]
        merged.append(
            tok.model_copy(update={"lock_state": "AUTO", "text": normalize_nfc(tok.text)})
        )
        p2_idx += 1

    return merged
