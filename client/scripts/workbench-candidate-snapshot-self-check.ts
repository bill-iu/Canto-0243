import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { compareSearchResults } from '../src/db/ranking.ts';
import { finalizeCanonicalMatchSpec } from '../src/db/position-match/canonical.ts';
import { sortMatchedRows } from '../src/db/position-match/engine.ts';
import { runStatement } from '../src/db/database-backend.ts';
import { createSqlJsBackend } from '../src/db/sqljs-backend.ts';
import { initSqlJs } from '../src/db/sqljs.ts';
import type { ReplacementPlanV1 } from '../src/workbench/contracts.ts';
import { PwaCandidateSnapshotStore } from '../src/workbench/pwa-candidate-snapshot.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SQL = await initSqlJs();
const native = new SQL.Database(fs.readFileSync(path.join(repoRoot, 'tests/fixtures/lyrics.db')));
const db = createSqlJsBackend(native);
// Span multiple sort chunks, including a short final chunk and equal ranking keys.
const pool = Array.from({ length: 5001 }, (_, i) => ({
  char: String.fromCodePoint(0x4e00 + ((i * 131) % 2500)) + (i % 2 ? '𡁻' : '天'),
  jyutping: i % 2 ? 'hoi1 ziu6' : 'hoi1 tin1', code: '33', i,
}));
const spec = finalizeCanonicalMatchSpec({ width: 2, mask: '??', slots: [], candidate_scope: 'complete' });
let checks = 0;
await assert.rejects(sortMatchedRows(spec, pool, {
  db, shouldCancel: () => ++checks === 3,
}, new Set()), { name: 'SearchCancelledError' });
assert.deepEqual(await sortMatchedRows(spec, pool, { db }, new Set()), [...pool].sort(compareSearchResults));

const plan: ReplacementPlanV1 = {
  version: 1,
  selectionVersion: 1,
  width: 1,
  mode: 'm1',
  slots: [],
  semanticIntent: 'off',
  limit: 2,
  offset: 0,
};
const store = new PwaCandidateSnapshotStore();
(globalThis as typeof globalThis & { window?: unknown }).window = {};
let yieldedToMain = false;
setTimeout(() => { yieldedToMain = true; }, 0);
const first = await store.page(plan, db);
delete (globalThis as typeof globalThis & { window?: unknown }).window;
if (!yieldedToMain) throw new Error('sql.js snapshot build blocked the main event loop');
await runStatement(
  db,
  'INSERT INTO words (char, jyutping, code, length) VALUES (?, ?, ?, ?)',
  ['㐀', 'jau1', '3', 1],
);
const second = await store.page({ ...plan, selectionVersion: 2, offset: 2 }, db);
const freshDb = createSqlJsBackend(new SQL.Database(native.export()));
const fresh = await new PwaCandidateSnapshotStore().page(plan, freshDb);

if (second.engineTotal !== first.engineTotal || second.selectionVersion !== 2) {
  throw new Error('same PWA snapshot did not preserve immutable pool');
}
if (fresh.engineTotal !== first.engineTotal + 1) {
  throw new Error('fresh PWA snapshot did not observe lexicon change');
}

const latestStore = new PwaCandidateSnapshotStore();
const obsolete = latestStore.page(plan, freshDb);
const latest = latestStore.page({ ...plan, width: 2 }, freshDb);
const [obsoleteResult, latestResult] = await Promise.allSettled([obsolete, latest]);
if (obsoleteResult.status !== 'rejected' || latestResult.status !== 'fulfilled') {
  throw new Error('PWA snapshot latest-wins cancellation failed');
}

const constrainedPlan: ReplacementPlanV1 = {
  version: 1,
  selectionVersion: 3,
  width: 2,
  mode: 'm1',
  slots: [
    { pos: 0, kind: 'code_digit', digit: '0' },
    { pos: 1, kind: 'code_digit', digit: '0' },
  ],
  semanticIntent: 'ranked',
  semanticSeed: '疑難',
  limit: 2,
  offset: 0,
};
const constrained = await new PwaCandidateSnapshotStore().page(
  constrainedPlan,
  freshDb,
  undefined,
  {
    executePage: async () => ({
      rows: [
        { char: '甲甲', jyutping: 'gaa1 gaa1', code: '00' },
        { char: '乙乙', jyutping: 'jat1 jat1', code: '00' },
        { char: '疑團', jyutping: 'ji4 tyun4', code: '00' },
      ],
      total: 3,
    }),
    projectRelations: async () => ({
      syns: [{ char: '疑團', source: 'manual' }],
      semantic: [],
    }),
  },
);
if (constrained.exact.direct_syn[0]?.literal !== '疑團') {
  throw new Error('constrained relation candidate was paged out before grouping');
}

await db.close();
await freshDb.close();
console.log('workbench candidate snapshot self-check ok');
