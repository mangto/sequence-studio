import React, { useEffect, useMemo, useState } from 'react';
import { solve, buildChoices, sweep, seedsOf, fmt, parseNum, NEEDS_K, ASKS, DOMAINS, MODES, defaultTarget, givenOf } from '../engine/seq.js';
import { normalizeState } from '../engine/state.js';
import { texToHwp, numTex } from '../engine/expr.js';
import { recTex, condTex, problemSegments, segmentsToLatex } from '../engine/text.js';
import { PRESETS } from '../data/presets.js';
import { examShort, T as TYPE_META } from '../data/meta.js';
import { TEMPLATES, normalizeEq } from '../engine/model.js';
import EqWorkshop from './EqWorkshop.jsx';
const T_NAME = Object.fromEntries(Object.entries(TYPE_META).map(([k, v]) => [k, v.glyph]));
import { Tex, Segments, Flags, useToast } from '../components/ui.jsx';
import { Choice, Stepper, ExprInput, Step } from '../components/controls.jsx';
import { copyText, uid, useStored } from '../lib/store.js';
import { useWidth } from '../lib/useWidth.js';

function useDebounced(v, ms) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

// condition kinds, worded for people rather than for the engine
const KIND_LABEL = {
  odd: '앞 항이 홀수', even: '앞 항이 짝수', ge: '앞 항 ≥ k', gt: '앞 항 > k', le: '앞 항 ≤ k', lt: '앞 항 < k',
  mod: '앞 항이 k의 배수', notmod: '앞 항이 k의 배수가 아님', nodd: 'n이 홀수', neven: 'n이 짝수',
  nle: 'n ≤ k', nge: 'n ≥ k', always: '조건 없음', custom: '직접 입력',
};
const KIND_ORDER = ['odd', 'even', 'ge', 'gt', 'le', 'lt', 'mod', 'notmod', 'nodd', 'neven', 'nle', 'nge', 'always', 'custom'];
const ASK_HINT = { sum: '모든 값의 합', product: '모든 값의 곱', sumsq: '제곱의 합', max: '최댓값', min: '최솟값', maxPlusMin: '최댓값+최솟값', count: '개수', am: 'a_m', Sm: '처음 m개 항의 합', value: '식의 값', countWhere: '조건 맞는 항 개수', firstWhere: '조건 맞는 첫 항 번호' };

// marker shapes for "which rule produced this term"
const DASH = ['', '7 4', '2 4', '10 4 2 4', '4 3'];
function Shape({ i, size = 12, x = 0, y = 0, color = 'currentColor' }) {
  const c = size / 2, r = size / 2 - 1.5;
  const k = Math.max(0, Math.min(i, 4));
  const g = [
    <circle cx={c} cy={c} r={r} fill={color} />,
    <circle cx={c} cy={c} r={r - 0.75} fill="var(--sheet)" stroke={color} strokeWidth="1.8" />,
    <rect x={c - r + 0.5} y={c - r + 0.5} width={2 * r - 1} height={2 * r - 1} fill={color} />,
    <rect x={c - r + 1} y={c - r + 1} width={2 * r - 2} height={2 * r - 2} fill="var(--sheet)" stroke={color} strokeWidth="1.8" />,
    <path d={`M${c} ${c - r} L${c + r} ${c} L${c} ${c + r} L${c - r} ${c} Z`} fill={color} />,
  ][k];
  return <g transform={`translate(${x - c},${y - c})`}>{g}</g>;
}
const ShapeIcon = ({ i, size = 16 }) => <svg width={size} height={size} aria-hidden="true" style={{ flex: 'none' }}><Shape i={i} size={size} x={size / 2} y={size / 2} /></svg>;

