import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  createMemoryQueryWorkspaceDetailAdapter,
  createProductionQueryWorkspaceDetailAdapter,
  type QueryWorkspaceDetailStage,
} from '../src/query-workspace/detail-adapter.ts';
import type { EntryDetailModel } from '../src/entry-detail/types.ts';

// Result clicks must never reach the search commit path, including relation chips.
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
assert.match(app, /onEntryPick=\{openEntryDetailFromPick\}/);
assert.match(app, /onRelationPick=\{openEntryDetailLiteral\}/);
assert.match(app, /onSearch=\{runCommittedSearch\}/);
assert.doesNotMatch(app, /onSynPick=|EntryDetailPanel = lazy/);

const preview = createProductionQueryWorkspaceDetailAdapter().instantFromPick('集中器', [
  { jyutping: 'zaap6 zung1 hei3', code: '234' },
]);
assert.equal(preview?.readings[0]?.jyutping, 'zaap6 zung1 hei3', 'first paint needs no DB');

const model = (literal: string, syns: string[] = [], ants: string[] = []): EntryDetailModel => ({
  literal,
  length: [...literal].length,
  corpusWeight: 1,
  readings: [],
  sources: [],
  syns,
  ants,
});

const stages: QueryWorkspaceDetailStage[] = [];
let coreCalls = 0;
const adapter = createMemoryQueryWorkspaceDetailAdapter({
  core: async (literal) => {
    coreCalls += 1;
    return model(literal);
  },
  hasRelations: async () => true,
  enrichDb: async (value) => ({ ...value, corpusWeight: 2 }),
  enrichRelations: async (value) => ({ ...value, syns: ['朋'], ants: ['敵'] }),
});

const loaded = await adapter.load('友', undefined, {
  onStage: (stage) => stages.push(stage),
});
assert.deepEqual(loaded?.syns, ['朋']);
assert.deepEqual(loaded?.ants, ['敵']);
assert.equal(loaded?.corpusWeight, 1, 'unseeded lookup already loaded the DB row');
assert.equal(coreCalls, 1);
assert.deepEqual(stages.map((stage) => stage.kind), ['core', 'relations-start']);

const seeded = await adapter.load('友', model('友'), { onStage: (stage) => stages.push(stage) });
assert.equal(coreCalls, 1, 'seeded load should not hit the core source');
assert.equal(seeded?.literal, '友');
assert.equal(seeded?.corpusWeight, 2);

const controller = new AbortController();
controller.abort();
await assert.rejects(
  () => adapter.load('友', undefined, { signal: controller.signal }),
  (error: unknown) => error instanceof DOMException && error.name === 'AbortError',
);

console.log('query-workspace-detail self-check ok');
