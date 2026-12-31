import { memo, useState, type ReactNode } from 'react';

import type { ReplacementPlanV1 } from './contracts.ts';
import type { CodeConstraintMode } from './code-constraint.ts';
import {
  emptyPhonemeDimPicks,
  phonemeCheckedOffsets,
  spanPositionOptions,
  type PhonemeDimPicks,
} from './replacement-span.ts';

interface Props {
  mode: ReplacementPlanV1['mode'];
  semanticIntent: ReplacementPlanV1['semanticIntent'];
  rhymeProfile: 'exact' | 'tong' | 'nucleus' | 'coda';
  codeConstraint: CodeConstraintMode;
  explicitCode: string;
  onModeChange: (mode: ReplacementPlanV1['mode']) => void;
  onSemanticChange: (intent: ReplacementPlanV1['semanticIntent']) => void;
  onRhymeProfileChange: (profile: 'exact' | 'tong' | 'nucleus' | 'coda') => void;
  onCodeConstraintChange: (mode: CodeConstraintMode) => void;
  onExplicitCodeChange: (value: string) => void;
  spanWidth: number;
  rhyme: PhonemeDimPicks;
  initial: PhonemeDimPicks;
  onRhymeChange: (next: PhonemeDimPicks) => void;
  onInitialChange: (next: PhonemeDimPicks) => void;
  rhymeRef: string;
  initialRef: string;
  onRhymeRefChange: (value: string) => void;
  onInitialRefChange: (value: string) => void;
  rhymeRefError?: string;
  initialRefError?: string;
  canUndo: boolean;
  onUndo: () => void;
  /** 右上角工具（詞性篩選等） */
  headingExtra?: ReactNode;
}

function toggleWhole(_picks: PhonemeDimPicks, on: boolean): PhonemeDimPicks {
  return on ? { whole: true, head: false, tail: false, middles: [] } : emptyPhonemeDimPicks();
}

function toggleHead(picks: PhonemeDimPicks, on: boolean): PhonemeDimPicks {
  if (on) return { ...picks, whole: false, head: true };
  return { ...picks, head: false };
}

function toggleTail(picks: PhonemeDimPicks, on: boolean): PhonemeDimPicks {
  if (on) return { ...picks, whole: false, tail: true };
  return { ...picks, tail: false };
}

function toggleMiddle(picks: PhonemeDimPicks, offset: number, on: boolean): PhonemeDimPicks {
  const middles = new Set(picks.middles);
  if (on) middles.add(offset);
  else middles.delete(offset);
  return { whole: false, head: picks.head, tail: picks.tail, middles: [...middles].sort((a, b) => a - b) };
}

function DimChecklist({
  legend,
  wholeLabel,
  positionSuffix,
  width,
  picks,
  onChange,
  refValue,
  onRefChange,
  refError,
  refPlaceholder,
}: {
  legend: string;
  wholeLabel: string;
  positionSuffix: string;
  width: number;
  picks: PhonemeDimPicks;
  onChange: (next: PhonemeDimPicks) => void;
  refValue: string;
  onRefChange: (value: string) => void;
  refError?: string;
  refPlaceholder: string;
}) {
  const positions = spanPositionOptions(width);
  const noneOn = !picks.whole && !picks.head && !picks.tail && picks.middles.length === 0;
  const checkedCount = phonemeCheckedOffsets(picks, width).length;
  const refId = `phoneme-ref-${legend}`;
  return (
    <fieldset className="phoneme-dim" disabled={width < 1}>
      <legend>{legend}</legend>
      <label className="phoneme-dim__option">
        <input type="checkbox" checked={noneOn} onChange={() => onChange(emptyPhonemeDimPicks())} />
        不限制
      </label>
      {positions.map((option) => {
        const isOn = width === 1
          ? picks.head
          : option.key === 'head'
            ? picks.head
            : option.key === 'tail'
              ? picks.tail
              : picks.middles.includes(option.key);
        return (
          <label key={String(option.key)} className="phoneme-dim__option">
            <input
              type="checkbox"
              checked={isOn}
              onChange={(event) => {
                const on = event.target.checked;
                if (width === 1) {
                  onChange(on ? { whole: false, head: true, tail: false, middles: [] } : emptyPhonemeDimPicks());
                  return;
                }
                if (option.key === 'head') onChange(toggleHead(picks, on));
                else if (option.key === 'tail') onChange(toggleTail(picks, on));
                else onChange(toggleMiddle(picks, option.key, on));
              }}
            />
            {option.label}{positionSuffix}
          </label>
        );
      })}
      <label className="phoneme-dim__option">
        <input
          type="checkbox"
          checked={picks.whole}
          onChange={(event) => onChange(toggleWhole(picks, event.target.checked))}
        />
        {wholeLabel}
        {picks.whole && picks.excluded?.length ? `（段內第 ${picks.excluded.map((i) => i + 1).join('、')} 格除外）` : null}
      </label>
      <label className="phoneme-dim__ref" htmlFor={refId}>
        {legend}：
        <input
          id={refId}
          value={refValue}
          onChange={(event) => onRefChange(event.target.value)}
          maxLength={Math.max(checkedCount, 1)}
          spellCheck={false}
          disabled={checkedCount < 1}
          placeholder={refPlaceholder}
          aria-invalid={Boolean(refError)}
          aria-describedby={refError ? `${refId}-err` : undefined}
        />
      </label>
      {refError ? <p id={`${refId}-err`} className="phoneme-dim__ref-error">{refError}</p> : null}
    </fieldset>
  );
}