// ---------------- shared top bar: load a past item, a recurrence structure, or a blank 조건식 template
const EQ_STARTERS = {
  ap: { conds: ['a(2)==6', 'a(4)+a(6)==36'], target: 'a(10)' },
  gp: { conds: ['r>0', 'a(1)==3', 'a(5)==48'], target: 'a(3)' },
  sn: { conds: [], target: 'cnt(n,1,100,a(n)<0)', targetTex: 'a_n<0\\text{인 자연수 }n\\text{의 개수}' },
  sum: { conds: [{ expr: 'A+2B==45', tex: '\\sum_{k=1}^{10}(a_k+2b_k)=45' }, { expr: 'A-B==3', tex: '\\sum_{k=1}^{10}(a_k-b_k)=3' }], target: 'B', targetTex: '\\sum_{k=1}^{10}b_k' },
  free: { conds: [], target: 'a(10)' },
  blank: { target: 'f(5)+g(10)', blanks: [{ label: '가', def: 'f' }, { label: '나', def: 'g' }],
    intro: '수열 $\\{a_n\\}$은 $a_1=2$이고 $b_n=a_n-2^n$을 만족시킨다. 다음은 일반항을 구하는 과정이다.',
    derivation: '$b_{n+1}=b_n+$[가]$\\ (n\\ge1)$이고, $b_1=0$이므로 $b_n=$[나]이다.' },
};
export function itemToState(it) {
  const extra = { title: examShort(it), qno: it.no, qpts: String(it.pts), qfmt: it.format, sourceId: it.id };
  if (it.model && (!it.rec || it.rec.partial)) return normalizeEq(it.model, extra);
  return normalizeState(it.rec, extra);
}
export function WorkshopBar({ W, setW, db, open }) {
  const toast = useToast();
  const src = W.sourceId && db.find((i) => i.id === W.sourceId);
  const years = [...new Set(db.filter((i) => i.rec || i.model).map((i) => i.year))].sort((a, b) => b - a);
  const load = (v) => {
    if (!v) return;
    const [kind, key] = v.split(':');
    if (kind === 'p') { const p = PRESETS[+key]; setW(normalizeState(p.rec, { title: p.name })); }
    else if (kind === 'e') { const t = TEMPLATES[key]; setW(normalizeEq({ template: key, unknowns: t.unknowns, defs: t.defs, ...EQ_STARTERS[key] }, { title: `새 ${t.name} 문항` })); }
    else { const it = db.find((i) => i.id === key); if (it) setW(itemToState(it)); }
    toast('불러왔습니다');
  };
  return (
    <>
      <div className="ws-bar">
        <label className="ws-load">
          <span>불러오기</span>
          <select value="" onChange={(e) => load(e.target.value)} aria-label="기출, 기본 구조, 새 문항 틀 불러오기">
            <option value="">기출 172문항, 기본 구조, 새 문항 틀 고르기…</option>
            <optgroup label="새로 만들기 (조건식)">{Object.entries(TEMPLATES).map(([k, t]) => <option key={k} value={`e:${k}`}>새 {t.name} 문항</option>)}</optgroup>
            <optgroup label="새로 만들기 (점화식 탐색)">{PRESETS.map((p, i) => <option key={i} value={`p:${i}`}>{p.name}</option>)}</optgroup>
            {years.map((y) => (
              <optgroup key={y} label={`${y}학년도 기출`}>
                {db.filter((i) => i.year === y && (i.rec || i.model)).reverse().map((i) => <option key={i.id} value={`k:${i.id}`}>{examShort(i)}번 {T_NAME[i.type] || ''}: {i.tags.slice(0, 2).join(', ')}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <input className="ws-title" type="text" value={W.title || ''} onChange={(e) => setW((w) => ({ ...w, title: e.target.value }))} aria-label="작업 이름" placeholder="작업 이름" />
        <span className="badge">{W.engine === 'eq' ? `조건식: ${TEMPLATES[W.template]?.name || ''}` : '점화식 탐색'}</span>
        {src && <button type="button" className="btn ghost" onClick={() => open(src.id)}>{examShort(src)}번 원문</button>}
      </div>
      {W.note && <p className="note">{W.note}</p>}
    </>
  );
}

export default function Workshop(props) {
  return props.W.engine === 'eq' ? <EqWorkshop {...props} /> : <RecWorkshop {...props} />;
}

function RecWorkshop({ W, setW, db, open, setMine, addToSheet }) {
  const toast = useToast();
  const [pane, setPane] = useStored('seq2.workPane', 'graph');
  const [steps, setSteps] = useStored('seq2.workSteps', [1, 3]);
  const D = useDebounced(W, 220);
  const result = useMemo(() => solve(D), [D]);
  const choices = useMemo(() => buildChoices(result, D.qfmt), [result, D.qfmt]);
  const busy = D !== W;
  const set = (patch) => setW((w) => ({ ...w, ...patch }));
  const setCond = (patch) => setW((w) => ({ ...w, cond: { ...w.cond, ...patch } }));
  const setPiece = (i, patch) => setW((w) => ({ ...w, pieces: w.pieces.map((p, j) => (j === i ? { ...p, ...patch } : p)) }));
  const toggle = (n) => setSteps((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n]));
  const fixed = W.cond.kind === 'fixed';
  const ctx = { order: W.mode === 'index' ? 1 : W.order, param: W.paramSym || 'k' };
  const errs = result.model?.errs;

  const save = (alsoSheet) => {
    if (result.answer == null) { toast('정답이 없는 문항은 저장하지 않습니다'); return; }
    const segs = problemSegments(D, { single: result.values?.length === 1 });
    const entry = { id: uid(), at: new Date().toISOString().slice(0, 10), title: W.title || '내 문항', answer: fmt(result.answer), pts: D.qpts, fmt: D.qfmt, segs, choices: choices?.map((c) => ({ v: c.v, correct: !!c.correct })) || null, state: JSON.parse(JSON.stringify(W)) };
    setMine((m) => [entry, ...m]);
    if (alsoSheet) addToSheet({ kind: 'mine', id: entry.id }); else toast('내 문항에 저장했습니다');
  };

  // one-line summaries shown on folded steps
  const g = givenOf(W);
  const sum1 = `${MODES[W.mode]}, ${W.mode === 'index' ? '' : `${W.order}계, `}${DOMAINS[W.domain]}, 식 ${W.pieces.length}개`;
  const sum2 = fixed ? '첫째항 고정' : `${W.param ? (W.withA1 ? 'k와 a₁' : 'k') : W.order === 2 ? 'a₁, a₂' : 'a₁'}을 ${W.lo}부터 ${W.hi}까지 탐색${g ? `, a${g.k} = ${fmt(g.v)}` : ''}`;
  const condText = { ak: `a${W.cond.k} = ${W.cond.c}`, ak2: `a${W.cond.k} + a${+W.cond.k + 1} = ${W.cond.c}`, Sk: `처음 ${W.cond.k}항의 합 = ${W.cond.c}`, custom: W.cond.cexpr || '직접 입력', fixed: `${W.param ? 'k' : 'a₁'} = ${W.cond.c}` }[W.cond.kind];
  const sum3 = `${condText}, ${ASK_HINT[W.ask] || W.ask}`;
  const sum4 = `${W.qno}번, ${W.qpts}점, ${W.qfmt === 'mc' ? '5지선다' : '단답형'}`;

  return (
    <div className="ws">
      <WorkshopBar W={W} setW={setW} db={db} open={open} />
      <div className="work">
        <form className="editor" onSubmit={(e) => e.preventDefault()}>
          <Step n={1} title="점화식" summary={sum1} open={steps.includes(1)} onToggle={() => toggle(1)}>
            <div className="field-row"><span className="fl">방식</span>
              <Choice value={W.mode} onChange={(v) => set({ mode: v })} label="방식" options={[['cond', '조건 분기', '조건에 따라 식이 갈림'], ['choice', '갈래 선택', '매 단계 두 식 중 하나'], ['index', '첨자 규칙', 'a_{2n}, a_{2n+1}처럼 번호로 정의']]} />
            </div>
            {W.mode !== 'index' && (
              <div className="field-row"><span className="fl">차수</span>
                <Choice value={W.order} onChange={(v) => set({ order: v })} label="차수" options={[[1, '1계 (앞 항 하나)'], [2, '2계 (앞 항 둘)']]} />
              </div>
            )}
            <div className="field-row"><span className="fl">항의 범위</span>
              <Choice value={W.domain} onChange={(v) => set({ domain: v })} label="항의 범위" options={Object.entries(DOMAINS)} />
            </div>
            <div className="recprev" aria-label="점화식 미리 보기"><Tex src={recTex(W)} display /></div>
            {W.pieces.map((pc, i) => (
              <PieceCard key={i} i={i} pc={pc} W={W} ctx={ctx} err={errs?.[i]} onChange={(p) => setPiece(i, p)}
                onDelete={W.pieces.length > 1 ? () => set({ pieces: W.pieces.filter((_, j) => j !== i) }) : null} />
            ))}
            {errs?.init && <div className="flag bad">처음 항 식: {errs.init}</div>}
            <button type="button" className="btn add" onClick={() => set({ pieces: [...W.pieces, { kind: W.mode === 'choice' ? 'always' : W.mode === 'index' ? 'custom' : 'ge', k: '0', expr: 'a', tex: '', cexpr: '', ctex: '' }] })}>
              + {W.mode === 'choice' ? '갈래 추가' : '식 추가'}
            </button>
            <details className="help">
              <summary>식 쓰는 법</summary>
              <p>
                <code>a</code>는 바로 앞 항(1계에서 a<sub>n</sub>, 2계에서 a<sub>n+1</sub>), <code>b</code>는 2계의 a<sub>n</sub>, <code>n</code>은 항 번호, <code>p</code>는 매개변수 k, <code>t(i)</code>는 i번째 항입니다.
                곱하기는 <code>2a</code>, 거듭제곱은 <code>2^a</code>로 씁니다. 입력칸을 누르면 아래에 기호 버튼이 나옵니다.
              </p>
            </details>
          </Step>

          <Step n={2} title="출발값과 탐색 범위" summary={sum2} open={steps.includes(2)} onToggle={() => toggle(2)}>
            {W.mode !== 'index' && (
              <div className="field-row"><span className="fl">무엇을 찾나</span>
                <Choice value={W.param ? (W.withA1 ? 'pa1' : 'p') : 'a1'} label="탐색 대상"
                  onChange={(v) => set(v === 'p' ? { param: 'p', withA1: false, a1: W.a1 || 'p' } : v === 'pa1' ? { param: 'p', withA1: true } : { param: null, withA1: false })}
                  options={[['a1', W.order === 2 ? '첫째항·둘째항' : '첫째항 a₁'], ['p', '매개변수 k'], ['pa1', 'k와 a₁ 함께']]} />
              </div>
            )}
            <p className="hint">
              {W.param ? (W.withA1 ? '문제에 k가 있고 첫째항도 정해지지 않은 경우입니다. 보통 “주어진 항”과 함께 씁니다.' : '문제에 k가 있고 첫째항은 k로 정해지는 경우입니다.') : '조건을 만족하는 첫째항을 모두 찾습니다.'}
            </p>
            {W.param && !W.withA1 && W.mode !== 'index' && (
              <div className="field-row"><span className="fl">a₁ =</span>
                <ExprInput value={W.a1 || 'p'} onChange={(v) => set({ a1: v })} label="첫째항 식" ctx={ctx} placeholder="p" />
              </div>
            )}
            <div className="field-row"><span className="fl">주어진 항</span>
              <div className="inline">
                <span>a</span><Stepper label="주어진 항 번호" value={W.given?.k ?? ''} min={1} max={200} width={40} onChange={(v) => set({ given: { ...(W.given || {}), k: v === '' ? '' : +v } })} />
                <span>=</span><input type="text" value={W.given?.c ?? ''} placeholder="없음" aria-label="주어진 항의 값" onChange={(e) => set({ given: { ...(W.given || {}), c: e.target.value } })} style={{ width: 70 }} />
                {g && <button type="button" className="xbtn" aria-label="주어진 항 지우기" onClick={() => set({ given: null })}>×</button>}
              </div>
            </div>
            {!fixed && (
              <>
                <div className="field-row"><span className="fl">{W.param ? 'k 범위' : W.order === 2 && !W.init ? 'a₁ 범위' : 'a₁ 범위'}</span>
                  <Range lo={W.lo} hi={W.hi} step={W.step} ph={W.domain === 'real' ? '1/64' : '1'} onChange={(p) => set(p)} />
                </div>
                {((W.param && W.withA1) || (W.order === 2 && !W.param && !W.init)) && W.mode !== 'index' && (
                  <div className="field-row"><span className="fl">{W.param ? 'a₁ 범위' : 'a₂ 범위'}</span>
                    <Range lo={W.lo2 || (W.param ? '-50' : W.lo)} hi={W.hi2 || (W.param ? '50' : W.hi)} step={W.step2} ph={W.step || '1'}
                      onChange={(p) => set({ ...(p.lo !== undefined && { lo2: p.lo }), ...(p.hi !== undefined && { hi2: p.hi }), ...(p.step !== undefined && { step2: p.step }) })} />
                  </div>
                )}
                <label className="check"><input type="checkbox" checked={!!W.inText} onChange={(e) => set({ inText: e.target.checked })} /> 탐색 범위를 문제 속 첫째항 조건으로 쓰기</label>
              </>
            )}
            <details className="help">
              <summary>처음 항 직접 지정</summary>
              <div className="field-row" style={{ marginTop: 8 }}>
                <input type="text" placeholder={W.order === 2 ? 'x, y' : 'x'} value={(W.init || []).join(', ')} aria-label="처음 항 직접 지정"
                  onChange={(e) => set({ init: e.target.value.trim() ? e.target.value.split(',').map((s) => s.trim()) : null })} style={{ width: '100%' }} />
              </div>
              <p>x는 탐색하는 첫째항, y는 둘째항입니다. 예: <code>x, -x</code>는 a₂ = −a₁, <code>9, 3</code>은 a₁ = 9, a₂ = 3.</p>
            </details>
          </Step>

          <Step n={3} title="조건과 질문" summary={sum3} open={steps.includes(3)} onToggle={() => toggle(3)}>
            <div className="field-row"><span className="fl">조건</span>
              <Choice value={W.cond.kind} label="조건 꼴" size="sm"
                onChange={(k) => setW((w) => ({ ...w, cond: { ...w.cond, kind: k }, ask: k === 'fixed' ? (ASKS.fixed.some((a) => a[0] === w.ask) ? w.ask : 'am') : (ASKS.search.some((a) => a[0] === w.ask) ? w.ask : 'sum') }))}
                options={[['ak', 'aₖ = c'], ['ak2', 'aₖ + aₖ₊₁ = c'], ['Sk', '처음 k항의 합 = c'], ['custom', '직접 쓰기'], ['fixed', W.param ? 'k 고정' : '첫째항 고정']]} />
            </div>
            {['ak', 'ak2', 'Sk'].includes(W.cond.kind) && (
              <div className="field-row"><span className="fl" />
                <div className="inline">
                  <span>k =</span><Stepper label="항 번호 k" value={W.cond.k} min={1} max={200} onChange={(v) => setCond({ k: +v || 1 })} width={44} />
                  <span>c =</span><Stepper label="값 c" value={W.cond.c} onChange={(v) => setCond({ c: String(v) })} width={60} />
                </div>
              </div>
            )}
            {fixed && (
              <div className="field-row"><span className="fl">{W.param ? 'k =' : 'a₁ ='}</span>
                <div className="inline">
                  <Stepper label="고정값" value={W.cond.c} onChange={(v) => setCond({ c: String(v) })} width={60} />
                  {W.order === 2 && !W.init && !W.param && <><span>a₂ =</span><Stepper label="a2 고정값" value={W.cond.c2 || ''} onChange={(v) => setCond({ c2: String(v) })} width={60} /></>}
                </div>
              </div>
            )}
            {W.cond.kind === 'custom' && (
              <>
                <div className="field-row"><span className="fl">판정식</span>
                  <ExprInput value={W.cond.cexpr} onChange={(v) => setCond({ cexpr: v })} label="판정식" ctx={ctx} funcs={['a', 'S']} placeholder="a(1)==a(7)"
                    extra={[['a()', 'a(k)', 'k번째 항'], ['S()', 'S(k)', '처음 k항의 합'], ['==', '=', '같다'], ['&&', '그리고', '두 조건 모두']]} />
                </div>
                <div className="field-row"><span className="fl">문제 표기</span>
                  <input type="text" value={W.cond.ctex} placeholder="비우면 판정식에서 자동" aria-label="문제에 쓸 표기(TeX)" onChange={(e) => setCond({ ctex: e.target.value })} style={{ flex: 1 }} />
                </div>
                <div className="field-row"><span className="fl">계산할 항 수</span>
                  <Stepper label="계산할 항 수" value={W.cond.cK} min={1} max={200} onChange={(v) => setCond({ cK: +v || 1 })} width={44} />
                </div>
              </>
            )}
            <div className="field-row"><span className="fl">묻는 것</span>
              <Choice value={W.ask} onChange={(v) => set({ ask: v })} label="묻는 것" size="sm" options={(fixed ? ASKS.fixed : ASKS.search).map(([v]) => [v, ASK_HINT[v]])} />
            </div>
            {fixed && ['am', 'Sm', 'countWhere', 'firstWhere'].includes(W.ask) && (
              <div className="field-row"><span className="fl">m =</span><Stepper label="m" value={W.m} min={1} max={5000} onChange={(v) => set({ m: +v || 1 })} width={56} /></div>
            )}
            {(!fixed || ['value', 'countWhere', 'firstWhere'].includes(W.ask)) && (
              <div className="field-row"><span className="fl">{fixed && W.ask !== 'value' ? '항 조건' : '대상'}</span>
                <ExprInput value={W.target || ''} onChange={(v) => set({ target: v })} label="대상 식" ctx={ctx} funcs={['a', 'S']}
                  placeholder={fixed ? (W.ask === 'value' ? `a(${W.m})` : 'abs(x)==3') : `${defaultTarget(W)} (비우면 기본)`}
                  extra={[['a()', 'a(k)', 'k번째 항'], ['S()', 'S(k)', '처음 k항의 합']]} />
              </div>
            )}
            {!fixed && (
              <div className="field-row"><span className="fl">같은 값</span>
                <Choice value={W.distinct} onChange={(v) => set({ distinct: v })} label="같은 값 처리" size="sm" options={[['value', '한 번만 셈'], ['sequence', '수열마다 셈']]} />
              </div>
            )}
          </Step>

          <Step n={4} title="문항 형식" summary={sum4} open={steps.includes(4)} onToggle={() => toggle(4)}>
            <div className="field-row"><span className="fl">번호</span><Stepper label="문항 번호" value={W.qno} min={1} max={30} onChange={(v) => set({ qno: +v || 1 })} width={40} /></div>
            <div className="field-row"><span className="fl">배점</span><Choice value={W.qpts} onChange={(v) => set({ qpts: v })} label="배점" options={[['2', '2점'], ['3', '3점'], ['4', '4점']]} /></div>
            <div className="field-row"><span className="fl">형식</span><Choice value={W.qfmt} onChange={(v) => set({ qfmt: v })} label="형식" options={[['mc', '5지선다'], ['sa', '단답형']]} /></div>
            {W.param && <div className="field-row"><span className="fl">k 기호</span><input type="text" value={W.paramSym} onChange={(e) => set({ paramSym: e.target.value })} style={{ width: 60 }} aria-label="매개변수 기호" /></div>}
          </Step>
        </form>

        <div className="ws-main">
          <ResultBanner W={D} r={result} busy={busy} choices={choices} />
          <Flags flags={result.flags} />
          <div className="subtabs big" role="tablist" aria-label="결과 보기">
            {[['graph', '그래프'], ['tree', '가지 나무'], ['sols', '해 목록'], ['paper', '문제지'], ['sweep', '변형 탐색']].map(([k, l]) => (
              <button key={k} role="tab" aria-selected={pane === k} onClick={() => setPane(k)}>{l}</button>
            ))}
          </div>
          {pane === 'graph' && <GraphPane W={W} set={set} D={D} result={result} />}
          {pane === 'tree' && <TreePane D={D} result={result} />}
          {pane === 'sols' && <SolutionsPane D={D} result={result} />}
          {pane === 'paper' && <PaperPane D={D} result={result} choices={choices} onSave={save} />}
          {pane === 'sweep' && <SweepPane D={D} setW={setW} goPaper={() => setPane('paper')} />}
        </div>
      </div>
    </div>
  );
}

function Range({ lo, hi, step, ph, onChange }) {
  return (
    <div className="inline">
      <input type="text" value={lo} aria-label="시작" onChange={(e) => onChange({ lo: e.target.value })} style={{ width: 68 }} />
      <span>부터</span>
      <input type="text" value={hi} aria-label="끝" onChange={(e) => onChange({ hi: e.target.value })} style={{ width: 76 }} />
      <span>까지, 간격</span>
      <input type="text" value={step || ''} placeholder={ph} aria-label="간격" onChange={(e) => onChange({ step: e.target.value })} style={{ width: 56 }} />
    </div>
  );
}

function ResultBanner({ W, r, busy, choices }) {
  const m = r.metrics || {};
  const CIRC = '①②③④⑤';
  const has = r.answer != null && Number.isFinite(r.answer);
  const badSa = has && W.qfmt === 'sa' && !(Number.isInteger(r.answer) && r.answer >= 1 && r.answer <= 999);
  return (
    <div className={`banner ${has ? '' : 'empty'} ${busy ? 'busy' : ''}`} aria-live="polite">
      <div className="ans">
        <small>정답</small>
        <b>{has ? <>{choices ? <span className="circ">{CIRC[choices.findIndex((c) => c.correct)]}</span> : null}{fmt(r.answer)}</> : '없음'}</b>
      </div>
      <div className="facts">
        {has ? (r.fixed ? (
          <span>{m.pattern}</span>
        ) : (
          <>
            <span><b>{m.count}</b>가지 경우</span>
            <span>서로 다른 값 <b>{m.distinct}</b>개{r.values && r.values.length <= 8 ? `: ${r.values.map(fmt).join(', ')}` : ''}</span>
            <span>경우 갈래 <b>{m.patterns}</b></span>
            <span className="muted">{m.seeds?.toLocaleString()}개 출발값 탐색</span>
          </>
        )) : <span>조건을 만족하는 경우가 없습니다. 3단계 조건이나 2단계 범위를 바꿔 보세요.</span>}
        {badSa && <span className="bad">단답형 답은 1–999 자연수여야 합니다</span>}
      </div>
    </div>
  );
}

function PieceCard({ i, pc, W, ctx, err, onChange, onDelete }) {
  const kinds = W.mode === 'index' ? ['custom', 'nodd', 'neven', 'nle', 'nge', 'always'] : W.mode === 'choice' ? ['always', ...KIND_ORDER.filter((k) => k !== 'always')] : KIND_ORDER;
  const lead = W.mode === 'index' ? 'aₙ =' : W.order === 2 ? '다음 항 aₙ₊₂ =' : '다음 항 aₙ₊₁ =';
  return (
    <div className={`pcard ${err ? 'has-err' : ''}`}>
      <div className="pc-row">
        <ShapeIcon i={i} />
        <span className="pc-lbl">{W.mode === 'choice' ? `갈래 ${i + 1}` : '만약'}</span>
        <select aria-label={`${i + 1}번째 조건`} value={pc.kind} onChange={(e) => onChange({ kind: e.target.value, k: NEEDS_K.has(e.target.value) && pc.k === '' ? '0' : pc.k })}>
          {kinds.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
        {NEEDS_K.has(pc.kind) && <><span className="pc-lbl">k =</span><input type="text" aria-label="k 값" value={pc.k} onChange={(e) => onChange({ k: e.target.value })} style={{ width: 52 }} /></>}
        {onDelete && <button type="button" className="xbtn" aria-label={`${i + 1}번째 식 삭제`} onClick={onDelete}>×</button>}
      </div>
      {pc.kind === 'custom' && (
        <div className="pc-row">
          <span className="pc-lbl">조건식</span>
          <ExprInput value={pc.cexpr} onChange={(v) => onChange({ cexpr: v })} label="조건식" ctx={ctx} placeholder={W.mode === 'index' ? 'n%2==0' : 'a%4==1'} extra={[['==', '=', '같다'], ['%', 'mod', '나머지']]} />
        </div>
      )}
      <div className="pc-row">
        <span className="pc-lbl">{lead}</span>
        <ExprInput value={pc.expr} onChange={(v) => onChange({ expr: v })} label={`${i + 1}번째 식`} ctx={ctx} funcs={['t']} placeholder="예: 2a+1"
          extra={W.mode === 'index' || W.order === 2 ? [['b', 'b', '2계의 aₙ'], ['t()', 't(i)', 'i번째 항']] : [['t()', 't(i)', 'i번째 항']]} />
      </div>
      {err && <div className="pc-err">{err}</div>}
      <details className="help small">
        <summary>문제에 쓸 표기 직접 정하기</summary>
        <div className="pc-row" style={{ marginTop: 6 }}>
          <input type="text" aria-label="식 표기(TeX)" value={pc.tex} placeholder="식 표기 (비우면 자동)" onChange={(e) => onChange({ tex: e.target.value })} style={{ flex: 1 }} />
          {pc.kind === 'custom' && <input type="text" aria-label="조건 표기(TeX)" value={pc.ctex} placeholder="조건 표기 (비우면 자동)" onChange={(e) => onChange({ ctex: e.target.value })} style={{ flex: 1 }} />}
        </div>
      </details>
    </div>
  );
}

// ---------------- graph
function niceTicks(min, max, count = 6) {
  if (min === max) { min -= 1; max += 1; }
  const span = max - min, step0 = span / count, mag = 10 ** Math.floor(Math.log10(step0)), err = step0 / mag;
  const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
  const out = []; for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) out.push(+v.toPrecision(12));
  return out;
}

function GraphPane({ W, set, D, result }) {
  const model = result.model;
  const [ref, width] = useWidth(320);
  const [over, setOver] = useState(true);
  const [hover, setHover] = useState(null);
  const [hot, setHot] = useState(null);
  if (!model || model.errs) return <p className="muted">점화식 오류를 고치면 그래프가 나옵니다.</p>;
  const N = Math.max(2, Math.min(120, +W.N || 16));
  let seed;
  if (D.cond.kind === 'fixed') seed = seedsOf(D)[0];
  else if (D.param && D.withA1) seed = result.solutions?.[0]?.seed || { p: parseNum(W.a1Graph), x: 0 };
  else { const v = parseNum(W.a1Graph); seed = D.param ? { p: v } : { x: v, y: parseNum(W.a2Graph ?? W.lo2 ?? W.lo) }; }
  const path = model.paths(seed, N)[0];
  const overlay = over && result.solutions ? result.solutions.slice(0, 60) : [];
  const H = Math.round(Math.min(560, Math.max(380, width * 0.52)));
  const m = { l: 64, r: 20, t: 20, b: 44 }, iw = width - m.l - m.r, ih = H - m.t - m.b;
  const all = [...(path?.terms.slice(0, N) || []), ...overlay.flatMap((s) => s.terms.slice(0, N))].filter(Number.isFinite);
  const useLog = W.log && all.length && all.every((v) => v > 0);
  const tf = (v) => (useLog ? Math.log10(v) : v);
  let lo = all.length ? Math.min(...all.map(tf)) : 0, hi = all.length ? Math.max(...all.map(tf)) : 1;
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.07; lo -= pad; hi += pad;
  const x = (n) => m.l + ((n - 1) / Math.max(1, N - 1)) * iw;
  const y = (v) => m.t + ih - ((tf(v) - lo) / (hi - lo)) * ih;
  const ticks = niceTicks(lo, hi, Math.max(4, Math.round(ih / 60)));
  const maxXT = Math.max(4, Math.floor(iw / 44));
  const xt = N <= maxXT ? Array.from({ length: N }, (_, i) => i + 1) : niceTicks(1, N, maxXT).filter((v) => v >= 1 && Number.isInteger(v));
  const per = D.cond.kind === 'fixed' ? result.period : null;
  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const n = Math.round(((e.clientX - r.left - m.l) / iw) * (N - 1)) + 1;
    setHover(n >= 1 && n <= N ? n : null);
  };
  const hv = hover && path ? path.terms[hover - 1] : undefined;
  const hb = hover && path ? path.br[hover] : -1;

  return (
    <div className="plot">
      <div className="graph-tools">
        {D.cond.kind !== 'fixed' && !(D.param && D.withA1) && (
          <label className="inline"><span>{D.param ? 'k' : 'a₁'} =</span>
            <Stepper label="그래프 출발값" value={W.a1Graph} onChange={(v) => set({ a1Graph: String(v) })} width={64} /></label>
        )}
        {D.cond.kind !== 'fixed' && D.order === 2 && !D.param && (
          <label className="inline"><span>a₂ =</span><Stepper label="그래프 둘째항" value={W.a2Graph ?? ''} onChange={(v) => set({ a2Graph: String(v) })} width={64} /></label>
        )}
        <label className="inline slider"><span>항 수 {N}</span>
          <input type="range" min="4" max="80" value={N} onChange={(e) => set({ N: +e.target.value })} aria-label="그릴 항 수" /></label>
        <Choice size="sm" label="눈금" value={W.log ? 'log' : 'lin'} onChange={(v) => set({ log: v === 'log' })} options={[['lin', '보통 눈금'], ['log', '로그 눈금']]} />
        <label className="check"><input type="checkbox" checked={over} onChange={(e) => setOver(e.target.checked)} /> 조건 만족 수열 겹치기 ({result.solutions?.length || 0})</label>
      </div>
      <div className="shape-key">
        {D.pieces.map((pc, i) => <span key={i}><ShapeIcon i={i} size={14} /><Tex src={condTex(pc, D) || `\\text{${i + 1}번째 식}`} /></span>)}
        {overlay.length > 0 && <span><svg width="26" height="10" aria-hidden="true"><line x1="0" y1="5" x2="26" y2="5" stroke="var(--t-rec)" strokeWidth="2" strokeOpacity=".5" /></svg>조건을 만족하는 수열</span>}
      </div>
      <div ref={ref} className="graph-box">
        {width > 0 && path && (
          <svg width={width} height={H} role="img" aria-label="수열의 항 그래프" onMouseMove={onMove} onMouseLeave={() => { setHover(null); setHot(null); }}>
            {ticks.map((t) => { const yy = m.t + ih - ((t - lo) / (hi - lo)) * ih; return yy < m.t - 1 || yy > m.t + ih + 1 ? null : <g key={t}><line x1={m.l} x2={width - m.r} y1={yy} y2={yy} stroke="var(--rule-2)" /><text x={m.l - 10} y={yy + 4} textAnchor="end">{useLog ? `10^${t}` : fmt(t)}</text></g>; })}
            {xt.map((n) => <text key={n} x={x(n)} y={H - 18} textAnchor="middle">{n}</text>)}
            <text x={m.l + iw / 2} y={H - 2} textAnchor="middle" className="axis-label">n</text>
            <line x1={m.l} x2={width - m.r} y1={m.t + ih} y2={m.t + ih} stroke="var(--rule)" />
            {!useLog && lo < 0 && hi > 0 && <line x1={m.l} x2={width - m.r} y1={y(0)} y2={y(0)} stroke="var(--ink-3)" />}
            {hover && <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={m.t + ih} stroke="var(--ink-3)" strokeDasharray="3 3" />}
            {overlay.map((s, k) => {
              const pts = s.terms.slice(0, N).map((v, i) => (Number.isFinite(v) ? `${x(i + 1)},${y(v)}` : '')).join(' ');
              return (
                <g key={k} onMouseEnter={() => setHot(k)}>
                  <polyline fill="none" stroke="transparent" strokeWidth="10" points={pts} />
                  <polyline fill="none" stroke="var(--t-rec)" strokeOpacity={hot === k ? 0.95 : 0.3} strokeWidth={hot === k ? 2.5 : 1.4} points={pts} />
                </g>
              );
            })}
            <polyline fill="none" stroke="var(--ink)" strokeWidth="2" points={path.terms.slice(0, N).map((v, i) => (Number.isFinite(v) ? `${x(i + 1)},${y(v)}` : '')).join(' ')} />
            {path.terms.slice(0, N).map((v, i) => {
              if (!Number.isFinite(v)) return null;
              const b = path.br[i + 1];
              const big = hover === i + 1;
              return <g key={i} style={{ color: 'var(--ink)' }}>{b >= 0 ? <Shape i={b} size={big ? 18 : 13} x={x(i + 1)} y={y(v)} /> : <circle cx={x(i + 1)} cy={y(v)} r={big ? 6 : 4} fill="var(--ink)" />}</g>;
            })}
            {hover && Number.isFinite(hv) && (() => {
              const bx = Math.min(x(hover) + 12, width - m.r - 190), by = Math.max(m.t + 4, Math.min(y(hv) - 50, m.t + ih - 64));
              return (
                <g pointerEvents="none">
                  <rect x={bx} y={by} width="186" height={hot != null ? 62 : 44} rx="4" fill="var(--sheet)" stroke="var(--ink)" />
                  <text x={bx + 10} y={by + 19} className="tip-strong">a{String(hover).replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[d])} = {fmt(hv)}</text>
                  <text x={bx + 10} y={by + 36}>{hb >= 0 ? `다음 항은 ${hb + 1}번째 식으로` : '계산한 마지막 항'}</text>
                  {hot != null && overlay[hot] && <text x={bx + 10} y={by + 53}>강조한 수열 출발값 {D.param ? `k=${fmt(overlay[hot].seed.p)}` : fmt(overlay[hot].seed.x)}</text>}
                </g>
              );
            })()}
          </svg>
        )}
      </div>
      {path && (
        <div className="terms">
          {path.terms.slice(0, N).map((v, i) => <span key={i} className={hover === i + 1 ? 'on' : ''}>a<sub>{i + 1}</sub> {fmt(v)}</span>)}
          {per && <span className="per">{per.pre ? `${per.pre}개 항 뒤 주기 ${per.len}` : `처음부터 주기 ${per.len}`}</span>}
          {!path.ok && <span className="bad">{path.nomatch ? '맞는 조건이 없는 항이 있음' : '항의 범위를 벗어난 항이 있음'}</span>}
        </div>
      )}
    </div>
  );
}

// ---------------- tree
function TreePane({ D, result }) {
  const paths = result.fixed ? [{ terms: result.fixed.terms.slice(0, result.fixed.m), br: result.fixed.br }] : (result.solutions || []);
  if (!paths.length) return <p className="muted">그릴 경로가 없습니다. 조건이나 탐색 범위를 바꿔 보세요.</p>;
  const cap = 80, P = paths.slice(0, cap);
  const K = Math.max(...P.map((p) => p.terms.length));
  const cols = Array.from({ length: K }, () => new Map());
  P.forEach((p) => p.terms.forEach((v, i) => { const k = fmt(v); if (!cols[i].has(k)) cols[i].set(k, { v }); }));
  const maxRows = Math.max(...cols.map((c) => c.size));
  const rowH = 34, colW = Math.max(86, Math.min(140, 1000 / K)), m = { l: 26, r: 60, t: 42, b: 20 };
  const H = Math.max(260, maxRows * rowH + m.t + m.b), Wd = m.l + m.r + (K - 1) * colW + 40;
  const pos = cols.map((c, i) => {
    const arr = [...c.values()].sort((a, b) => b.v - a.v);
    const mp = new Map();
    arr.forEach((o, j) => mp.set(fmt(o.v), { ...o, x: m.l + 20 + i * colW, y: m.t + ((H - m.t - m.b) * (j + 0.5)) / arr.length }));
    return mp;
  });
  const edges = new Map();
  P.forEach((p) => { for (let i = 0; i < p.terms.length - 1; i++) { const key = `${i}|${fmt(p.terms[i])}|${fmt(p.terms[i + 1])}`; if (!edges.has(key)) edges.set(key, { i, a: fmt(p.terms[i]), b: fmt(p.terms[i + 1]), br: p.br[i + 1] }); } });
  const ring = !result.fixed;
  return (
    <div>
      <p className="lede">조건을 만족하는 경우를 모두 겹쳐 그렸습니다. 왼쪽 붉은 고리가 출발값이고, 선 모양은 다음 항을 만든 식입니다. 같은 값으로 모이는 지점이 풀이에서 경우가 합쳐지는 곳입니다.</p>
      <div className="shape-key">{D.pieces.map((pc, i) => <span key={i}><svg width="36" height="12" aria-hidden="true"><line x1="0" y1="6" x2="36" y2="6" stroke="currentColor" strokeWidth="2" strokeDasharray={DASH[Math.min(i, 4)]} /></svg><Tex src={condTex(pc, D) || `\\text{${i + 1}번째 식}`} /></span>)}</div>
      <div className="tree-wrap">
        <svg width={Wd} height={H} role="img" aria-label="조건을 만족하는 경로">
          {Array.from({ length: K }, (_, i) => <text key={i} x={m.l + 20 + i * colW} y={22} textAnchor="middle" className="col-h">a<tspan baselineShift="sub" fontSize="11">{i + 1}</tspan></text>)}
          {[...edges.values()].map((e, k) => {
            const a = pos[e.i].get(e.a), b = pos[e.i + 1].get(e.b);
            return <path key={k} d={`M${a.x},${a.y} C${(a.x + b.x) / 2},${a.y} ${(a.x + b.x) / 2},${b.y} ${b.x},${b.y}`} fill="none" stroke="var(--ink-2)" strokeWidth="1.6" strokeDasharray={DASH[Math.max(0, Math.min(e.br ?? 0, 4))]} />;
          })}
          {pos.map((col, i) => [...col.values()].map((o) => {
            const r = ring && i === 0;
            return (
              <g key={`${i}-${fmt(o.v)}`}>
                <circle cx={o.x} cy={o.y} r={r ? 7 : 4.5} fill="var(--sheet)" stroke={r ? 'var(--omr)' : 'var(--ink)'} strokeWidth={r ? 2.4 : 1.5} />
                <text x={o.x + (r ? 12 : 9)} y={o.y + 5} className={r ? 'seed' : ''}>{fmt(o.v)}</text>
              </g>
            );
          }))}
        </svg>
      </div>
      {paths.length > cap && <p className="small muted">경우가 {paths.length}개라 앞의 {cap}개만 그렸습니다.</p>}
    </div>
  );
}

// ---------------- solutions
function SolutionsPane({ D, result }) {
  if (result.fixed) {
    const t = result.fixed.terms;
    return (
      <div className="scroll tall"><table className="list"><thead><tr><th className="num">n</th><th className="num">aₙ</th><th className="num">a₁+…+aₙ</th></tr></thead>
        <tbody>{t.slice(0, Math.min(t.length, 400)).map((v, i) => <tr key={i}><td className="num">{i + 1}</td><td className="num">{fmt(v)}</td><td className="num">{fmt(t.slice(0, i + 1).reduce((a, b) => a + b, 0))}</td></tr>)}</tbody></table></div>
    );
  }
  const sols = result.solutions || [];
  if (!sols.length) return <p className="muted">조건을 만족하는 경우가 없습니다.</p>;
  const show = Math.min(12, sols[0].terms.length);
  return (
    <div>
      <p className="small muted">출발값마다 처음 {show}개 항과 묻는 대상의 값입니다. {sols.length > 300 ? `${sols.length}개 중 300개만 표시합니다.` : ''}</p>
      <div className="scroll tall"><table className="list">
        <thead><tr><th>출발값</th>{Array.from({ length: show }, (_, i) => <th key={i} className="num">a<sub>{i + 1}</sub></th>)}<th className="num">대상</th></tr></thead>
        <tbody>{sols.slice(0, 300).map((s, k) => (
          <tr key={k}>
            <td style={{ whiteSpace: 'nowrap' }}>{D.param ? `k=${fmt(s.seed.p)}${D.withA1 ? `, a₁=${fmt(s.seed.x)}` : ''}` : D.order === 2 && !D.init ? `(${fmt(s.seed.x)}, ${fmt(s.seed.y)})` : fmt(s.seed.x)}</td>
            {s.terms.slice(0, show).map((v, i) => <td key={i} className="num">{fmt(v)}</td>)}
            <td className="num"><b>{fmt(s.value)}</b></td>
          </tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}

// ---------------- paper
const CIRC = '①②③④⑤';
function PaperPane({ D, result, choices, onSave }) {
  const segs = problemSegments(D, { single: result.values?.length === 1 });
  return <PaperView segs={segs} D={D} result={result} choices={choices} onSave={onSave} />;
}
// math pieces anywhere in the problem, including inside boxes
const mathPieces = (segs) => segs.flatMap((s) => (s[0] === 'box' ? s[1].flatMap(mathPieces) : s[0] === 'm' || s[0] === 'd' ? [s] : []));
export function PaperView({ segs, D, result, choices, onSave }) {
  const toast = useToast();
  const latex = segmentsToLatex(segs, D.qpts, choices);
  const maths = mathPieces(segs);
  return (
    <div>
      <div className="paper">
        <div className="q"><span className="qno">{D.qno}.</span>
          <div className="qbody"><Segments segs={segs} /> <span className="pts">[{D.qpts}점]</span>
            {choices && <div className="choices">{choices.map((c, i) => <span key={i}>{CIRC[i]} <Tex src={numTex(c.v)} /></span>)}</div>}
          </div>
        </div>
      </div>
      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn primary" onClick={() => onSave(false)}>내 문항에 저장</button>
        <button className="btn" onClick={() => onSave(true)}>저장하고 시험지에 담기</button>
        <button className="btn ghost" onClick={async () => toast((await copyText(latex)) ? 'LaTeX를 복사했습니다' : '복사하지 못했습니다')}>LaTeX 복사</button>
      </div>
      {result.answer != null && choices && (
        <div className="key">
          <h3>오답 설계</h3>
          <table><thead><tr><th>선지</th><th className="num">값</th><th>이 값이 나오는 실수</th></tr></thead>
            <tbody>{choices.map((c, i) => <tr key={i}><td>{CIRC[i]}</td><td className="num">{fmt(c.v)}</td><td>{c.correct ? <b>정답</b> : c.why}</td></tr>)}</tbody></table>
        </div>
      )}
      <details className="key help">
        <summary>한글(HWP) 수식 조각</summary>
        <p className="small muted" style={{ margin: '6px 0 8px' }}>수식 편집기에 붙여 넣는 스크립트입니다. 자동 변환이라 붙여 넣은 뒤 모양을 한 번 확인하세요.</p>
        {maths.map((s, i) => { const h = texToHwp(s[1]); return (
          <div key={i}><div className="copyrow"><span className="small muted">{s[0] === 'd' ? '가운데 수식' : `본문 수식 ${i + 1}`}</span><button className="btn ghost" onClick={async () => toast((await copyText(h)) ? '수식을 복사했습니다' : '복사하지 못했습니다')}>복사</button></div><div className="code">{h}</div></div>
        ); })}
      </details>
    </div>
  );
}

// ---------------- sweep
function SweepPane({ D, setW, goPaper }) {
  const [p, setP] = useState({ kind: 'ak', k1: 4, k2: 8, c1: 1, c2: 20, n1: 3, n2: 8, natural: true });
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');
  const run = () => { try { setErr(''); setRes(sweep(D, p)); } catch (e) { setErr(e.message); setRes(null); } };
  const st = (k, label, w = 44) => <Stepper label={label} value={p[k]} onChange={(v) => setP({ ...p, [k]: +v || 0 })} width={w} />;
  const pick = (r) => { setW((w) => ({ ...w, cond: { ...w.cond, kind: p.kind, k: r.k, c: String(r.c) }, ask: 'sum' })); goPaper(); };
  return (
    <div>
      <p className="lede">지금 점화식에서 조건의 k와 c를 바꿔 가며 답이 깔끔한 조합을 찾습니다. 경우 갈래가 많을수록 풀이에서 나눠 볼 경우가 많습니다. 행을 누르면 그 조건으로 문제지를 엽니다.</p>
      <div className="panel sweep-form">
        <div className="field-row"><span className="fl">조건 꼴</span><Choice size="sm" label="조건 꼴" value={p.kind} onChange={(v) => setP({ ...p, kind: v })} options={[['ak', 'aₖ = c'], ['ak2', 'aₖ + aₖ₊₁ = c']]} /></div>
        <div className="field-row"><span className="fl">k</span><div className="inline">{st('k1', 'k 시작')}<span>부터</span>{st('k2', 'k 끝')}<span>까지</span></div></div>
        <div className="field-row"><span className="fl">c</span><div className="inline">{st('c1', 'c 시작', 52)}<span>부터</span>{st('c2', 'c 끝', 52)}<span>까지</span></div></div>
        <div className="field-row"><span className="fl">값 개수</span><div className="inline">{st('n1', '값 개수 최소')}<span>개 이상</span>{st('n2', '값 개수 최대')}<span>개 이하</span></div></div>
        <label className="check"><input type="checkbox" checked={p.natural} onChange={(e) => setP({ ...p, natural: e.target.checked })} /> 합이 1–999 자연수인 것만 (단답형용)</label>
        <div><button className="btn primary" onClick={run}>조합 찾기</button></div>
      </div>
      {err && <div className="flag bad">{err}</div>}
      {res && (res.rows.length === 0 ? <div className="flag">조건에 맞는 조합이 없습니다. 값 개수 범위나 탐색 범위를 넓혀 보세요.</div> : (
        <>
          <p className="small muted" style={{ marginTop: 14 }}>{res.rows.length}개 조합 (출발값 {res.seeds.toLocaleString()}개 탐색)</p>
          <div className="scroll tall"><table className="list">
            <thead><tr><th className="num">k</th><th className="num">c</th><th className="num">값 개수</th><th className="num">경우 갈래</th><th className="num">합</th><th>값</th></tr></thead>
            <tbody>{res.rows.slice(0, 300).map((r, i) => (
              <tr key={i} className="click" tabIndex={0} onClick={() => pick(r)} onKeyDown={(e) => e.key === 'Enter' && pick(r)}>
                <td className="num">{r.k}</td><td className="num">{r.c}</td><td className="num">{r.n}</td><td className="num">{r.pats}</td><td className="num">{fmt(r.sum)}</td><td className="small">{r.list.map(fmt).join(', ')}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </>
      ))}
    </div>
  );
}
