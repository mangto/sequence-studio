import React, { useCallback, useEffect, useMemo, useState } from 'react';
import BASE from './data/items.json';
import { examOrder } from './data/meta.js';
import { useStored } from './lib/store.js';
import { normalizeState } from './engine/state.js';
import { MODELS } from './data/models.js';
import { itemToState } from './views/Workshop.jsx';
import { PRESETS } from './data/presets.js';
import { ToastProvider, TipProvider, useToast } from './components/ui.jsx';
import ItemModal from './components/ItemModal.jsx';
import Atlas from './views/Atlas.jsx';
import Library from './views/Library.jsx';
import Analysis from './views/Analysis.jsx';
import Workshop from './views/Workshop.jsx';
import SheetBuilder from './views/SheetBuilder.jsx';
import DataView from './views/DataView.jsx';

const ROUTES = [
  ['atlas', '기출 지도'], ['library', '문항 탐색'], ['analysis', '분석'],
  ['work', '제작실'], ['sheet', '시험지'], ['data', '데이터'],
];

// every past item carries the workshop model that re-creates it
const BASE_FULL = BASE.map((i) => {
  const m = MODELS[i.id];
  if (!m) return i;
  const { ch, ...model } = m;
  return { ...i, model, choices: i.choices || (ch ? ch.map(String) : undefined) };
});

export function mergeDB(base, user) {
  const map = new Map(base.map((i) => [i.id, i]));
  for (const [id, it] of Object.entries(user.edits || {})) if (map.has(id)) map.set(id, { ...map.get(id), ...it, edited: true });
  for (const it of user.added || []) map.set(it.id, { ...it, user: true });
  for (const id of user.hidden || []) map.delete(id);
  return [...map.values()].sort((a, b) => examOrder(a) - examOrder(b));
}

function useRoute() {
  const get = () => (window.location.hash.replace(/^#\/?/, '') || 'atlas').split('?')[0];
  const [r, setR] = useState(get);
  useEffect(() => { const h = () => setR(get()); window.addEventListener('hashchange', h); return () => window.removeEventListener('hashchange', h); }, []);
  const go = useCallback((to) => { window.location.hash = `/${to}`; window.scrollTo(0, 0); }, []);
  return [ROUTES.some(([k]) => k === r) ? r : 'atlas', go];
}

function Shell() {
  const [route, go] = useRoute();
  const toast = useToast();
  const [user, setUser] = useStored('seq2.user', { edits: {}, added: [], hidden: [] });
  const db = useMemo(() => mergeDB(BASE_FULL, user), [user]);
  const [mine, setMine] = useStored('seq2.mine', []);
  const [sheet, setSheet] = useStored('seq2.sheet', { title: '수열 연습', start: 1, entries: [], showKey: true });
  const [W, setW] = useStored('seq2.work', () => normalizeState(PRESETS[0].rec, { title: PRESETS[0].name }));
  const [openId, setOpenId] = useState(null);
  const openItem = db.find((i) => i.id === openId);

  const toWorkshop = useCallback((it) => {
    setW(itemToState(it));
    setOpenId(null);
    go('work');
    toast('제작실에 불러왔습니다');
  }, [setW, go, toast]);

  const addToSheet = useCallback((entry) => {
    setSheet((s) => (s.entries.some((e) => e.kind === entry.kind && e.id === entry.id) ? s : { ...s, entries: [...s.entries, entry] }));
    toast('시험지에 담았습니다');
  }, [setSheet, toast]);

  const ctx = { db, user, setUser, mine, setMine, sheet, setSheet, W, setW, open: setOpenId, toWorkshop, addToSheet, go };
  const checked = db.filter((i) => (i.rec && !i.rec.partial) || i.model).length;

  return (
    <>
      <header className="wrap mast">
        <div className="mast-row">
          <div>
            <small>평가원 수학 수열 문항 분석과 제작</small>
            <h1>수열 출제실</h1>
          </div>
          <div className="mast-box" aria-live="polite"><b>기출 {db.length}</b><span>엔진 검증 {checked}</span></div>
        </div>
        <div className="mast-rule" />
        <nav className="tabs" aria-label="화면">
          {ROUTES.map(([k, l]) => <a key={k} href={`#/${k}`} aria-current={route === k ? 'page' : undefined}>{l}</a>)}
        </nav>
      </header>
      <main className="wrap view">
        {route === 'atlas' && <Atlas {...ctx} />}
        {route === 'library' && <Library {...ctx} />}
        {route === 'analysis' && <Analysis {...ctx} />}
        {route === 'work' && <Workshop {...ctx} />}
        {route === 'sheet' && <SheetBuilder {...ctx} />}
        {route === 'data' && <DataView {...ctx} />}
      </main>
      <ItemModal item={openItem} db={db} onClose={() => setOpenId(null)} onOpen={setOpenId} toWorkshop={toWorkshop} addToSheet={addToSheet} />
    </>
  );
}

export default function App() {
  return <ToastProvider><TipProvider><Shell /></TipProvider></ToastProvider>;
}
