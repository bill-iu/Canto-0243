"""MF-5 F1 — code_digit / mask literal / position filter orchestration."""
from __future__ import annotations

from typing import Optional

from app.domain.lexicon.ranking import authoritative_reading_sort_key
from app.lexicon.rime_char_index import pron_rank_sort_value_for_word
from app.services.position_match.filters.f2_phoneme_anchor import matches_phoneme_at_position
from app.services.position_match.filters.f3_letters import slot_constraint_matches
from app.services.position_match.mask_adapter import matches_mask_literal_chars
from app.services.word_serializer import (
    get_rhyme_finals,
    get_word_jyutping,
    get_word_sort_code,
    get_word_text,
)
from app.services.ping_zak import ping_zak_class
from app.utils.code_positions import matches_code_positions

def _group_candidates_by_char(candidates: list) -> dict[str, list]:
    grouped: dict[str, list] = {}
    for word in candidates:
        char = get_word_text(word)
        grouped.setdefault(char, []).append(word)
    return grouped


def preferred_pronunciation_rows(rows: list) -> list:
    if not rows:
        return []
    ranked = [
        (pron_rank_sort_value_for_word(get_word_text(word), get_word_jyutping(word)), word)
        for word in rows
    ]
    best = min(rank for rank, _ in ranked)
    preferred = [word for rank, word in ranked if rank == best]
    # The first passing row must not depend on SQL vs index iteration order.
    if len(preferred) > 1:
        preferred.sort(key=authoritative_reading_sort_key)
    return preferred


def pick_authoritative_among(rows: list):
    """Best-rank ∩ 碼命中 後揀展示列（pron → essay → !aa → jyut）。"""
    from app.domain.lexicon.reference_reading import select_authoritative_pronunciation_row

    return select_authoritative_pronunciation_row(rows)


def filter_single_digit_to_preferred_readings(
    all_rows_for_hit_chars: list,
    *,
    code_variants: set[str],
) -> list:
    """單 digit 純碼：每字面只以全庫該字最佳 pron_rank 讀音比碼；命中後權威序揀一列。

    all_rows_for_hit_chars 必須含該字**全部** length=1 讀音（唔可以只係碼命中列），
    否則罕見讀會被誤判為「最佳」。
    """
    if not all_rows_for_hit_chars:
        return []
    out: list = []
    for _char, group in _group_candidates_by_char(all_rows_for_hit_chars).items():
        preferred = preferred_pronunciation_rows(group)
        matching = [
            word
            for word in preferred
            if (get_word_sort_code(word) or "") in code_variants
        ]
        picked = pick_authoritative_among(matching)
        if picked is not None:
            out.append(picked)
    return out


def _word_passes_position_filters(
    word,
    *,
    width: int,
    required_codes: list[Optional[str]],
    mode: str,
    mask: str,
    db,
    anchor_pos: Optional[int],
    anchor: Optional[str],
    constraint: Optional[str],
    literal_char: Optional[str],
    slots: Optional[list] = None,
) -> bool:
    word_char = get_word_text(word)
    if len(word_char) != width:
        return False
    if mask and not matches_mask_literal_chars(word_char, mask):
        return False
    if literal_char is not None and word_char[-1] != literal_char:
        return False
    word_code_str = get_word_sort_code(word)
    word_finals = get_rhyme_finals(word)
    if not word_code_str or not word_finals:
        return False
    if any(req is not None for req in required_codes):
        if not matches_code_positions(word_code_str, required_codes, mode):
            return False
    for slot in slots or []:
        if slot.kind == "tone_class":
            if slot.pos >= len(word_code_str) or ping_zak_class(word_code_str[slot.pos]) != slot.value:
                return False
    anchor_slots = [s for s in (slots or []) if s.kind in ("final_anchor", "initial_anchor")]
    if anchor_slots:
        for slot in anchor_slots:
            constraint = "final" if slot.kind == "final_anchor" else "initial"
            if not matches_phoneme_at_position(
                word, slot.pos, slot.value, constraint=constraint, db=db,
            ):
                return False
    elif anchor_pos is not None and anchor and constraint:
        if not matches_phoneme_at_position(
            word, anchor_pos, anchor, constraint=constraint, db=db,
        ):
            return False
    for slot in slots or []:
        if slot.kind in ("rhyme_letters", "syllable_letters", "initial_letters"):
            if not slot_constraint_matches(word, slot, db):
                return False
    return True


def filter_words_by_code_and_mask(
    candidates: list,
    *,
    width: int,
    code_digits: str,
    mode: str,
    mask: str,
    db,
    anchor_pos: Optional[int] = None,
    anchor: Optional[str] = None,
    constraint: Optional[str] = None,
    literal_char: Optional[str] = None,
    slots: Optional[list] = None,
    required_codes: Optional[list] = None,
) -> list:
    # PR-A: prefer explicit required_codes (slots/mask); ignore legacy code_digits blob
    if required_codes is None:
        required_codes = [None] * width
        if mask:
            for i, ch in enumerate(mask):
                if i < width and ch.isdigit():
                    required_codes[i] = ch
        if slots:
            for slot in slots:
                if getattr(slot, "kind", None) == "code_digit" and slot.pos < width and slot.value is not None:
                    required_codes[slot.pos] = str(slot.value)
        # legacy: only if no slot/mask digits at all (callers should pass required_codes)
        if code_digits and not any(r is not None for r in required_codes):
            for i, d in enumerate(code_digits):
                if i < width and str(d).isdigit():
                    required_codes[i] = str(d)

    filtered = []
    has_code_digit_constraints = any(req is not None for req in required_codes)
    if has_code_digit_constraints:
        for _char, group in _group_candidates_by_char(candidates).items():
            for word in preferred_pronunciation_rows(group):
                if _word_passes_position_filters(
                    word,
                    width=width,
                    required_codes=required_codes,
                    mode=mode,
                    mask=mask,
                    db=db,
                    anchor_pos=anchor_pos,
                    anchor=anchor,
                    constraint=constraint,
                    literal_char=literal_char,
                    slots=slots,
                ):
                    filtered.append(word)
                    break
    else:
        for word in candidates:
            if _word_passes_position_filters(
                word,
                width=width,
                required_codes=required_codes,
                mode=mode,
                mask=mask,
                db=db,
                anchor_pos=anchor_pos,
                anchor=anchor,
                constraint=constraint,
                literal_char=literal_char,
                slots=slots,
            ):
                filtered.append(word)
    return filtered
