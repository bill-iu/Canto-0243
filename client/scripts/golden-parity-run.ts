/**
 * PWA query-engine runner for golden parity (cases JSON → results JSON).
 * ponytail: probe-only; uses injectDatabaseForTests — not for production UI.
 *
 * Bundled before run (see scripts/pwa_golden_parity.py).
 */

import fs from 'node:fs';
import path from 'node:path';

import { loadRankingData } from '../src/db/ranking-loader.node.ts';
import { loadStaticRelationData } from '../src/db/thesaurus-loader.node.ts';
import { loadRhymeLetterData } from '../src/db/rime-index-loader.node.ts';
import { initCompoundLists, parseCompoundList } from '../src/db/compound.ts';

type ParityCase = { id: number; query: string; mode: string; rhyme_profile: string };

const repoRoot = path.resolve('..'); // pwa_golden_parity.py runs from client/
loadRankingData(repoRoot);
loadStaticRelationData(repoRoot);
loadRhymeLetterData(repoRoot);

const synPath = path.join(repoRoot, 'data/syn_ant/compound_synonyms.txt');
const antPath = path.join(repoRoot, 'data/syn_ant/compound_antonyms.txt');
const syn = fs.existsSync(synPath) ? parseCompoundList(fs.readFileSync(synPath, 'utf8')) : [];
const ant = fs.existsSync(antPath) ? parseCompoundList(fs.readFileSync(antPath, 'utf8')) : [];
initCompoundLists({ syn, ant });

const dbPath = process.argv[2];
const casesPath = process.argv[3];
const resultsPath = process.argv[4];
if (!dbPath || !casesPath) {
  console.error('usage: golden-parity-run.ts <db-path> <cases.json> [results.json]');
  process.exit(2);
}

const cases: ParityCase[] = JSON.parse(fs.readFileSync(casesPath, 'utf8'));
const buf = fs.readFileSync(dbPath);

const initSqlJs = (await import('../src/db/sqljs.ts')).initSqlJs;
const { createSqlJsBackend } = await import('../src/db/sqljs-backend.ts');
const SQL = await initSqlJs();
const db = createSqlJsBackend(new SQL.Database(buf));

const { injectDatabaseForTests } = await import('../src/db/init.ts');
const { applyRuntimeDbPatches } = await import('../src/db/db-patch.ts');
injectDatabaseForTests(db);
await applyRuntimeDbPatches(db);

const { queryEngine, normalizeAndParse } = await import('../src/db/query-engine.ts');

const out: Array<{
  id: number;
  kind: string;
  chars: string[];
  hint: string | null;
  error: string | null;
}> = [];

for (const c of cases) {
  try {
    const parsed = normalizeAndParse(c.query);
    const result = await queryEngine.execute({
      q: c.query,
      rhyme_profile: c.rhyme_profile,
      mode: c.mode as 'm1' | 'm2' | 'syn',
      limit: 10,
      offset: 0,
    });
    const chars = result.items
      .filter((r) => r.resultType !== 'code' && r.resultType !== 'jyutping')
      .map((r) => r.word)
      .filter((w): w is string => Boolean(w));
    out.push({
      id: c.id,
      kind: String(parsed.kind),
      chars,
      hint: result.hint ?? null,
      error: null,
    });
  } catch (e) {
    out.push({
      id: c.id,
      kind: '',
      chars: [],
      hint: null,
      error: e instanceof Error ? e.message : String(e),
    });
  }
}

const json = JSON.stringify(out);
if (resultsPath) fs.writeFileSync(resultsPath, json, 'utf8');
else process.stdout.write(json);
