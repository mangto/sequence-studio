import React from 'react';
import { examTitle, examShort } from '../data/meta.js';
import { Segments, Tex, Field } from '../components/ui.jsx';
import { numTex } from '../engine/expr.js';

const CIRC = '①②③④⑤';

export default function SheetBuilder({ sheet, setSheet, db, mine, go }) {
  const resolve = (e) => (e.kind === 'kice' ? db.find((i) => i.id === e.id) : mine.find((m) => m.id === e.id));
  const entries = sheet.entries.map((e) => ({ e, it: resolve(e) })).filter((x) => x.it);
  const move = (i, d) => setSheet((s) => { const a = [...s.entries]; const j = i + d; if (j < 0 || j >= a.length) return s; [a[i], a[j]] = [a[j], a[i]]; return { ...s, entries: a }; });
  const remove = (i) => setSheet((s) => ({ ...s, entries: s.entries.filter((_, j) => j !== i) }));
  const answerOf = ({ e, it }) => (e.kind === 'kice' ? String(it.answer) : it.choices ? `${CIRC[it.choices.findIndex((c) => c.correct)]} (${it.answer})` : it.answer);

  return (
    <div className="sheetb">
      <aside className="panel noprint">
        <h2>시험지 만들기</h2>
        <p className="small muted" style={{ marginTop: 0 }}>문항 탐색이나 제작실에서 “시험지에 담기”를 누른 문항이 여기에 모입니다. 순서를 정하고 인쇄하세요.</p>
        <div className="stack">
          <Field label="시험지 제목"><input type="text" value={sheet.title} onChange={(e) => setSheet({ ...sheet, title: e.target.value })} /></Field>
          <div className="row">
            <Field label="첫 문항 번호"><input type="number" min="1" value={sheet.start} onChange={(e) => setSheet({ ...sheet, start: +e.target.value || 1 })} /></Field>
            <label className="small"><input type="checkbox" checked={sheet.showKey} onChange={(e) => setSheet({ ...sheet, showKey: e.target.checked })} /> 정답표 붙이기</label>
          </div>
        </div>
        <div className="order-list" style={{ margin: '14px 0' }}>
          {entries.length === 0 && <p className="muted small">아직 담은 문항이 없습니다. <a href="#/library">문항 탐색</a>에서 골라 보세요.</p>}
          {entries.map(({ e, it }, i) => (
            <div className="it" key={`${e.kind}${e.id}`}>
              <b>{sheet.start + i}</b>
              <span className="small">{e.kind === 'kice' ? examShort(it) + '번' : it.title}</span>
              <span>
                <button className="xbtn" aria-label="위로" onClick={() => move(i, -1)}>↑</button>
                <button className="xbtn" aria-label="아래로" onClick={() => move(i, 1)}>↓</button>
                <button className="xbtn" aria-label="빼기" onClick={() => remove(i)}>×</button>
              </span>
            </div>
          ))}
        </div>
        <div className="row">
          <button className="btn primary" onClick={() => window.print()} disabled={!entries.length}>인쇄하기</button>
          <button className="btn danger" onClick={() => { if (window.confirm('담은 문항을 모두 뺄까요?')) setSheet({ ...sheet, entries: [] }); }} disabled={!entries.length}>모두 빼기</button>
        </div>
        <p className="copyright">기출 문항 이미지의 저작권은 한국교육과정평가원에 있습니다. 수업·연구용으로만 쓰세요.</p>
      </aside>
      <section>
        <div className="a4">
          <div className="a4-head"><small>{sheet.title}</small><b>수학 영역</b></div>
          <div className="cols">
            {entries.map(({ e, it }, i) => (
              <div className="qitem" key={`${e.kind}${e.id}`}>
                {e.kind === 'kice' ? (
                  <>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}><b style={{ fontSize: 16 }}>{sheet.start + i}.</b><span style={{ fontSize: 11 }}>({examTitle(it)})</span></div>
                    <img src={it.img} alt={`${examTitle(it)} 원문`} />
                  </>
                ) : (
                  <div className="q"><span className="qno">{sheet.start + i}.</span>
                    <div className="qbody"><Segments segs={it.segs} /> <span className="pts">[{it.pts}점]</span>
                      {it.choices && <div className="choices">{it.choices.map((c, k) => <span key={k}>{CIRC[k]} <Tex src={numTex(c.v)} /></span>)}</div>}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
          {sheet.showKey && entries.length > 0 && (
            <div className="anskey"><b>정답</b>{entries.map((x, i) => <span key={i} style={{ marginLeft: 18, whiteSpace: 'nowrap' }}>{sheet.start + i}. {answerOf(x)}</span>)}</div>
          )}
        </div>
      </section>
    </div>
  );
}
