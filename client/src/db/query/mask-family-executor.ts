/** Mask-family MatchSpec execution — mirror of _mask_family_search_result. */
import { normalizeRhymeProfile } from '../rhyme-match-profile.ts';
import type { Database } from '../sqljs.ts';
import { deduplicateWordRows } from './lookup-layout.ts';
import { executeCanonicalMatchSpecPage, filterMatchSpecRows, sortMatchedRows } from '../position-match/engine.ts';
import { compileParsedQuery } from '../position-match/compiler.ts';
import type { ParsedQuery, QueryMode, SearchResult } from '../query-types.ts';
import type { WordRow } from '../position-match/word-row.ts';
import { codePrefixedWholeWordEqualsEmptyHint } from './equals-empty-hint.ts';
import { rowToResult } from './result-map.ts';

function normalizeSearchMode(mode: QueryMode): 'm1' | 'm2' | 'm3' {
  if (mode === 'm2' || mode === '02493') return 'm2';
  if (mode === 'm3' || mode === '394052') return 'm3';
  return 'm1';
}

/**
 * MF-6 / Phase C1: mask_family only via MatchSpec → filter/execute → page.
 * C1.1: both dual_phoneme and normal paths expose total + windowed items.
 */
export async function executeMaskFamilySearchResult(
  parsed: ParsedQuery,
  db: Database,
  mode: QueryMode,
  limit: number,
  offset: number,
  code?: string,
  shouldCancel?: () => boolean,
  rhymeProfileInput?: string,
): Promise<SearchResult> {
  const canonical = compileParsedQuery(parsed);
  const rhymeProfile = normalizeRhymeProfile(rhymeProfileInput);
  if (canonical.phoneme_alternatives) {
    const page = await executeCanonicalMatchSpecPage(canonical, {
      db,
      mode: normalizeSearchMode(mode),
      limit,
      offset,
      code: code ?? null,
      shouldCancel,
      rhymeProfile,
    });
    return {
      items: page.rows.map((row) => rowToResult(row)),
      total: page.total,
    };
  }
  const searchMode = normalizeSearchMode(mode);
  const dbCtx = { db, mode: searchMode, code: code ?? null, shouldCancel, rhymeProfile };

  const exactRows = new Set<WordRow>();
  const allRows = await filterMatchSpecRows(canonical, dbCtx, exactRows);
  const ranked = await sortMatchedRows(canonical, allRows, dbCtx, exactRows);
  const ordered = deduplicateWordRows(ranked);
  const total = ordered.length;
  const items = ordered.slice(offset, offset + limit).map(rowToResult);

  let hint: string | undefined;
  if (!items.length && canonical.equals_span) {
    const emptyHint = await codePrefixedWholeWordEqualsEmptyHint(canonical, db);
    if (emptyHint) {
      hint = emptyHint;
    }
  }
  return { items, total, hint };
}
