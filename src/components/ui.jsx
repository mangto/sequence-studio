import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import katex from 'katex';
import { T, typeColor } from '../data/meta.js';

export function Tex({ src, display = false, className }) {
  const html = useMemo(() => {
    try { return katex.renderToString(String(src ?? ''), { throwOnError: false, displayMode: display }); }
    catch { return String(src); }
  }, [src, display]);
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

// plain summary text with light math notation (a_n, S_{10}, 2^{a_n}) rendered inline
const MATHY = /([A-Za-z0-9]+(?:_\{[^}]+\}|_[A-Za-z0-9]+)(?:\^\{[^}]+\}|\^[A-Za-z0-9]+)?|[0-9A-Za-z)]\^\{[^}]+\})/g;
export function MathText({ text }) {
  const parts = String(text ?? '').split(MATHY);
  return parts.map((p, i) => (i % 2 ? <Tex key={i} src={p} /> : <React.Fragment key={i}>{p}</React.Fragment>));
}

export function Segments({ segs }) {
  return segs.map(([k, v], i) => {
    if (k === 't') return <React.Fragment key={i}>{v}</React.Fragment>;
    if (k === 'br') return <br key={i} />;
    if (k === 'blank') return <span key={i} className="qblank">({v})</span>;
    if (k === 'box') return <div key={i} className="qbox">{v.map((line, j) => <div key={j}><Segments segs={line} /></div>)}</div>;
    return <Tex key={i} src={v} display={k === 'd'} />;
  });
}

export function TypeDot({ type, size = 10 }) {
  return <span className="sw" style={{ background: typeColor(type), width: size, height: size }} aria-hidden="true" />;
}
export function TypeBadge({ type }) {
  return <span className="badge"><TypeDot type={type} />{T[type]?.name || type}</span>;
}

export function Seg({ value, options, onChange, label }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  );
}

export function Field({ label, children, grow }) {
  return <label className="f" style={grow ? { flex: 1 } : undefined}>{label}{children}</label>;
}

// ---- toast
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [msg, setMsg] = useState(null);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 1900); return () => clearTimeout(t); }, [msg]);
  return (
    <ToastCtx.Provider value={setMsg}>
      {children}
      <div className="toast" role="status" style={{ display: msg ? 'block' : 'none' }}>{msg}</div>
    </ToastCtx.Provider>
  );
}

// ---- tooltip (one floating element for all charts)
const TipCtx = createContext(null);
export const useTip = () => useContext(TipCtx);
export function TipProvider({ children }) {
  const [tip, setTip] = useState(null);
  const api = useMemo(() => ({
    show: (html, ev) => setTip({ html, x: ev.clientX, y: ev.clientY }),
    move: (ev) => setTip((t) => (t ? { ...t, x: ev.clientX, y: ev.clientY } : t)),
    hide: () => setTip(null),
  }), []);
  return (
    <TipCtx.Provider value={api}>
      {children}
      {tip && (
        <div className="tip" role="tooltip" style={{ left: Math.min(tip.x + 14, window.innerWidth - 270), top: Math.min(tip.y + 14, window.innerHeight - 120) }}
          dangerouslySetInnerHTML={{ __html: tip.html }} />
      )}
    </TipCtx.Provider>
  );
}
export function tipProps(tip, html) {
  return { onMouseEnter: (e) => tip.show(html, e), onMouseMove: tip.move, onMouseLeave: tip.hide };
}

export function Flags({ flags }) {
  if (!flags?.length) return null;
  return <div>{flags.map(([k, m], i) => <div key={i} className={`flag ${k}`}>{m}</div>)}</div>;
}

export function Modal({ open, onClose, title, children, wide }) {
  useEffect(() => {
    if (!open) return;
    const h = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-back" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head"><h3>{title}</h3><button className="xbtn" onClick={onClose} aria-label="닫기">×</button></div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
