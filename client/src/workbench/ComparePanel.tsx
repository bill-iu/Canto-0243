import { useEffect, useRef } from 'react';

import { formatWorkbenchCopy, getWorkbenchCopy } from '../../../shared/workbench-i18n.mjs';
import { posDisplayChips } from '../pos/carrier.ts';
import type { compareCandidate } from './candidate-comparison.ts';
import { candidateReasonLabel } from './candidate-reason-i18n.ts';
import type { WorkbenchCandidate } from './contracts.ts';
import type { LineDraft } from './line-draft.ts';

interface Props {
  candidate: WorkbenchCandidate;
  draft: LineDraft;
  rows: ReturnType<typeof compareCandidate>;
  relaxation?: string;
  lang: 'zh' | 'zh-Hans' | 'en';
  onApply: () => void;
  onClose: () => void;
  onOpenInSearch: () => void;
}

function Difference({ before, after }: { before?: string; after?: string }) {
  if (before === after) return <>{after || '—'}</>;
  return <>{before || '—'} → <strong>{after || '—'}</strong></>;
}

export function ComparePanel({ candidate, draft, rows, relaxation, lang, onApply, onClose, onOpenInSearch }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { start, width } = draft.selection!;
  const copy = getWorkbenchCopy(lang);
  const relationSource = candidate.reasons.find((reason) => reason.source)?.source;
  const posChips = posDisplayChips(candidate.literal);
  const general = candidate.reasons.filter((reason) => !reason.positions.length);
  useEffect(() => { headingRef.current?.focus(); }, [candidate]);
  return (
    <aside className="compare-panel" aria-labelledby="compareHeading">
      <button type="button" className="compare-close" onClick={onClose} aria-label={copy.compareClose}>×</button>
      <p className="eyebrow">{copy.preview}</p>
      <h2 id="compareHeading" ref={headingRef} tabIndex={-1}>{candidate.literal}</h2>
      <p className="compare-preview">
        {draft.slots.slice(0, start).map((slot) => slot.surface).join('')}
        <mark>{candidate.literal}</mark>
        {draft.slots.slice(start + width).map((slot) => slot.surface).join('')}
      </p>
      <h3>{copy.whyMatch}</h3>
      {relaxation && <p className="compare-relaxed">{copy.relaxed} · {relaxation}</p>}
      {rows ? (
        <ol className="compare-cells">
          {rows.map(({ position, before, after, labels }) => (
            <li key={position}>
              <div className="compare-cell-heading">
                <span>{formatWorkbenchCopy(copy.cell, { n: position })} · {before.locked ? copy.locked : copy.unlocked}</span>
                <span><Difference before={before.surface} after={after.surface} /></span>
              </div>
              <dl>
                <div><dt>{copy.reading}</dt><dd><Difference before={before.reading} after={after.reading} /></dd></div>
                <div><dt>{copy.tone}</dt><dd><Difference before={before.tone} after={after.tone} /></dd></div>
                <div><dt>{copy.toneCode}</dt><dd><Difference before={before.code} after={after.code} /></dd></div>
                <div><dt>{copy.final}</dt><dd><Difference before={before.final} after={after.final} /></dd></div>
                {before.initial !== after.initial && (
                  <div><dt>{copy.initial}</dt><dd><Difference before={before.initial} after={after.initial} /></dd></div>
                )}
              </dl>
              {labels.length > 0 && <p className="compare-matches">{labels.join(' ／ ')}</p>}
            </li>
          ))}
        </ol>
      ) : <p role="alert">{copy.alignError}</p>}
      <p>{general.map((reason) => candidateReasonLabel(reason.kind, lang)).join(' · ')}</p>
      <dl>
        <div><dt>{copy.reading}</dt><dd>{candidate.jyutping}</dd></div>
        <div><dt>{copy.toneCode}</dt><dd>{candidate.code}</dd></div>
        <div><dt>{copy.rank}</dt><dd>{candidate.sourceRank}</dd></div>
        {posChips.length ? (
          <div>
            <dt>{copy.pos}</dt>
            <dd className="compare-pos-chips">
              {posChips.map((chip) => (
                <span key={chip} className="compare-pos-chip">{chip}</span>
              ))}
            </dd>
          </div>
        ) : null}
        {relationSource ? <div><dt>{copy.relationSource}</dt><dd>{relationSource}</dd></div> : null}
      </dl>
      <p className="compare-note">{copy.previewOnly}</p>
      <div className="compare-actions">
        <button type="button" className="primary-action" disabled={!rows} onClick={onApply}>{copy.applyCandidate}</button>
        <button type="button" className="secondary-action" onClick={onOpenInSearch}>{copy.openSearch}</button>
      </div>
    </aside>
  );
}
