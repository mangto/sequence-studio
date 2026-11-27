import React, { useMemo, useState } from 'react';
import { Modal, TypeBadge, Tex, MathText } from './ui.jsx';
import { examTitle, examShort, T } from '../data/meta.js';
import { solve, fmt, parseNum } from '../engine/seq.js';
import { normalizeState } from '../engine/state.js';
import { near } from '../engine/expr.js';
import { recTex, eqSegments } from '../engine/text.js';
import { solveEq, normalizeEq } from '../engine/model.js';
import { Segments } from './ui.jsx';

const CIRC = '①②③④⑤';

export function expectedValue(it) {
  if (typeof it.answer === 'number') return it.answer;
  if (it.choices && CIRC.includes(it.answer)) return parseNum(it.choices[CIRC.indexOf(it.answer)]);
  return null;
}

export function similarItems(it, db, n = 6) {
  const tags = new Set(it.tags || []);
  return db
    .filter((o) => o.id !== it.id)
    .map((o) => ({ o, s: (o.type === it.type ? 2 : 0) + (o.tags || []).filter((t) => tags.has(t)).length * 1.5 - Math.abs(o.year - it.year) * 0.05 + (o.summary === it.summary ? -9 : 0) }))
    .filter((x) => x.s > 1.5)
    .sort((a, b) => b.s - a.s)
    .slice(0, n)
    .map((x) => x.o);
}

export default function ItemModal({ item, db, onClose, onOpen, toWorkshop, addToSheet }) {
  const [check, setCheck] = useState(null);
  const sim = useMemo(() => (item ? similarItems(item, db) : []), [item, db]);
  if (!item) return null;
  const it = item;
  const run = () => {
    const r = it.model && (!it.rec || it.rec.partial) ? solveEq(normalizeEq(it.model)) : solve(normalizeState(it.rec));
    const exp = expectedValue(it);
    setCheck({ got: r.answer, exp, ok: exp != null && r.answer != null && near(r.answer, exp), n: r.metrics?.count });
  };
  return (
    <Modal open onClose={() => { setCheck(null); onClose(); }} title={examTitle(it)} wide>
      <div className="badges">
        <TypeBadge type={it.type} />
        {it.pts && <span className="badge">{it.pts}점</span>}
        <span className="badge">{it.format === 'mc' ? '5지선다' : '단답형'}</span>
        <span className="badge">정답 {String(it.answer)}</span>
        {(it.rec || it.model) && <span className="badge ok">제작실에서 다시 풀기 가능</span>}
        {it.edited && <span className="badge warn">직접 고친 기록</span>}
        {it.user && <span className="badge warn">직접 추가한 기록</span>}
      </div>
      {it.img && <img className="item-img" src={it.img} alt={`${examTitle(it)} 문항 원문`} loading="lazy" />}
      <p className="copyright">문항 원문 저작권: 한국교육과정평가원. 개인 연구·수업 준비용으로만 쓰세요.</p>
      <p style={{ fontFamily: 'var(--serif)', fontSize: 16, lineHeight: 1.75, margin: '12px 0 6px' }}><MathText text={it.summary} /></p>
      {it.tags?.length > 0 && <div className="small" style={{ color: 'var(--ink-2)', marginBottom: 10 }}>{it.tags.map((t) => `#${t}`).join('  ')}</div>}
      {(it.rec || it.model) && (
        <div className="panel" style={{ margin: '10px 0' }}>
          <div className="small muted">제작실 모델</div>
          {it.model && (!it.rec || it.rec.partial)
            ? <div className="paper" style={{ border: 0, padding: '6px 0', maxWidth: 'none', fontSize: 15.5 }}><Segments segs={eqSegments(normalizeEq(it.model))} /></div>
            : <div style={{ overflowX: 'auto' }}><Tex src={recTex(normalizeState(it.rec))} display /></div>}
          {(it.model?.note || it.rec?.note) && <p className="note">{it.model?.note || it.rec?.note}</p>}
          <div className="row">
            <button className="btn primary" onClick={() => toWorkshop({ ...it, title: examShort(it) })}>제작실로 불러오기</button>
            <button className="btn" onClick={run}>엔진으로 다시 풀기</button>
            {check && (
              <span className="small" style={{ color: check.ok ? 'var(--ok)' : 'var(--bad)' }}>
                엔진 {fmt(check.got)}, 정답 {fmt(check.exp)}{check.ok ? ' (일치)' : ' (불일치)'}
              </span>
            )}
          </div>
        </div>
      )}
      <div className="row" style={{ margin: '12px 0 18px' }}>
        <button className="btn" onClick={() => addToSheet({ kind: 'kice', id: it.id })}>시험지에 담기</button>
        {it.ref && <a className="btn ghost" href={it.ref} target="_blank" rel="noreferrer">평가원 게시판에서 원본 PDF</a>}
      </div>
      {sim.length > 0 && (
        <>
          <h3>비슷한 기출</h3>
          <table className="list">
            <tbody>
              {sim.map((o) => (
                <tr key={o.id} className="click" tabIndex={0} onClick={() => { setCheck(null); onOpen(o.id); }} onKeyDown={(e) => e.key === 'Enter' && onOpen(o.id)}>
                  <td style={{ whiteSpace: 'nowrap' }}>{examShort(o)}</td>
                  <td>{T[o.type]?.name}</td>
                  <td className="small"><MathText text={o.summary} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Modal>
  );
}
