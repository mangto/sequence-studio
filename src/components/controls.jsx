import React, { useRef, useState } from 'react';
import { Tex } from './ui.jsx';
import { srcToTex } from '../engine/expr.js';

// Big pill buttons for picking one option; wraps on narrow screens.
export function Choice({ value, options, onChange, label, size }) {
  return (
    <div className={`choice ${size || ''}`} role="radiogroup" aria-label={label}>
      {options.map(([v, l, hint]) => (
        <button key={String(v)} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} title={hint}>
          {l}
        </button>
      ))}
    </div>
  );
}

// Number field with − / + buttons.
export function Stepper({ value, onChange, min = -Infinity, max = Infinity, step = 1, label, width = 56 }) {
  const n = Number(value);
  const clamp = (v) => Math.min(max, Math.max(min, v));
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`${label} 줄이기`} onClick={() => onChange(clamp((Number.isFinite(n) ? n : 0) - step))}>−</button>
      <input type="text" inputMode="decimal" value={value} aria-label={label} style={{ width }} onChange={(e) => onChange(e.target.value)} />
      <button type="button" aria-label={`${label} 늘리기`} onClick={() => onChange(clamp((Number.isFinite(n) ? n : 0) + step))}>+</button>
    </div>
  );
}

// Expression input with a live math preview and insert buttons for common symbols.
const INSERTS = [
  ['a', 'a', '앞 항'], ['n', 'n', '항 번호'], ['p', 'k', '매개변수 k'],
  ['^', 'xʸ', '거듭제곱'], ['/', '÷', '나누기'], ['abs()', '|x|', '절댓값'], ['()', '( )', '괄호'],
];
export function ExprInput({ value, onChange, placeholder, label, ctx, funcs, extra = [], hidePreview }) {
  const ref = useRef(null);
  const [focus, setFocus] = useState(false);
  const insert = (s) => {
    const el = ref.current;
    const start = el?.selectionStart ?? value.length, end = el?.selectionEnd ?? value.length;
    const isPair = s.endsWith('()');
    const text = value.slice(0, start) + s + value.slice(end);
    onChange(text);
    requestAnimationFrame(() => { if (!el) return; el.focus(); const pos = start + s.length - (isPair ? 1 : 0); el.setSelectionRange(pos, pos); });
  };
  let tex = '';
  if (!hidePreview && value) tex = srcToTex(value, ctx, funcs);
  return (
    <div className={`expr ${focus ? 'focus' : ''}`}>
      <input ref={ref} type="text" value={value} placeholder={placeholder} aria-label={label} spellCheck={false}
        onChange={(e) => onChange(e.target.value)} onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)} />
      {tex && <span className="expr-prev" aria-hidden="true"><Tex src={tex} /></span>}
      {focus && (
        <div className="inserts" onMouseDown={(e) => e.preventDefault()}>
          {[...INSERTS, ...extra].map(([s, l, t]) => <button key={s} type="button" title={t} onClick={() => insert(s)}>{l}</button>)}
        </div>
      )}
    </div>
  );
}

// One step of the editor: numbered header with a one-line summary, body shown when open.
export function Step({ n, title, summary, open, onToggle, children }) {
  return (
    <section className={`step ${open ? 'open' : ''}`}>
      <button type="button" className="step-head" aria-expanded={open} onClick={onToggle}>
        <span className="step-n">{n}</span>
        <span className="step-t">{title}</span>
        {!open && summary && <span className="step-s">{summary}</span>}
        <span className="step-caret" aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      {open && <div className="step-body">{children}</div>}
    </section>
  );
}
