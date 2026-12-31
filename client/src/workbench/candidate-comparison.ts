import { formatWorkbenchCopy, getWorkbenchCopy } from '../../../shared/workbench-i18n.mjs';
import { isStandaloneNasalSyllableToken, splitJyutping, syllableLetters } from '../db/jyutping-codec.ts';
import { finalsCompatible } from '../db/rhyme-match-profile.ts';
import { candidateReasonLabel } from './candidate-reason-i18n.ts';
import type { CandidatePlanBase } from './candidate-session/index.ts';
import type { RelaxationSuggestion, WorkbenchCandidate, WorkbenchSlotConstraintV1 } from './contracts.ts';
import type { LineDraft } from './line-draft.ts';
import { relaxationKindLabel } from './relaxation-i18n.ts';
import type { WorkbenchActiveRelaxation } from './workbench-coordinator.ts';

type Lang = 'zh' | 'zh-Hans' | 'en';

function sounds(token = '') {
  const [initials, finals, tones] = splitJyutping(token);
  const final = isStandaloneNasalSyllableToken(token) ? syllableLetters(token) : finals[0];
  return { initial: initials[0], final, tone: tones[0]?.toString() };
}

function reference(slot: WorkbenchSlotConstraintV1) {
  return [slot.ref, slot.refJyutping].filter(Boolean).join(' ');
}

/** Only project the selected candidate. Engine positions are relative to the locked span. */
export function compareCandidate(
  draft: LineDraft, plan: CandidatePlanBase, candidate: WorkbenchCandidate, lang: Lang = 'zh',
) {
  const span = draft.selection;
  const chars = Array.from(candidate.literal);
  const readings = candidate.jyutping.trim().split(/\s+/);
  if (!span || plan.selectionVersion !== draft.version || span.width !== plan.width
    || chars.length !== span.width || readings.length !== span.width || !readings[0]
    || candidate.code.length !== span.width) return null;

  const copy = getWorkbenchCopy(lang);
  return chars.map((surface, offset) => {
    const index = span.start + offset;
    const slot = draft.slots[index]!;
    const before = { ...slot, ...sounds(slot.reading) };
    const reading = readings[offset]!;
    const after = { surface, reading, code: candidate.code[offset], ...sounds(reading) };
    const reasons = candidate.reasons.filter((reason) => reason.positions.includes(offset));
    const labels = plan.slots.filter((rule) => rule.pos === offset).map((rule) => {
      switch (rule.kind) {
        case 'tone_class': return rule.toneClass === 'ping' ? copy.ping : copy.ze;
        case 'literal_char': return candidateReasonLabel('literal_match', lang);
        case 'code_digit': {
          const kind = reasons.some((r) => r.kind === 'tone_loose') ? 'tone_loose' : 'tone_exact';
          return `${candidateReasonLabel(kind, lang)} · ${rule.digit}`;
        }
        case 'initial_anchor': {
          const label = sounds(rule.refJyutping).initial === after.initial
            ? candidateReasonLabel('same_initial', lang) : copy.initialRef;
          return `${label} · ${reference(rule)}`;
        }
        case 'final_anchor': {
          const ref = sounds(rule.refJyutping).final;
          const label = ref && ref === after.final ? candidateReasonLabel('same_final', lang)
            : ref && after.final && finalsCompatible(ref, after.final, plan.rhymeProfile)
              ? copy.rhymeProfile : copy.rhymeRef;
          return `${label} · ${reference(rule)}`;
        }
      }
    });
    return { position: index + 1, before, after, labels };
  });
}

export function describeRelaxation(
  suggestion: RelaxationSuggestion, plan: CandidatePlanBase, start: number,
): WorkbenchActiveRelaxation {
  const { id, kind, from, to } = suggestion;
  const offset = suggestion.positions?.[0];
  const rule = plan.slots.find((item) => item.pos === offset && item.kind === from);
  return {
    id, kind, from, to,
    position: offset == null ? undefined : start + offset + 1,
    detail: rule && (rule.digit ?? reference(rule)),
  };
}

const MODES: Record<string, string> = { m1: '0243', m2: '02493', m3: '394052' };

export function relaxationLabel(change: WorkbenchActiveRelaxation, lang: Lang) {
  const cell = change.position && formatWorkbenchCopy(getWorkbenchCopy(lang).cell, { n: change.position });
  const modes = change.kind === 'loosen_mode' && change.from && change.to
    && `${MODES[change.from] ?? change.from} → ${MODES[change.to] ?? change.to}`;
  return [cell, relaxationKindLabel(change.kind, lang), change.detail, modes].filter(Boolean).join(' · ');
}
