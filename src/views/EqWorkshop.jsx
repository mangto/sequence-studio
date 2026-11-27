import React, { useEffect, useMemo, useState } from 'react';
import { solveEq, TEMPLATES, DOMS } from '../engine/model.js';
import { buildChoices, fmt } from '../engine/seq.js';
import { numTex } from '../engine/expr.js';
import { eqSegments } from '../engine/text.js';
import { Tex, Flags, useToast } from '../components/ui.jsx';
import { Choice, Stepper, ExprInput, Step } from '../components/controls.jsx';
import { uid, useStored } from '../lib/store.js';
import { useWidth } from '../lib/useWidth.js';
import { WorkshopBar, PaperView } from './Workshop.jsx';

function useDebounced(v, ms) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}
const ASK = [['value', '값'], ['sum', '모든 값의 합'], ['product', '모든 값의 곱'], ['sumsq', '제곱의 합'], ['max', '최댓값'], ['min', '최솟값'], ['maxPlusMin', '최댓값+최솟값'], ['count', '개수']];
const LABEL = '가나다라마바사';
const SEQ_INSERTS = [['sum(k,1,n,)', 'Σ', '합: sum(k, 시작, 끝, 식)'], ['exists(m,1,100,)', '∃', '존재: exists(m, 시작, 끝, 조건)'], ['forall(n,1,100,)', '∀', '모두: forall(n, 시작, 끝, 조건)'], ['cnt(n,1,100,)', '#', '개수: cnt(n, 시작, 끝, 조건)'], ['if(,,)', 'if', '경우 나누기: if(조건, 참일 때, 거짓일 때)'], ['==', '=', '같다'], ['&&', '그리고', '두 조건 모두']];

