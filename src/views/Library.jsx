import React, { useMemo, useState } from 'react';
import { TYPES, T, ERAS, EXAMS, EXAM_LABEL, typeColor, examTitle, eraOf } from '../data/meta.js';
import { useStored } from '../lib/store.js';
import { MathText } from '../components/ui.jsx';

const DEFAULT = { q: '', eras: ['c', 'gn', 'ab'], exams: ['6', '9', '수능'], types: TYPES.map((t) => t.id), pts: [2, 3, 4], fmt: 'all', recOnly: false, sort: 'new' };

export default function Library({ db, open, addToSheet }) {
  const [f, setF] = useStored('seq2.libFilter', DEFAULT);
  const set = (k, v) => setF((o) => ({ ...o, [k]: v }));
  const tog = (k, v) => setF((o) => { const s = new Set(o[k]); s.has(v) ? s.delete(v) : s.add(v); return { ...o, [k]: [...s] }; });
  const [limit, setLimit] = useState(60);

  const list = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    let r = db.filter((i) => f.eras.includes(eraOf(i.year)) && f.exams.includes(i.exam) && f.types.includes(i.type)
      && (i.pts == null || f.pts.includes(i.pts)) && (f.fmt === 'all' || i.format === f.fmt) && (!f.recOnly || i.rec));
    if (q) r = r.filter((i) => `${examTitle(i)} ${i.summary} ${(i.tags || []).join(' ')} ${T[i.type]?.name}`.toLowerCase().includes(q));
    if (f.sort === 'new') r = [...r].reverse();
    if (f.sort === 'no') r = [...r].sort((a, b) => a.no - b.no);
    return r;
  }, [db, f]);

  const tagCounts = useMemo(() => {
    const m = new Map();
    list.forEach((i) => (i.tags || []).forEach((t) => m.set(t, (m.get(t) || 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14);
  }, [list]);

  return (
    <div className="lib">
      <aside className="filters" aria-label="걸러 보기">
        <input type="search" placeholder="요약, 태그, 번호로 찾기" value={f.q} onChange={(e) => set('q', e.target.value)} aria-label="검색" />
        <fieldset><legend>시기</legend>
          <div className="checks">{ERAS.map((e) => <label key={e.id}><input type="checkbox" checked={f.eras.includes(e.id)} onChange={() => tog('eras', e.id)} /> {e.name}</label>)}</div>
        </fieldset>
        <fieldset><legend>시험</legend>
          <div className="checks">{EXAMS.map((x) => <label key={x}><input type="checkbox" checked={f.exams.includes(x)} onChange={() => tog('exams', x)} /> {EXAM_LABEL[x]}</label>)}</div>
        </fieldset>
        <fieldset><legend>유형</legend>
          <div className="chips">{TYPES.map((t) => (
            <button key={t.id} type="button" className="chip" aria-pressed={f.types.includes(t.id)} onClick={() => tog('types', t.id)}>
              <span className="sw" style={{ background: typeColor(t.id) }} />{t.name}
            </button>
          ))}</div>
        </fieldset>
        <fieldset><legend>배점과 형식</legend>
          <div className="checks">{[2, 3, 4].map((p) => <label key={p}><input type="checkbox" checked={f.pts.includes(p)} onChange={() => tog('pts', p)} /> {p}점</label>)}</div>
          <select value={f.fmt} onChange={(e) => set('fmt', e.target.value)} aria-label="형식">
            <option value="all">5지선다와 단답형</option><option value="mc">5지선다만</option><option value="sa">단답형만</option>
          </select>
          <label className="small"><input type="checkbox" checked={f.recOnly} onChange={(e) => set('recOnly', e.target.checked)} /> 제작실로 재현 가능한 문항만</label>
        </fieldset>
        {tagCounts.length > 0 && (
          <fieldset><legend>자주 나온 태그</legend>
            <div className="chips">{tagCounts.map(([t, n]) => <button key={t} type="button" className="chip" aria-pressed="true" onClick={() => set('q', t)}>{t} <span className="muted">{n}</span></button>)}</div>
          </fieldset>
        )}
        <button className="btn ghost" onClick={() => setF(DEFAULT)}>조건 초기화</button>
      </aside>
      <section>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>{list.length}개 문항</h2>
          <select value={f.sort} onChange={(e) => set('sort', e.target.value)} aria-label="정렬">
            <option value="new">최근 시험부터</option><option value="old">오래된 시험부터</option><option value="no">문항 번호 순</option>
          </select>
        </div>
        {list.length === 0 && <p className="muted">조건에 맞는 문항이 없습니다. 왼쪽 조건을 넓혀 보세요.</p>}
        <div className="cards">
          {list.slice(0, limit).map((i) => (
            <article key={i.id} className="card" tabIndex={0} onClick={() => open(i.id)} onKeyDown={(e) => e.key === 'Enter' && open(i.id)}>
              <div className="head">
                <b>{examTitle(i)}</b>
                <span className="small muted">{i.pts}점</span>
              </div>
              <div className="badges" style={{ margin: 0 }}>
                <span className="badge"><span className="sw" style={{ background: typeColor(i.type) }} />{T[i.type]?.name}</span>
                {i.rec && <span className="badge ok">재현 가능</span>}
                <span className="badge">정답 {String(i.answer)}</span>
              </div>
              {i.img && <div className="thumb"><img className="item-img" src={i.img} alt="" loading="lazy" /></div>}
              <p><MathText text={i.summary} /></p>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button className="btn ghost" onClick={(e) => { e.stopPropagation(); addToSheet({ kind: 'kice', id: i.id }); }}>시험지에 담기</button>
              </div>
            </article>
          ))}
        </div>
        {list.length > limit && <div style={{ textAlign: 'center', marginTop: 18 }}><button className="btn" onClick={() => setLimit((l) => l + 60)}>60개 더 보기</button></div>}
      </section>
    </div>
  );
}
