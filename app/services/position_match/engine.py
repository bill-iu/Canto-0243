"""PositionMatchEngine and query execution entry points."""

from __future__ import annotations

from typing import Any, Callable, Optional

from app.domain.lexicon.ranking import search_result_sort_key
from app.domain.lexicon.rhyme_profile_context import get_rhyme_profile
from app.services.position_match.filters import apply_match_spec
from app.services.position_match.canonical import CanonicalMatchSpec, canonicalize_legacy_match_spec
from app.services.position_match.mask_adapter import dense_code_from_spec
from app.services.position_match.sources import (
    _resolve_mask_family_source,
    get_candidates_for_length,
)
from app.services.position_match.spec import (
    CandidateSource,
    MaskFamilySearchResult,
    MatchSpec,
    get_equals_span,
)


class PositionMatchEngine:
    """集中處理所有位置型查詢的 deep module。"""

    def match(
        self,
        spec: MatchSpec,
        source: CandidateSource,
        db: Any,
        mode: str = "m1",
        *,
        limit: Optional[int] = None,
        offset: int = 0,
        pre_candidates: Optional[list] = None,
    ) -> list[Any]:
        dense = dense_code_from_spec(spec)
        if pre_candidates is not None:
            candidates = pre_candidates
        elif source is None:
            candidates, _ = get_candidates_for_length(db, spec.width, code=dense, mode=mode)
        else:
            candidates, _ = source.get_candidates(spec.width, code=dense, mode=mode)

        return apply_match_spec(spec, candidates, db, mode)


_DEFAULT_ENGINE = PositionMatchEngine()


def run_position_query(
    spec: MatchSpec,
    db: Any,
    mode: str,
    limit: int,
    offset: int,
    *,
    source: CandidateSource | None = None,
    pre_candidates: list[Any] | None = None,
    sort_key: Callable[[Any], Any] | None = None,
) -> list:
    items, _, _ = run_position_query_tracked(
        spec,
        db,
        mode,
        limit,
        offset,
        source=source,
        pre_candidates=pre_candidates,
        sort_key=sort_key,
    )
    return items


def run_position_query_tracked(
    spec: MatchSpec,
    db: Any,
    mode: str,
    limit: int,
    offset: int,
    *,
    source: CandidateSource | None = None,
    pre_candidates: list[Any] | None = None,
    sort_key: Callable[[Any], Any] | None = None,
) -> tuple[list, bool, int]:
    from app.services.word_serializer import deduplicate_words, serialize_word

    from_cache = False
    exact_ids: set[int] = set()
    if getattr(spec, "equals_span", None):
        filtered = apply_match_spec(spec, [], db, mode, exact_ids=exact_ids)
    elif pre_candidates is not None:
        filtered = _DEFAULT_ENGINE.match(spec, None, db, mode, pre_candidates=pre_candidates)
    elif source is not None:
        candidates, from_cache = source.get_candidates(
            spec.width, code=dense_code_from_spec(spec), mode=mode
        )
        filtered = _DEFAULT_ENGINE.match(spec, None, db, mode, pre_candidates=candidates)
    else:
        filtered = _DEFAULT_ENGINE.match(spec, None, db, mode)

    key = sort_key or search_result_sort_key
    if get_rhyme_profile() != "exact" and not spec.equals_span:
        from app.domain.lexicon.reference_reading import anchor_phoneme_options
        from app.domain.lexicon.word_row import get_rhyme_finals

        anchors = [
            (slot.pos, anchor_phoneme_options(slot.value, "final", db, allow_inject=False))
            for slot in spec.slots if slot.kind == "final_anchor" and slot.value
        ]
        if anchors:
            for word in filtered:
                finals = get_rhyme_finals(word)
                if all(pos < len(finals) and finals[pos] in options for pos, options in anchors):
                    exact_ids.add(id(word))
    filtered.sort(key=(lambda word: (id(word) not in exact_ids, key(word))) if exact_ids else key)
    # E3: dedupe once then window only (serialize_page would re-dedupe the full list)
    unique = deduplicate_words(filtered)
    page = unique[offset : offset + limit]
    return [serialize_word(w) for w in page], from_cache, len(unique)