export default function EqWorkshop({ W, setW, db, open, setMine, addToSheet }) {
  const toast = useToast();
  const [pane, setPane] = useStored('seq2.eqPane', 'sols');
  const [steps, setSteps] = useStored('seq2.eqSteps', [1, 3, 4]);
  const D = useDebounced(W, 250);
  const result = useMemo(() => solveEq(D), [D]);
  const choices = useMemo(() => buildChoices(result, D.qfmt), [result, D.qfmt]);
  const busy = D !== W;
  const set = (patch) => setW((w) => ({ ...w, ...patch }));
  const setRow = (key, i, patch) => setW((w) => ({ ...w, [key]: w[key].map((r, j) => (j === i ? { ...r, ...patch } : r)) }));
  const delRow = (key, i) => setW((w) => ({ ...w, [key]: w[key].filter((_, j) => j !== i) }));
  const addRow = (key, row) => setW((w) => ({ ...w, [key]: [...w[key], row] }));
  const toggle = (n) => setSteps((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n]));
  const defNames = W.defs.map((d) => d.name).filter(Boolean);
  const ctx = { eq: true, seqs: defNames.filter((n) => /^[abcdSTAB]$/.test(n)) };
  const errs = result.model?.errs || {};
  const segs = useMemo(() => { try { return eqSegments(D); } catch { return [['t', '문장을 만들 수 없습니다.']]; } }, [D]);

  const applyTemplate = (t) => {
    const tpl = TEMPLATES[t];
    setW((w) => ({ ...w, template: t, unknowns: tpl.unknowns.map((u) => ({ value: '', lo: '', hi: '', step: '', qmax: '', ...u })), defs: tpl.defs.map((d) => ({ ...d })),
      blanks: t === 'blank' && !w.blanks.length ? [{ label: '가', def: 'f' }, { label: '나', def: 'g' }] : w.blanks }));
    toast(`${tpl.name} 틀로 바꿨습니다. 조건과 질문은 그대로 둡니다.`);
  };
  const save = (alsoSheet) => {
    if (result.answer == null) { toast('정답이 없는 문항은 저장하지 않습니다'); return; }
    const entry = { id: uid(), at: new Date().toISOString().slice(0, 10), title: W.title || '내 문항', answer: fmt(result.answer), pts: D.qpts, fmt: D.qfmt, segs,
      choices: choices?.map((c) => ({ v: c.v, correct: !!c.correct })) || null, state: JSON.parse(JSON.stringify(W)) };
    setMine((m) => [entry, ...m]);
    if (alsoSheet) addToSheet({ kind: 'mine', id: entry.id }); else toast('내 문항에 저장했습니다');
  };

  const sum1 = `${TEMPLATES[W.template]?.name || ''}, 미지수 ${W.unknowns.map((u) => u.name).filter(Boolean).join(', ') || '없음'}`;
  const sum2 = W.defs.map((d) => `${d.name}(${d.arg})`).join(', ') || '없음';
  const sum3 = `조건 ${W.conds.length}개${W.conds.some((c) => c.hide) ? ` (계산용 ${W.conds.filter((c) => c.hide).length})` : ''}`;
  const sum4 = `${W.target || '대상 없음'}, ${ASK.find((a) => a[0] === W.ask)?.[1] || W.ask}`;
  const sum5 = `${W.qno}번, ${W.qpts}점, ${W.qfmt === 'mc' ? '5지선다' : '단답형'}`;

  return (
    <div className="ws">
      <WorkshopBar W={W} setW={setW} db={db} open={open} />
      <div className="work">
        <form className="editor" onSubmit={(e) => e.preventDefault()}>
          <Step n={1} title="틀과 미지수" summary={sum1} open={steps.includes(1)} onToggle={() => toggle(1)}>
            <div className="field-row"><span className="fl">틀</span>
              <Choice size="sm" label="문항 틀" value={W.template} onChange={applyTemplate} options={Object.entries(TEMPLATES).map(([k, t]) => [k, t.name])} />
            </div>
            <p className="hint">미지수는 문제가 알려 주지 않는 값입니다. 정해진 값이면 ‘고정값’, 정수로 찾을 값이면 범위를, 방정식으로 풀 값이면 ‘실수’를 고르세요.</p>
            {W.unknowns.map((u, i) => (
              <div key={i} className="pcard">
                <div className="pc-row">
                  <input type="text" value={u.name} aria-label="미지수 이름" onChange={(e) => setRow('unknowns', i, { name: e.target.value.trim() })} style={{ width: 56, fontFamily: 'ui-monospace,monospace' }} />
                  <input type="text" value={u.label} placeholder="설명 (예: 공차)" aria-label="미지수 설명" onChange={(e) => setRow('unknowns', i, { label: e.target.value })} style={{ flex: 1 }} />
                  <button type="button" className="xbtn" aria-label="미지수 삭제" onClick={() => delRow('unknowns', i)}>×</button>
                </div>
                <Choice size="sm" label="미지수 종류" value={u.dom} onChange={(v) => setRow('unknowns', i, { dom: v })} options={DOMS} />
                <div className="pc-row">
                  {u.dom === 'fix' ? (
                    <><span className="pc-lbl">값</span><Stepper label="고정값" value={u.value} onChange={(v) => setRow('unknowns', i, { value: String(v) })} width={64} /></>
                  ) : (
                    <>
                      <span className="pc-lbl">{u.dom === 'R' ? '찾기 시작 범위' : '범위'}</span>
                      <input type="text" value={u.lo} placeholder={u.dom === 'N' ? '1' : u.dom === 'R' ? '-12' : u.dom === 'Q' ? '-10' : '-100'} aria-label="범위 시작" onChange={(e) => setRow('unknowns', i, { lo: e.target.value })} style={{ width: 64 }} />
                      <span>~</span>
                      <input type="text" value={u.hi} placeholder={u.dom === 'R' ? '12' : u.dom === 'Q' ? '10' : '100'} aria-label="범위 끝" onChange={(e) => setRow('unknowns', i, { hi: e.target.value })} style={{ width: 64 }} />
                      {u.dom === 'Q' && <><span className="pc-lbl">분모 ≤</span><input type="text" value={u.qmax} placeholder="6" aria-label="분모 최대" onChange={(e) => setRow('unknowns', i, { qmax: e.target.value })} style={{ width: 44 }} /></>}
                    </>
                  )}
                </div>
              </div>
            ))}
            <button type="button" className="btn add" onClick={() => addRow('unknowns', { name: 'k', label: '', dom: 'R', value: '', lo: '', hi: '', step: '', qmax: '' })}>+ 미지수 추가</button>
            {errs.names && <div className="flag bad">{errs.names}</div>}
          </Step>

          <Step n={2} title="수열과 함수 정의" summary={sum2} open={steps.includes(2)} onToggle={() => toggle(2)}>
            <p className="hint">미지수로 수열을 정의합니다. <code>a(n)=a1+(n-1)*d</code>처럼 일반항을 쓰거나 <code>if(n==1, 3, 2*a(n-1))</code>처럼 앞 항으로 정의할 수 있습니다.</p>
            {W.defs.map((d, i) => (
              <div key={i} className={`pcard ${errs[`def${i}`] ? 'has-err' : ''}`}>
                <div className="pc-row">
                  <input type="text" value={d.name} aria-label="이름" onChange={(e) => setRow('defs', i, { name: e.target.value.trim() })} style={{ width: 44, fontFamily: 'ui-monospace,monospace' }} />
                  <span>(</span><input type="text" value={d.arg} aria-label="변수" onChange={(e) => setRow('defs', i, { arg: e.target.value })} style={{ width: 44, fontFamily: 'ui-monospace,monospace' }} /><span>) =</span>
                  <button type="button" className="xbtn" aria-label="정의 삭제" onClick={() => delRow('defs', i)} style={{ marginLeft: 'auto' }}>×</button>
                </div>
                <ExprInput value={d.expr} onChange={(v) => setRow('defs', i, { expr: v })} label={`${d.name} 정의`} ctx={{ ...ctx, varTex: { [d.arg]: d.arg } }} funcs={defNames} extra={SEQ_INSERTS.slice(0, 1).concat(SEQ_INSERTS.slice(4, 5))} />
                {errs[`def${i}`] && <div className="pc-err">{errs[`def${i}`]}</div>}
              </div>
            ))}
            <button type="button" className="btn add" onClick={() => addRow('defs', { name: 'b', arg: 'n', expr: 'a(n)+a(n+1)' })}>+ 정의 추가</button>
          </Step>

          <Step n={3} title="조건" summary={sum3} open={steps.includes(3)} onToggle={() => toggle(3)}>
            <p className="hint">등식(<code>==</code>)은 실수 미지수를 푸는 데 쓰이고, 부등식과 존재·모두 조건은 걸러 내는 데 쓰입니다.</p>
            {W.conds.map((c, i) => (
              <div key={i} className={`pcard ${errs[`cond${i}`] ? 'has-err' : ''}`}>
                <div className="pc-row">
                  <span className="pc-lbl">{c.hide ? '계산용' : `(${LABEL[W.conds.slice(0, i).filter((x) => !x.hide).length] || i + 1})`}</span>
                  <label className="check small" style={{ marginLeft: 'auto' }}><input type="checkbox" checked={!!c.hide} onChange={(e) => setRow('conds', i, { hide: e.target.checked })} /> 문제에 안 씀</label>
                  <button type="button" className="xbtn" aria-label="조건 삭제" onClick={() => delRow('conds', i)}>×</button>
                </div>
                <ExprInput value={c.expr} onChange={(v) => setRow('conds', i, { expr: v })} label="조건식" ctx={ctx} funcs={defNames} extra={SEQ_INSERTS} />
                <input type="text" value={c.tex} placeholder="문제에 쓸 표기 (TeX, 비우면 조건식에서 자동)" aria-label="문제 표기" onChange={(e) => setRow('conds', i, { tex: e.target.value })} />
                {errs[`cond${i}`] && <div className="pc-err">{errs[`cond${i}`]}</div>}
              </div>
            ))}
            <button type="button" className="btn add" onClick={() => addRow('conds', { expr: '', tex: '', text: '' })}>+ 조건 추가</button>
            <NumberTweaks W={W} setW={setW} />
          </Step>

          <Step n={4} title="질문" summary={sum4} open={steps.includes(4)} onToggle={() => toggle(4)}>
            <div className="field-row"><span className="fl">대상</span>
              <ExprInput value={W.target} onChange={(v) => set({ target: v })} label="묻는 대상" ctx={ctx} funcs={defNames} placeholder="예: a(10), S(15), d" extra={SEQ_INSERTS.slice(0, 1)} />
            </div>
            <div className="field-row"><span className="fl">대상 표기</span>
              <input type="text" value={W.targetTex} placeholder="비우면 자동 (예: \sum_{k=1}^{10}b_k)" aria-label="대상 표기" onChange={(e) => set({ targetTex: e.target.value })} />
            </div>
            <div className="field-row"><span className="fl">묻는 것</span>
              <Choice size="sm" label="묻는 것" value={W.ask} onChange={(v) => set({ ask: v })} options={ASK} />
            </div>
            <div className="field-row"><span className="fl">같은 값</span>
              <Choice size="sm" label="같은 값 처리" value={W.distinct} onChange={(v) => set({ distinct: v })} options={[['value', '한 번만 셈'], ['sequence', '경우마다 셈']]} />
            </div>
          </Step>

          <Step n={5} title="문제 문장" summary={sum5} open={steps.includes(5)} onToggle={() => toggle(5)}>
            <p className="hint">비워 두면 자동으로 씁니다. <code>$...$</code>는 수식, <code>[가]</code>는 빈칸 상자입니다.</p>
            <label className="f">첫 문장<textarea rows={2} value={W.intro} onChange={(e) => set({ intro: e.target.value })} placeholder="자동: 첫째항이 2인 등차수열 {a_n}에 대하여" /></label>
            {W.template === 'blank' && (
              <>
                <label className="f">풀이 과정 (빈칸이 들어간 상자)<textarea rows={5} value={W.derivation} onChange={(e) => set({ derivation: e.target.value })} placeholder="$b_{n+1}=b_n+$[가]이고, ..." /></label>
                <div className="field-row"><span className="fl">빈칸</span>
                  <div className="inline">
                    {W.blanks.map((b, i) => (
                      <span key={i} className="inline">({b.label}) = <input type="text" value={b.def} aria-label={`빈칸 ${b.label}`} onChange={(e) => setW((w) => ({ ...w, blanks: w.blanks.map((x, j) => (j === i ? { ...x, def: e.target.value } : x)) }))} style={{ width: 70 }} /></span>
                    ))}
                    <button type="button" className="btn ghost" onClick={() => setW((w) => ({ ...w, blanks: [...w.blanks, { label: LABEL[w.blanks.length] || '?', def: 'h' }] }))}>+ 빈칸</button>
                  </div>
                </div>
              </>
            )}
            <label className="f">질문 문장<textarea rows={2} value={W.outro} onChange={(e) => set({ outro: e.target.value })} placeholder="자동: …일 때, S_{10}의 값은?" /></label>
            <label className="check"><input type="checkbox" checked={!!W.box} onChange={(e) => set({ box: e.target.checked })} /> 조건을 (가)(나) 상자로 쓰기</label>
            <div className="field-row"><span className="fl">번호</span><Stepper label="문항 번호" value={W.qno} min={1} max={30} onChange={(v) => set({ qno: +v || 1 })} width={40} /></div>
            <div className="field-row"><span className="fl">배점</span><Choice value={String(W.qpts)} onChange={(v) => set({ qpts: v })} label="배점" options={[['2', '2점'], ['3', '3점'], ['4', '4점']]} /></div>
            <div className="field-row"><span className="fl">형식</span><Choice value={W.qfmt} onChange={(v) => set({ qfmt: v })} label="형식" options={[['mc', '5지선다'], ['sa', '단답형']]} /></div>
          </Step>
        </form>

        <div className="ws-main">
          <EqBanner r={result} busy={busy} choices={choices} qfmt={D.qfmt} />
          <Flags flags={result.flags} />
          <div className="subtabs big" role="tablist" aria-label="결과 보기">
            {[['sols', '해 목록'], ['table', '수열 표'], ['graph', '그래프'], ['paper', '문제지']].map(([k, l]) => (
              <button key={k} role="tab" aria-selected={pane === k} onClick={() => setPane(k)}>{l}</button>
            ))}
          </div>
          {pane === 'sols' && <SolsPane D={D} r={result} />}
          {pane === 'table' && <TablePane D={D} r={result} />}
          {pane === 'graph' && <GraphPane D={D} r={result} />}
          {pane === 'paper' && <PaperView segs={segs} D={D} result={result} choices={choices} onSave={save} />}
        </div>
      </div>
    </div>
  );
}

