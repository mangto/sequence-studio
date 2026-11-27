import React, { useMemo, useState } from 'react';
import { TYPES, T, ERAS, typeColor, examShort, eraOf, EXAMS } from '../data/meta.js';
import { Seg, useTip, tipProps } from '../components/ui.jsx';
import { useWidth } from '../lib/useWidth.js';

// draws its child at the container's real pixel width
function Sized({ children, min = 300 }) {
  const [ref, w] = useWidth(min);
  return <div ref={ref} className="chart-box">{w > 0 && children(w)}</div>;
}

function niceMax(v) { if (v <= 5) return 5; const m = 10 ** Math.floor(Math.log10(v)); return Math.ceil(v / m) * m; }
const Legend = () => (
  <div className="legend">{TYPES.map((t) => <span key={t.id}><span className="sw" style={{ background: typeColor(t.id) }} />{t.name}</span>)}</div>
);

function YearBars({ items, w }) {
  const tip = useTip();
  const years = []; for (let y = 2014; y <= 2027; y++) years.push(y);
  const rows = years.map((y) => { const c = {}; items.filter((i) => i.year === y).forEach((i) => { c[i.type] = (c[i.type] || 0) + 1; }); return { y, c, n: items.filter((i) => i.year === y).length }; });
  const W = w, H = Math.round(Math.max(300, Math.min(400, w * 0.52))), m = { l: 40, r: 10, t: 14, b: 34 };
  const max = niceMax(Math.max(...rows.map((r) => r.n), 1));
  const iw = W - m.l - m.r, ih = H - m.t - m.b, bw = Math.min(40, (iw / years.length) * 0.62);
  const x = (i) => m.l + (iw * (i + 0.5)) / years.length, y = (v) => m.t + ih - (v / max) * ih;
  const ticks = [0, max / 2, max];
  return (
    <svg width={W} height={H} role="img" aria-label="학년도별 수열 문항 수">
      {ticks.map((v) => <g key={v}><line className="axis" x1={m.l} x2={W - m.r} y1={y(v)} y2={y(v)} strokeWidth={v ? 0.5 : 1} /><text x={m.l - 8} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
      {[2016.5, 2021.5].map((b) => { const xi = x(b - 2014) ; return <line key={b} x1={xi} x2={xi} y1={m.t} y2={m.t + ih} stroke="var(--ink-3)" strokeDasharray="2 3" />; })}
      {rows.map((r, i) => {
        let acc = 0;
        const segs = TYPES.filter((t) => r.c[t.id]);
        return (
          <g key={r.y}>
            {segs.map((t, j) => {
              const v = r.c[t.id]; const y0 = y(acc), y1 = y(acc + v); acc += v;
              const h = Math.max(0, y0 - y1 - (j < segs.length - 1 ? 2 : 0));
              return <rect key={t.id} x={x(i) - bw / 2} y={y0 - h} width={bw} height={h} rx={j === segs.length - 1 ? 3 : 0} fill={typeColor(t.id)} />;
            })}
            <rect x={x(i) - iw / years.length / 2} y={m.t} width={iw / years.length} height={ih} fill="transparent"
              {...tipProps(tip, `<b>${r.y}학년도</b> ${r.n}문항<br>${segs.map((t) => `${T[t.id].name} ${r.c[t.id]}`).join('<br>')}`)} />
            <text x={x(i)} y={H - 12} textAnchor="middle">{iw / years.length >= 44 ? r.y : String(r.y).slice(2)}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Heatmap({ items, rowsN, w }) {
  const tip = useTip();
  const nos = Array.from({ length: rowsN }, (_, i) => i + 1);
  const cnt = (t, n) => items.filter((i) => i.type === t && i.no === n).length;
  const max = Math.max(1, ...TYPES.flatMap((t) => nos.map((n) => cnt(t.id, n))));
  const l = w < 640 ? 96 : 128, top = 24, ch = w < 640 ? 28 : 34;
  const cw = Math.max(9, (w - l - 6) / nos.length);
  const W = l + nos.length * cw + 4, H = top + TYPES.length * ch + 6;
  return (
    <svg width={W} height={H} role="img" aria-label="유형과 문항 번호별 출현 횟수">
      {nos.map((n, i) => (n === 1 || n % 5 === 0 || n === rowsN) && <text key={n} x={l + i * cw + cw / 2} y={15} textAnchor="middle">{n}</text>)}
      {TYPES.map((t, r) => (
        <g key={t.id}>
          <text x={l - 8} y={top + r * ch + ch / 2 + 5} textAnchor="end">{t.name}</text>
          {nos.map((n, i) => {
            const v = cnt(t.id, n);
            return <rect key={n} x={l + i * cw + 1} y={top + r * ch + 1} width={cw - 2} height={ch - 2} rx={3}
              fill={v ? typeColor(t.id) : 'var(--rule-2)'} fillOpacity={v ? 0.25 + 0.75 * (v / max) : 1}
              {...tipProps(tip, `<b>${n}번</b> ${t.name}<br>${v}회`)} />;
          })}
        </g>
      ))}
    </svg>
  );
}

function RecPositions({ items, open, w }) {
  const tip = useTip();
  const papers = [];
  for (let y = 2014; y <= 2027; y++) for (const ex of EXAMS) papers.push(`${y}|${ex}`);
  const rec = items.filter((i) => i.type === 'rec');
  const W = w, H = Math.round(Math.max(320, Math.min(420, w * 0.55))), m = { l: 40, r: 14, t: 14, b: 34 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const x = (i) => m.l + (iw * (i + 0.5)) / papers.length;
  const y = (n) => m.t + ((n - 1) / 29) * ih;
  return (
    <svg width={W} height={H} role="img" aria-label="귀납적 정의 문항의 번호 위치">
      {[1, 10, 15, 20, 22, 30].map((n) => <g key={n}><line className="axis" x1={m.l} x2={W - m.r} y1={y(n)} y2={y(n)} strokeWidth={0.5} /><text x={m.l - 8} y={y(n) + 4} textAnchor="end">{n}번</text></g>)}
      {Array.from({ length: 14 }, (_, k) => 2014 + k).filter((yy) => yy % 2 === 0).map((yy) => <text key={yy} x={x(papers.indexOf(`${yy}|9`))} y={H - 12} textAnchor="middle">{yy}</text>)}
      {rec.map((i) => {
        const px = x(papers.indexOf(`${i.year}|${i.exam}`)) + (i.track === 'B' || i.track === '나' ? 3 : 0), py = y(i.no);
        return (
          <g key={i.id} style={{ cursor: 'pointer' }} onClick={() => open(i.id)} {...tipProps(tip, `<b>${examShort(i)}번</b> ${i.pts}점<br>${i.summary.slice(0, 50)}…`)}>
            <circle cx={px} cy={py} r={12} fill="transparent" />
            <circle cx={px} cy={py} r={6.5} fill={i.pts === 4 ? 'var(--t-rec)' : 'var(--sheet)'} stroke="var(--t-rec)" strokeWidth={2} />
          </g>
        );
      })}
    </svg>
  );
}

function TagBars({ items }) {
  const m = new Map();
  items.forEach((i) => (i.tags || []).forEach((t) => m.set(t, (m.get(t) || 0) + 1)));
  const top = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14);
  if (!top.length) return <p className="muted small">태그가 없습니다.</p>;
  const max = top[0][1];
  return (
    <table className="list"><tbody>
      {top.map(([t, n]) => (
        <tr key={t}><td style={{ width: '42%' }}>{t}</td><td>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ height: 10, width: `${(n / max) * 100}%`, background: 'var(--ink-2)', borderRadius: '0 3px 3px 0' }} />
            <span className="small">{n}</span>
          </div>
        </td></tr>
      ))}
    </tbody></table>
  );
}

function insights(db) {
  const out = [];
  const recent = db.filter((i) => i.year >= 2025);
  const recR = recent.filter((i) => i.type === 'rec');
  out.push(['최근 세 학년도의 귀납적 정의', `2025–2027학년도 수열 ${recent.length}문항 중 ${recR.length}문항. 번호는 ${[...new Set(recR.map((i) => i.no))].sort((a, b) => a - b).join(', ')}번에 흩어져 있습니다.`]);
  const early = db.filter((i) => i.year >= 2022 && i.year <= 2024 && i.type === 'rec');
  const late = db.filter((i) => i.year >= 2025 && i.type === 'rec');
  const nos = (a) => [...new Set(a.map((i) => i.no))].sort((x, y) => x - y).join('·');
  out.push(['15번 공식의 변화', `2022–2024학년도 귀납적 정의 ${early.length}문항 중 15번은 ${early.filter((i) => i.no === 15).length}문항(번호 ${nos(early)}). 2025학년도 이후는 ${late.filter((i) => i.no === 15).length}문항(번호 ${nos(late)})입니다.`]);
  const s18 = db.filter((i) => i.year >= 2022 && i.no === 18);
  out.push(['단답형 18번', `공통 체제 18번 수열 ${s18.length}문항 중 Σ 계산이 ${s18.filter((i) => i.type === 'sum').length}문항입니다.`]);
  const blanks = db.filter((i) => (i.tags || []).some((t) => t.includes('빈칸')));
  const lastB = blanks.filter((i) => i.year >= 2022).map((i) => examShort(i) + '번');
  out.push(['빈칸 추론', `빈칸 추론형 ${blanks.length}문항 중 ${blanks.filter((i) => i.year <= 2021).length}문항이 2021학년도 이전입니다. 공통 체제에서는 ${lastB.length ? lastB.join(', ') : '아직 없습니다'}.`]);
  return out;
}

export default function Analysis({ db, open }) {
  const [era, setEra] = useState('all');
  const items = era === 'all' ? db : db.filter((i) => eraOf(i.year) === era);
  const [tagType, setTagType] = useState('rec');
  const ins = useMemo(() => insights(db), [db]);
  return (
    <div>
      <h2>수열 기출 분석</h2>
      <p className="lede">2014–2027학년도 평가원 6월·9월 모의평가와 수능에서 뽑은 수열 문항 {db.length}개를 기준으로 합니다. 수열의 극한과 급수 문항은 뺐습니다.</p>
      <div className="insights">{ins.map(([h, t]) => <div key={h} className="insight"><b>{h}</b>{t}</div>)}</div>
      <div className="row" style={{ marginBottom: 18 }}>
        <Seg label="시기" value={era} onChange={setEra} options={[['all', '전체'], ...ERAS.map((e) => [e.id, e.name])]} />
      </div>
      <div className="charts">
        <div className="chart"><h3>학년도별 수열 문항 수</h3><Legend /><Sized>{(w) => <YearBars items={db} w={w} />}</Sized>
          <p className="small muted">점선은 교육과정 체제가 바뀐 지점(A·B형, 가·나형, 공통)입니다. A·B형과 가·나형은 두 유형의 문항을 모두 셉니다.</p></div>
        <div className="chart"><h3>귀납적 정의 문항이 놓인 번호</h3>
          <div className="legend"><span><svg width="12" height="12"><circle cx="6" cy="6" r="4.5" fill="var(--t-rec)" /></svg>4점</span><span><svg width="12" height="12"><circle cx="6" cy="6" r="4.5" fill="none" stroke="var(--t-rec)" strokeWidth="1.6" /></svg>2·3점</span></div>
          <Sized>{(w) => <RecPositions items={db} open={open} w={w} />}</Sized>
          <p className="small muted">점을 누르면 원문이 열립니다.</p></div>
        <div className="chart"><h3>유형과 번호의 관계</h3><HeatmapWrap items={items} era={era} /></div>
        <div className="chart"><h3>자주 쓰인 장치</h3>
          <div className="chips" style={{ marginBottom: 10 }}>{TYPES.map((t) => (
            <button key={t.id} type="button" className="chip" aria-pressed={tagType === t.id} onClick={() => setTagType(t.id)}><span className="sw" style={{ background: typeColor(t.id) }} />{t.name}</button>
          ))}</div>
          <TagBars items={items.filter((i) => i.type === tagType)} /></div>
      </div>
    </div>
  );
}

function HeatmapWrap({ items, era }) {
  return (
    <>
      <p className="small muted" style={{ marginTop: 0 }}>진할수록 그 번호에 그 유형이 자주 나왔습니다.</p>
      <Sized>{(w) => <Heatmap items={items} rowsN={era === 'c' ? 22 : 30} w={w} />}</Sized>
    </>
  );
}