def execute_dual_phoneme_anchor_specs(
    initial_spec: CanonicalMatchSpec,
    final_spec: CanonicalMatchSpec,
    *,
    code: Optional[str],
    mode: str,
    limit: int,
    offset: int,
    db: Any,
) -> MaskFamilySearchResult:
    """歧義 m／ng 粵拼錨：合併雙維結果並標 anchor_dimension。"""
    unpaged_limit = max(limit + offset, limit) + 500
    initial_result = execute_canonical_match_spec(
        initial_spec,
        code=code,
        mode=mode,
        limit=unpaged_limit,
        offset=0,
        db=db,
    )
    final_result = execute_canonical_match_spec(
        final_spec,
        code=code,
        mode=mode,
        limit=unpaged_limit,
        offset=0,
        db=db,
    )
    tagged: list = []
    for item in initial_result.items:
        tagged.append({**item, "anchor_dimension": "initial"})
    for item in final_result.items:
        tagged.append({**item, "anchor_dimension": "final"})
    tagged.sort(key=search_result_sort_key)
    page = tagged[offset : offset + limit]
    cache_path = initial_result.cache_path or final_result.cache_path
    # 字面總數：雙維合併後去重（錨分欄 UI；標準列表少用）
    seen: set[str] = set()
    for item in tagged:
        w = item.get("char") or item.get("word")
        if w:
            seen.add(str(w))
    return MaskFamilySearchResult(items=page, cache_path=cache_path, total=len(seen))


def _execute_canonical_match_spec(
    spec: CanonicalMatchSpec,
    *,
    code: Optional[str],
    mode: str,
    limit: int,
    offset: int,
    db: Any,
) -> MaskFamilySearchResult:
    if spec is None or spec.width == 0:
        return MaskFamilySearchResult(items=[])

    if spec.phoneme_alternatives:
        return execute_dual_phoneme_anchor_specs(
            spec.phoneme_alternatives.initial,
            spec.phoneme_alternatives.final,
            code=code,
            mode=mode,
            limit=limit,
            offset=offset,
            db=db,
        )

    source, sort_key = _resolve_mask_family_source(spec, db, mode, code)
    has_phoneme_anchors = any(
        s.kind
        in (
            "final_anchor",
            "initial_anchor",
            "rhyme_letters",
            "syllable_letters",
            "initial_letters",
        )
        for s in spec.slots
    )
    if source is None and (spec.compound or (not spec.equals_span and not has_phoneme_anchors)):
        return MaskFamilySearchResult(items=[])

    items, from_cache, total = run_position_query_tracked(
        spec, db, mode, limit, offset, source=source, sort_key=sort_key
    )
    cache_path = "fallback" if spec.equals_span or not from_cache else "ready"
    return MaskFamilySearchResult(items=items, cache_path=cache_path, total=total)


def execute_canonical_match_spec(
    spec: CanonicalMatchSpec,
    *,
    code: Optional[str],
    mode: str,
    limit: int,
    offset: int,
    db: Any,
) -> MaskFamilySearchResult:
    """Execute the immutable canonical value without rebuilding a legacy spec."""
    return _execute_canonical_match_spec(
        spec,
        code=code,
        mode=mode,
        limit=limit,
        offset=offset,
        db=db,
    )


def execute_match_spec(
    spec: MatchSpec,
    *,
    code: Optional[str],
    mode: str,
    limit: int,
    offset: int,
    db: Any,
) -> MaskFamilySearchResult:
    """Legacy compatibility seam; normalize once, then execute canonically."""
    return _execute_canonical_match_spec(
        canonicalize_legacy_match_spec(spec),
        code=code,
        mode=mode,
        limit=limit,
        offset=offset,
        db=db,
    )