function EqBanner({ r, busy, choices, qfmt }) {
  const CIRC = '①②③④⑤';
  const has = r.answer != null && Number.isFinite(r.answer);
  const badSa = has && qfmt === 'sa' && !(Number.isInteger(r.answer) && r.answer >= 1 && r.answer <= 999);
  return (
    <div className={`banner ${has ? '' : 'empty'} ${busy ? 'busy' : ''}`} aria-live="polite">
      <div className="ans"><small>정답</small>
        <b>{has ? <>{choices ? <span className="circ">{CIRC[choices.findIndex((c) => c.correct)]}</span> : null}<Tex src={numTexSafe(r.answer)} /></> : '없음'}</b>
      </div>
      <div className="facts">
        {has ? (<>
          <span>조건을 만족하는 경우 <b>{r.metrics.count}</b>가지</span>
          <span>대상의 값 <b>{r.values?.length}</b>개{r.values && r.values.length <= 6 ? `: ${r.values.map(fmt).join(', ')}` : ''}</span>
          {r.misses?.length > 0 && <span className="muted">조건 하나만 어긋난 경우 {r.misses.length}가지 (오답 재료)</span>}
        </>) : <span>조건을 모두 만족하는 경우가 없습니다. 미지수 범위나 조건을 바꿔 보세요.</span>}
        {badSa && <span className="bad">단답형 답은 1–999 자연수여야 합니다</span>}
      </div>
    </div>
  );
}
const numTexSafe = (v) => { try { return numTex(v); } catch { return String(v); } };

