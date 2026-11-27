import React, { useMemo, useState } from 'react';
import { TYPES, T, ERAS, EXAMS, EXAM_LABEL, TRACK_LABEL, typeColor, examTitle } from '../data/meta.js';
import { Seg, TypeBadge, useTip, tipProps, MathText } from '../components/ui.jsx';
import { useStored } from '../lib/store.js';

// papers known to have no 수학Ⅰ·Ⅱ 수열 unit (가형 2017–2020)
const NO_SEQ = (y, tr) => tr === '가' && y <= 2020;

export default function Atlas({ db, open, toWorkshop }) {
  const tip = useTip();
  const [eraId, setEra] = useStored('seq2.atlasEra', 'c');
  const [types, setTypes] = useState(() => new Set(TYPES.map((t) => t.id)));
  const [sel, setSel] = useState(null);
  const era = ERAS.find((e) => e.id === eraId) || ERAS[0];

  const cols = useMemo(() => {
    const out = [];
    for (let y = era.years[0]; y <= era.years[1]; y++) for (const ex of EXAMS) for (const tr of era.tracks) out.push({ y, ex, tr, first: ex === '6' && tr === era.tracks[0] });
    return out;
  }, [era]);
  const index = useMemo(() => {
    const m = new Map();
    for (const it of db) m.set(`${it.year}|${it.exam}|${it.track}|${it.no}`, it);
    return m;
  }, [db]);
  const groups = era.rows === 22 ? [[1, 5], [6, 10], [11, 15], [16, 22]] : [[1, 5], [6, 10], [11, 15], [16, 21], [22, 30]];
  const selItem = sel && index.get(sel);
  const eraItems = db.filter((i) => i.year >= era.years[0] && i.year <= era.years[1]);

  const toggle = (id) => setTypes((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n.size ? n : new Set(TYPES.map((t) => t.id)); });

  return (
    <div className="atlas">
      <div>
        <h2>어느 자리에 어떤 수열이 나왔나</h2>
        <p className="lede">답안지 한 줄이 시험지 한 부입니다. 칠해진 칸이 수열 문항이고, 칸을 누르면 오른쪽에 원문과 구조가 나옵니다. 점선 칸은 그 시험지 범위에 수열 단원이 없는 경우입니다.</p>
        <div className="atlas-tools">
          <Seg label="교육과정 시기" value={era.id} onChange={(v) => { setEra(v); setSel(null); }} options={ERAS.map((e) => [e.id, e.name])} />
          <div className="chips" aria-label="유형 걸러 보기">
            {TYPES.map((t) => (
              <button key={t.id} type="button" className="chip" aria-pressed={types.has(t.id)} onClick={() => toggle(t.id)}>
                <span className="sw" style={{ background: typeColor(t.id) }} />{t.name}
              </button>
            ))}
          </div>
        </div>
        <div className="sheet-wrap">
          <table className="omr">
            <thead>
              <tr className="y">
                <th className="no" rowSpan={era.tracks.length > 1 ? 3 : 2}>문항</th>
                {Array.from({ length: era.years[1] - era.years[0] + 1 }, (_, i) => era.years[0] + i).map((y) => <th key={y} colSpan={3 * era.tracks.length} className="gs">{y}</th>)}
              </tr>
              <tr className="e">
                {cols.filter((c) => c.tr === era.tracks[0]).map((c) => <th key={`${c.y}${c.ex}`} colSpan={era.tracks.length} className={c.ex === '6' ? 'gs' : ''}>{EXAM_LABEL[c.ex]}</th>)}
              </tr>
              {era.tracks.length > 1 && (
                <tr className="k">{cols.map((c) => <th key={`${c.y}${c.ex}${c.tr}`} className={c.first ? 'gs' : ''}>{c.tr}</th>)}</tr>
              )}
            </thead>
            {groups.map(([a, b], gi) => (
              <tbody key={gi} className={a === era.mc + 1 ? 'short' : ''}>
                {Array.from({ length: b - a + 1 }, (_, i) => a + i).map((no) => (
                  <tr key={no}>
                    <th className="no" scope="row">{no}</th>
                    {cols.map((c) => {
                      const key = `${c.y}|${c.ex}|${c.tr}|${no}`;
                      const it = index.get(key);
                      const na = NO_SEQ(c.y, c.tr);
                      const label = `${c.y}학년도 ${EXAM_LABEL[c.ex]}${c.tr !== '공통' ? ' ' + TRACK_LABEL[c.tr] : ''} ${no}번, ${it ? T[it.type].name : na ? '수열 단원 없음' : '수열 아님'}`;
                      const cls = ['cell', it ? 'on' : '', it && !types.has(it.type) ? 'dim' : '', na ? 'na' : '', sel === key ? 'sel' : ''].join(' ');
                      return (
                        <td key={key} className={c.first ? 'gs' : ''}>
                          <button type="button" className={cls} style={it ? { '--c': typeColor(it.type) } : undefined}
                            tabIndex={it ? 0 : -1} aria-label={label} onClick={() => it && setSel(key)}
                            {...tipProps(tip, `<b>${label.split(',')[0]}</b><br>${label.split(', ')[1]}${it ? '<br>' + it.summary.slice(0, 60) + '…' : ''}`)}>
                            {it ? T[it.type].glyph : ''}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
          <div className="sheet-key"><span>{era.note}</span><span>1–{era.mc} 객관식, {era.mc + 1}–{era.rows} 단답형</span></div>
        </div>
      </div>
      <aside className="detail" aria-live="polite">
        {selItem ? (
          <>
            <h3>{examTitle(selItem)}</h3>
            <div className="badges">
              <TypeBadge type={selItem.type} />
              {selItem.pts && <span className="badge">{selItem.pts}점</span>}
              <span className="badge">정답 {String(selItem.answer)}</span>
              {selItem.rec && <span className="badge ok">제작실 재현</span>}
            </div>
            {selItem.img && <img className="item-img" src={selItem.img} alt={`${examTitle(selItem)} 원문`} />}
            <p className="sum" style={{ marginTop: 10 }}><MathText text={selItem.summary} /></p>
            <div className="tags">{selItem.tags.map((t) => `#${t}`).join('  ')}</div>
            <div className="row" style={{ marginTop: 14 }}>
              <button className="btn" onClick={() => open(selItem.id)}>자세히 보기</button>
              {selItem.rec && <button className="btn primary" onClick={() => toWorkshop(selItem)}>제작실로 불러오기</button>}
            </div>
          </>
        ) : (
          <>
            <h3>문항을 고르세요</h3>
            <p className="muted" style={{ fontSize: 14 }}>칠해진 칸을 누르면 원문 이미지, 구조 요약, 정답이 여기에 나옵니다.</p>
            <EraSummary items={eraItems} era={era} />
          </>
        )}
      </aside>
    </div>
  );
}

function EraSummary({ items, era }) {
  const byType = TYPES.map((t) => [t, items.filter((i) => i.type === t.id).length]).filter(([, n]) => n);
  const rec = items.filter((i) => i.type === 'rec');
  const pos = {};
  rec.forEach((i) => { pos[i.no] = (pos[i.no] || 0) + 1; });
  const top = Object.entries(pos).sort((a, b) => b[1] - a[1]).slice(0, 4);
  return (
    <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 12, marginTop: 12 }}>
      <h3>{era.name}</h3>
      <p className="small" style={{ margin: '0 0 8px' }}>수열 문항 {items.length}개</p>
      <table className="list"><tbody>
        {byType.map(([t, n]) => <tr key={t.id}><td><span className="sw" style={{ background: typeColor(t.id), marginRight: 6 }} />{t.name}</td><td className="num">{n}</td></tr>)}
      </tbody></table>
      {top.length > 0 && <p className="small" style={{ marginTop: 10 }}>귀납적 정의 문항이 가장 자주 놓인 번호: {top.map(([n, c]) => `${n}번(${c})`).join(', ')}</p>}
    </div>
  );
}