export const ConstraintBar = memo(function ConstraintBar({
  mode,
  semanticIntent,
  rhymeProfile,
  codeConstraint,
  explicitCode,
  onModeChange,
  onSemanticChange,
  onRhymeProfileChange,
  onCodeConstraintChange,
  onExplicitCodeChange,
  spanWidth,
  rhyme,
  initial,
  onRhymeChange,
  onInitialChange,
  rhymeRef,
  initialRef,
  onRhymeRefChange,
  onInitialRefChange,
  rhymeRefError,
  initialRefError,
  canUndo,
  onUndo,
  headingExtra,
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const explicitHint = spanWidth > 0
    ? `長度須為 ${spanWidth}；未填位會補 ?。`
    : '鎖定替換段後可輸入指定碼。';

  return (
    <section className="constraint-bar" aria-labelledby="constraintHeading">
      <div className="constraint-bar__heading-row">
        <h2 id="constraintHeading" className="constraint-bar__heading">
          <button
            type="button"
            className="constraint-bar__toggle"
            aria-expanded={isOpen}
            aria-controls="constraintContent"
            onClick={() => setIsOpen((open) => !open)}
          >
            <span>本次替換條件</span>
            <span className="constraint-bar__toggle-icon" aria-hidden="true">
              <svg viewBox="0 0 16 16" focusable="false">
                <path d="M3 8h10" />
                {!isOpen ? <path d="M8 3v10" /> : null}
              </svg>
            </span>
          </button>
        </h2>
        <div className="constraint-bar__heading-actions">
          {headingExtra}
          {canUndo ? (
            <button
              type="button"
              className="undo-action"
              aria-label="復原最近一次套用／放寬／手改"
              onClick={onUndo}
            >
              復原
            </button>
          ) : null}
        </div>
      </div>
      <div id="constraintContent" className="constraint-bar__content" hidden={!isOpen}>
        <div className="constraint-bar__menus">
          <label>聲調精度
            <select value={mode} onChange={(event) => onModeChange(event.target.value as Props['mode'])}>
              <option value="m1">0243</option>
              <option value="m2">02493</option>
              <option value="m3">394052</option>
            </select>
          </label>
          <label title="韻母比對檔">押韻模式
            <select
              value={rhymeProfile}
              onChange={(event) => onRhymeProfileChange(event.target.value as Props['rhymeProfile'])}
            >
              <option value="exact">正韻</option>
              <option value="tong">通韻</option>
              <option value="nucleus">腹韻</option>
              <option value="coda">尾韻</option>
            </select>
          </label>
          <label>原意關係
            <select value={semanticIntent} onChange={(event) => onSemanticChange(event.target.value as Props['semanticIntent'])}>
              <option value="ranked">近義優先，保留其他選擇</option>
              <option value="direct_only">只看直接近義</option>
              <option value="off">不設語意條件</option>
            </select>
          </label>
          <label>0243 碼
            <select
              value={codeConstraint}
              onChange={(event) => onCodeConstraintChange(event.target.value as CodeConstraintMode)}
            >
              <option value="same_tone">同音（預設）</option>
              <option value="off">不限定</option>
              <option value="explicit">指定碼</option>
            </select>
          </label>
          <label
            className={`constraint-bar__explicit${codeConstraint === 'explicit' ? ' is-active' : ' is-reserved'}`}
            aria-hidden={codeConstraint !== 'explicit'}
          >
            指定碼（?＝通配）
            <input
              value={explicitCode}
              onChange={(event) => onExplicitCodeChange(event.target.value)}
              maxLength={Math.max(spanWidth, 1)}
              spellCheck={false}
              inputMode="text"
              disabled={codeConstraint !== 'explicit' || spanWidth < 1}
              tabIndex={codeConstraint === 'explicit' ? undefined : -1}
              title={explicitHint}
              aria-describedby="explicitCodeHint"
            />
            <span id="explicitCodeHint" className="constraint-bar__explicit-hint">{explicitHint}</span>
          </label>
        </div>
        <div className="phoneme-dims" aria-label="讀音約束">
          <DimChecklist
            legend="同韻"
            wholeLabel="整段押韻"
            positionSuffix="同韻"
            width={spanWidth}
            picks={rhyme}
            onChange={onRhymeChange}
            refValue={rhymeRef}
            onRefChange={onRhymeRefChange}
            refError={rhymeRefError}
            refPlaceholder="跟原韻"
          />
          <DimChecklist
            legend="同聲"
            wholeLabel="整段同聲母"
            positionSuffix="同聲"
            width={spanWidth}
            picks={initial}
            onChange={onInitialChange}
            refValue={initialRef}
            onRefChange={onInitialRefChange}
            refError={initialRefError}
            refPlaceholder="跟原聲"
          />
        </div>
        <p>更改條件只會重新找候選，不會改動句面。雙擊可改一字／通配；鎖定後點 ✎ 手打整段。</p>
        <p className="shortcut-hint">捷徑：空白鍵鎖定／取消 · 雙擊／Enter 改格 · U 復原 · 1–3 分組 · Enter（候選區）首候選 · A 套用</p>
      </div>
    </section>
  );
});