function SolsPane({ D, r }) {
  const names = D.unknowns.map((u) => u.name).filter(Boolean);
  const label = (n) => D.unknowns.find((u) => u.name === n)?.label;
  const rows = r.solutions || [];
  return (
    <div>
      {rows.length === 0 ? <p className="muted">조건을 모두 만족하는 경우가 없습니다.</p> : (
        <div className="scroll tall"><table className="list">
          <thead><tr>{names.map((n) => <th key={n} className="num" title={label(n)}>{n}{label(n) ? <span className="muted small"> {label(n)}</span> : null}</th>)}<th className="num">대상</th></tr></thead>
          <tbody>{rows.slice(0, 300).map((s, i) => <tr key={i}>{names.map((n) => <td key={n} className="num">{fmt(s.vals[n])}</td>)}<td className="num"><b>{fmt(s.value)}</b></td></tr>)}</tbody>
        </table></div>
      )}
      {r.misses?.length > 0 && (
        <>
          <h3 style={{ marginTop: 22 }}>조건 하나만 어긋난 경우</h3>
          <p className="small muted" style={{ marginTop: 0 }}>그 조건을 빠뜨리고 푼 학생이 고를 값입니다. 오답 선지로 쓰기 좋습니다.</p>
          <div className="scroll"><table className="list">
            <thead><tr>{names.map((n) => <th key={n} className="num">{n}</th>)}<th>어긋난 조건</th><th className="num">대상</th></tr></thead>
            <tbody>{r.misses.slice(0, 100).map((s, i) => <tr key={i}>{names.map((n) => <td key={n} className="num">{fmt(s.vals[n])}</td>)}<td>({LABEL[s.cond] || s.cond + 1})</td><td className="num">{fmt(s.value)}</td></tr>)}</tbody>
          </table></div>
        </>
      )}
    </div>
  );
}

