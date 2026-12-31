import assert from 'node:assert/strict';
import { getWorkbenchCopy } from '../../shared/workbench-i18n.mjs';
import { compareCandidate, describeRelaxation, relaxationLabel } from '../src/workbench/candidate-comparison.ts';
import { candidateReasons } from '../src/workbench/candidate-reason.ts';
import { applyCreatorPosFilter, emptyGroups, samePlanIdentity } from '../src/workbench/candidate-session/index.ts';
import {
  parseWorkbenchCandidateResponse, type ReplacementPlanV1, type WorkbenchCandidate,
} from '../src/workbench/contracts.ts';
import { createLineDraft } from '../src/workbench/line-draft.ts';
import { parseLineInput } from '../src/workbench/line-input.ts';
import { relaxationVariants } from '../src/workbench/relaxation-advisor.ts';
import { emptyPhonemeDimPicks, phonemeCheckedOffsets } from '../src/workbench/replacement-span.ts';
import { derivePlan, sessionFromDraft, sessionReducer, type WorkbenchSession } from '../src/workbench/session/index.ts';
import { normalizeSession, validSession } from '../src/workbench/session/codec.ts';

function locked(line: string, ...positions: number[]) {
  const parsed = parseLineInput(line);
  assert(parsed.ok);
  let session = sessionFromDraft(createLineDraft(parsed));
  for (const pos of positions) session = sessionReducer(session, { type: 'toggle_lock', pos });
  return session;
}

function candidate(plan: ReplacementPlanV1, literal: string, jyutping: string, code: string): WorkbenchCandidate {
  return { literal, jyutping, code, group: 'sound_only', sourceRank: 1,
    reasons: candidateReasons(plan, code, 'sound_only') };
}

function confirm(session: WorkbenchSession, id: string) {
  const plan = derivePlan(session)!;
  const variant = relaxationVariants(plan).find((v) => v.id === id)!;
  assert(variant, id);
  const action = { type: 'apply_relaxation' as const, selectionVersion: plan.selectionVersion,
    relaxationId: id, kind: variant.kind, plan: variant.plan };
  const next = sessionReducer(session, action);
  assert.equal(next.draft!.surface, session.draft!.surface);
  assert.equal(next.version, session.version + 1);
  assert.deepEqual(derivePlan(next)?.slots, variant.plan.slots);
  assert.equal(sessionReducer(next, action), next, 'stale confirmation');
  const undo = sessionReducer(next, { type: 'undo' });
  assert.deepEqual(undo.constraints, session.constraints);
  assert.deepEqual(derivePlan(undo)?.slots, plan.slots);
  return next;
}

// Non-leading span, duplicate character, locked endpoints and unlocked interior.
let base = locked('我愛香香港', 2, 4);
base = sessionReducer(base, { type: 'choose_reading', pos: 2, jyutping: 'hoeng1', code: '3' });
base = sessionReducer(base, { type: 'choose_reading', pos: 4, jyutping: 'gong2', code: '9' });
const plan = derivePlan(base)!;
const choice = candidate(plan, '賞花港', 'soeng2 faa1 gong2', '939');
const rows = compareCandidate(base.draft!, plan, choice)!;
assert.deepEqual(rows.map((r) => [r.position, r.before.locked]), [[3, true], [4, false], [5, true]]);
assert.equal(rows[0]!.before.final, 'oeng');
assert.deepEqual([rows[0]!.before.tone, rows[0]!.after.tone], ['1', '2']);
assert.match(rows[0]!.labels.join(), /鬆配.*3/);
assert.deepEqual(rows[1]!.labels, []);
assert.match(rows[2]!.labels.join(), /相符.*9/);
assert.equal(base.draft!.surface, '我愛香香港');
const replaced = sessionReducer(base, { ...choice, type: 'apply_candidate', selectionVersion: base.version });
assert.equal(replaced.draft!.surface, '我愛賞花港');
assert.equal(sessionReducer(replaced, { type: 'undo' }).draft!.surface, '我愛香香港');
assert.equal(compareCandidate(replaced.draft!, plan, choice), null);
assert.equal(compareCandidate(base.draft!, plan, { ...choice, jyutping: 'soeng2 faa1' }), null);
assert.equal(compareCandidate(base.draft!, plan, { ...choice, code: '93' }), null);

// Literal requirements and tone classes must not be labelled as locked or exact tone codes.
const rules: ReplacementPlanV1 = { ...plan, slots: [
  { pos: 1, kind: 'literal_char', literal: '花' }, { pos: 1, kind: 'tone_class', toneClass: 'ping' },
  { pos: 2, kind: 'initial_anchor', ref: '江', refJyutping: 'gong1' },
] };
const ruleRows = compareCandidate(base.draft!, rules, candidate(rules, '賞花港', 'soeng2 faa1 gong2', '939'))!;
assert.deepEqual(ruleRows[1]!.labels, ['保留指定字面', '符合平聲']);
assert.match(ruleRows[2]!.labels.join(), /聲母相同.*江 gong1/);

