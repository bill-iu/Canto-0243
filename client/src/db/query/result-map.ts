/** Result mapping / mask-family sort helpers (not parse classification). */
import type { Database } from '../sqljs.ts';
import { sortMatchedRows } from '../position-match/engine.ts';
import type { CanonicalMatchSpec } from '../position-match/canonical.ts';
import type { WordRow } from '../position-match/word-row.ts';
import type { QueryMode, QueryResult } from '../query-types.ts';

/** Map lyrics.db row (`char`) to UI-facing QueryResult (`word`). */
export function rowToResult(row: Record<string, unknown>): QueryResult {
  const item: QueryResult = {
    word: String(row.char ?? ''),
    jyutping: String(row.jyutping ?? ''),
    code: String(row.code ?? ''),
    score: 0,
  };
  const dim = row.anchor_dimension;
  if (dim === 'initial' || dim === 'final') {
    item.anchor_dimension = dim;
  }
  return item;
}

export async function sortMaskFamilyRows(
  spec: CanonicalMatchSpec,
  rows: WordRow[],
  db: Database,
  _mode: QueryMode,
): Promise<WordRow[]> {
  if (spec.phoneme_alternatives) {
    return rows;
  }
  return sortMatchedRows(spec, rows, { db }, new Set());
}