function seqDefs(D) { return D.defs.filter((d) => d.name && d.arg && !d.arg.includes(',')); }
function evalTable(D, r, idx, N) {
  const B = r.model;
  const sol = r.solutions?.[idx];
  if (!B || B.errs || !sol) return null;
  const env = B.env(sol.vals);
  return seqDefs(D).map((d) => ({ name: d.name, vals: Array.from({ length: N }, (_, i) => { try { return env.__f[d.name](i + 1); } catch { return NaN; } }) }));
}

function TablePane({ D, r }) {
  const [idx, setIdx] = useState(0);
  const [N, setN] = useState(12);
  const cols = evalTable(D, r, Math.min(idx, Math.max(0, (r.solutions?.length || 1) - 1)), N);
  if (!cols) return <p className="muted">해가 있어야 수열 표를 그릴 수 있습니다.</p>;
  return (
    <div>
      <div className="graph-tools">
        {r.solutions.length > 1 && <label className="inline"><span>경우</span><Stepper label="경우 번호" value={idx + 1} min={1} max={r.solutions.length} onChange={(v) => setIdx(Math.max(0, Math.min(r.solutions.length - 1, (+v || 1) - 1)))} width={40} /><span>/ {r.solutions.length}</span></label>}
        <label className="inline slider"><span>항 수 {N}</span><input type="range" min="4" max="60" value={N} onChange={(e) => setN(+e.target.value)} aria-label="항 수" /></label>
      </div>
      <div className="scroll tall"><table className="list">
        <thead><tr><th className="num">n</th>{cols.map((c) => <th key={c.name} className="num">{c.name}(n)</th>)}</tr></thead>
        <tbody>{Array.from({ length: N }, (_, i) => <tr key={i}><td className="num">{i + 1}</td>{cols.map((c) => <td key={c.name} className="num">{fmt(c.vals[i])}</td>)}</tr>)}</tbody>
      </table></div>
    </div>
  );
}

