import { useEffect, useRef, useState } from 'react';

const read = (key, fallback) => {
  try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
};
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ } };

// useState that persists to localStorage (per browser)
export function useStored(key, fallback) {
  const [v, setV] = useState(() => read(key, typeof fallback === 'function' ? fallback() : fallback));
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } write(key, v); }, [key, v]);
  return [v, setV];
}

export const uid = () => Math.random().toString(36).slice(2, 10);

export function downloadJSON(name, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove(); return ok;
  }
}
