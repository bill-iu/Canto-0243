/** PWA lookup rows carry the preview reading inline; digit-code totals drive load-more. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { openSqlJsDatabase } from '../src/db/sqljs-backend.ts';
import { injectDatabaseForTests, resetDatabase } from '../src/db/init.ts';
import { searchPage } from '../src/db/query.ts';
import { instantEntryDetailModel } from '../src/entry-detail/load-entry-detail.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dbPath = path.join(repoRoot, 'lyrics.db');
if (!fs.existsSync(dbPath)) {
  throw new Error(`pwa-results-p0-self-check: missing ${dbPath}`);
}

resetDatabase();
const db = await openSqlJsDatabase(new Uint8Array(fs.readFileSync(dbPath)));
injectDatabaseForTests(db);

const lookup = await searchPage({ query: '事業', mode: '0243', limit: 50 });
const first = lookup.items[0];
if (first?.word !== '事業' || lookup.items.some((r) => r.resultType !== 'word' || !r.jyutping || !r.code)) {
  throw new Error('pwa-results-p0-self-check: expected word rows with inline readings');
}
const preview = instantEntryDetailModel(first.word, [first]);
if (preview?.readings[0]?.jyutping !== first.jyutping || preview.readings[0]?.code0243 !== first.code) {
  throw new Error('pwa-results-p0-self-check: preview lost the picked reading');
}
if (!lookup.total || lookup.total < lookup.items.length) {
  throw new Error(`pwa-results-p0-self-check: lookup total=${lookup.total}`);
}

const digit = await searchPage({ query: '22', mode: '0243', limit: 5, offset: 0 });
if (!digit.total || digit.total <= 5) {
  throw new Error(`pwa-results-p0-self-check: digit total=${digit.total}`);
}
const page2 = await searchPage({ query: '22', mode: '0243', limit: 5, offset: 5 });
if (!page2.items.length) {
  throw new Error('pwa-results-p0-self-check: digit page2 empty');
}

await db.close();
console.log('pwa-results-p0 self-check ok:', lookup.items.length, 'lookup rows, digit total', digit.total);