function GraphPane({ D, r }) {
  const [ref, width] = useWidth(320);
  const defs = seqDefs(D);
  const [which, setWhich] = useState(defs[0]?.name || '');
  const [N, setN] = useState(12);
  const name = defs.some((d) => d.name === which) ? which : defs[0]?.name;
  const sols = (r.solutions || []).slice(0, 8);
  if (!name || !sols.length || !r.model || r.model.errs) return <p className="muted">해와 수열 정의가 있어야 그래프를 그릴 수 있습니다.</p>;
  const series = sols.map((s) => { const env = r.model.env(s.vals); return Array.from({ length: N }, (_, i) => { try { return env.__f[name](i + 1); } catch { return NaN; } }); });
  const all = series.flat().filter(Number.isFinite);
  let lo = Math.min(...all), hi = Math.max(...all);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
  const H = Math.round(Math.min(520, Math.max(360, width * 0.5))), m = { l: 60, r: 18, t: 18, b: 40 }, iw = width - m.l - m.r, ih = H - m.t - m.b;
  const x = (n) => m.l + ((n - 1) / Math.max(1, N - 1)) * iw, y = (v) => m.t + ih - ((v - lo) / (hi - lo)) * ih;
  const ticks = []; { const st = niceStep((hi - lo) / 5); for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) ticks.push(+v.toPrecision(10)); }
  const COLORS = ['var(--ink)', 'var(--t-rec)', 'var(--t-ap)', 'var(--t-sum)', 'var(--t-gp)', 'var(--t-sn)', 'var(--t-ind)', 'var(--ink-3)'];
  return (
    <div className="plot">
      <div className="graph-tools">
        {defs.length > 1 && <Choice size="sm" label="그릴 수열" value={name} onChange={setWhich} options={defs.map((d) => [d.name, `${d.name}(n)`])} />}
        <label className="inline slider"><span>항 수 {N}</span><input type="range" min="4" max="60" value={N} onChange={(e) => setN(+e.target.value)} aria-label="항 수" /></label>
      </div>
      {sols.length > 1 && <div className="shape-key">{sols.map((s, i) => <span key={i}><svg width="22" height="10" aria-hidden="true"><line x1="0" y1="5" x2="22" y2="5" stroke={COLORS[i]} strokeWidth="2.5" /></svg>경우 {i + 1}: {Object.entries(s.vals).map(([k, v]) => `${k}=${fmt(v)}`).join(', ')}</span>)}</div>}
      <div ref={ref} className="graph-box">
        {width > 0 && (
          <svg width={width} height={H} role="img" aria-label={`${name}(n) 그래프`}>
            {ticks.map((t) => <g key={t}><line x1={m.l} x2={width - m.r} y1={y(t)} y2={y(t)} stroke="var(--rule-2)" /><text x={m.l - 10} y={y(t) + 4} textAnchor="end">{fmt(t)}</text></g>)}
            {Array.from({ length: N }, (_, i) => i + 1).filter((n) => N <= 20 || n % Math.ceil(N / 15) === 1).map((n) => <text key={n} x={x(n)} y={H - 16} textAnchor="middle">{n}</text>)}
            {lo < 0 && hi > 0 && <line x1={m.l} x2={width - m.r} y1={y(0)} y2={y(0)} stroke="var(--ink-3)" />}
            {series.map((sv, k) => (
              <g key={k}>
                <polyline fill="none" stroke={COLORS[k]} strokeWidth="2" points={sv.map((v, i) => (Number.isFinite(v) ? `${x(i + 1)},${y(v)}` : '')).join(' ')} />
                {sv.map((v, i) => (Number.isFinite(v) ? <circle key={i} cx={x(i + 1)} cy={y(v)} r="4" fill={COLORS[k]}><title>{`${name}(${i + 1}) = ${fmt(v)}`}</title></circle> : null))}
              </g>
            ))}
          </svg>
        )}
      </div>
    </div>
  );
}
function niceStep(x) { const m = 10 ** Math.floor(Math.log10(x || 1)); const e = x / m; return (e >= 7.5 ? 10 : e >= 3.5 ? 5 : e >= 1.5 ? 2 : 1) * m; }