const single = locked('唔', 0);
const one = derivePlan(single)!;
const nasal = compareCandidate(single.draft!, one, candidate(one, '唔', 'm4', '0'))!;
assert.equal(nasal[0]!.after.final, 'm');
assert.equal(compareCandidate(single.draft!, one, candidate(one, '𠵱', 'ji1', '3'))![0]!.after.surface, '𠵱');
const tong: ReplacementPlanV1 = { ...one, rhymeProfile: 'tong',
  slots: [{ pos: 0, kind: 'final_anchor', ref: '時', refJyutping: 'si4' }] };
assert(!samePlanIdentity(tong, { ...tong, rhymeProfile: 'exact' }));
assert(samePlanIdentity(one, { ...one, rhymeProfile: undefined }));
const moon = candidate(tong, '月', 'jyut6', '2');
assert.match(compareCandidate(single.draft!, tong, moon)![0]!.labels.join(), /所選韻類.*時 si4/);
assert.match(compareCandidate(single.draft!, tong, moon, 'en')![0]!.labels.join(), /rhyme group/);
assert.match(compareCandidate(single.draft!, tong, moon, 'zh-Hans')![0]!.labels.join(), /韵类/);

// A confirmed phoneme exception must survive editing a different control and undo.
const whole = { ...emptyPhonemeDimPicks(), whole: true };
let anchored = sessionReducer(base, { type: 'set_rhyme_picks', picks: whole });
anchored = sessionReducer(anchored, { type: 'set_rhyme_ref', value: '月花?' });
anchored = sessionReducer(anchored, { type: 'merge_ref_readings', readings: { 月: 'jyut6', 花: 'faa1' } });
anchored = sessionReducer(anchored, { type: 'set_initial_picks', picks: whole });
const relaxed = confirm(anchored, 'final_anchor:1:remove');
assert.equal(relaxed.constraints.rhymeRef, '月?');
assert.deepEqual(phonemeCheckedOffsets(relaxed.constraints.rhymePicks, 3), [0, 2]);
const edited = sessionReducer(relaxed, { type: 'set_mode', mode: 'm3' });
assert.deepEqual(derivePlan(edited)!.slots, derivePlan(relaxed)!.slots);
assert.equal(confirm(edited, 'mode:m3:m2').constraints.mode, 'm2');
assert.equal(confirm(anchored, 'initial_anchor:0:remove').constraints.initialPicks.tail, true);
assert.equal(confirm(base, 'code_digit:0:remove').constraints.explicitCode, '??9');
const direct = sessionReducer(base, { type: 'set_semantic', semanticIntent: 'direct_only' });
assert.equal(confirm(direct, 'semantic:direct_only:ranked').constraints.semanticIntent, 'ranked');

// Long spans have no middle checkboxes. Keep every other reference, including after storage.
let wide = locked('我愛香香香香香香香', 2, 8);
wide = sessionReducer(wide, { type: 'set_rhyme_picks', picks: whole });
wide = sessionReducer(wide, { type: 'set_rhyme_ref', value: '月月月月月月月' });
wide = sessionReducer(wide, { type: 'merge_ref_readings', readings: { 月: 'jyut6' } });
const partial = confirm(wide, 'final_anchor:5:remove');
const restored = JSON.parse(JSON.stringify(partial));
assert(validSession(restored));
assert.deepEqual(derivePlan(normalizeSession(restored))!.slots, derivePlan(partial)!.slots);
assert.deepEqual(phonemeCheckedOffsets(partial.constraints.rhymePicks, 7), [0, 1, 2, 3, 4, 6]);
const longPlan = derivePlan(wide)!;
const variant = relaxationVariants(longPlan).find((v) => v.id === 'final_anchor:5:remove')!;
const response = parseWorkbenchCandidateResponse({
  version: 1, selectionVersion: wide.version, total: 0, exact: emptyGroups(),
  relaxation: { ...variant, candidateCount: 5 },
});
const change = describeRelaxation(response.relaxation!, longPlan, 2);
assert.match(relaxationLabel(change, 'zh'), /第 8 格.*同韻.*月 jyut6/);
assert.match(relaxationLabel(change, 'en'), /Cell 8/);
assert.throws(() => parseWorkbenchCandidateResponse({
  ...response, relaxation: { ...response.relaxation, positions: [7] },
}), /relaxation pos/);
const filtered = (rows: WorkbenchCandidate[]) => applyCreatorPosFilter({
  ...response, total: 1, exact: { ...emptyGroups(), sound_only: rows },
}, { pos: ['v'], voice: [], family: [] });
assert.equal(filtered([choice]).relaxation, null, 'POS-only empty cannot relax a constraint');
assert.equal(filtered([]).relaxation?.candidateCount, 5, 'true empty pool retains its suggestion');
assert.equal(getWorkbenchCopy('zh').applyCandidate, '套用這個選擇');
console.log('workbench comparison, confirmation and undo self-check ok');