// quick variation: every number in the visible conditions and the target, each with − / +
function NumberTweaks({ W, setW }) {
  const spots = [];
  W.conds.forEach((c, i) => { if (!c.hide) for (const m of String(c.expr).matchAll(/\d+(\.\d+)?/g)) spots.push({ kind: 'c', i, at: m.index, text: m[0], ctx: c.expr }); });
  for (const m of String(W.target).matchAll(/\d+(\.\d+)?/g)) spots.push({ kind: 't', at: m.index, text: m[0], ctx: W.target });
  if (!spots.length) return null;
  const change = (s, v) => {
    const nv = String(v).replace(/^-/, '');
    if (!/^\d+(\.\d+)?$/.test(nv)) return;
    const edit = (src) => src.slice(0, s.at) + nv + src.slice(s.at + s.text.length);
    if (s.kind === 'c') setW((w) => ({ ...w, conds: w.conds.map((c, j) => (j === s.i ? { ...c, expr: edit(c.expr), tex: '' } : c)) }));
    else setW((w) => ({ ...w, target: edit(w.target), targetTex: '' }));
  };
  return (
    <details className="help">
      <summary>숫자 빠르게 바꿔 보기</summary>
      <p>조건과 대상에 쓰인 수를 하나씩 바꿉니다. 바꾸면 그 조건의 문제 표기는 자동으로 다시 만들어집니다.</p>
      <div className="tweaks">
        {spots.map((s, k) => (
          <div key={k} className="tweak">
            <code title={s.ctx}>{s.ctx.slice(Math.max(0, s.at - 8), s.at)}<b>{s.text}</b>{s.ctx.slice(s.at + s.text.length, s.at + s.text.length + 8)}</code>
            <Stepper label="수 바꾸기" value={s.text} min={0} onChange={(v) => change(s, v)} width={48} />
          </div>
        ))}
      </div>
    </details>
  );
}
