// Sequence model: build, simulate, search, aggregate.
import { compileSrc, near, snap, toFrac } from './expr.js';

export const DOMAINS = { nat: '자연수', int: '정수', real: '실수' };
export const MODES = { cond: '조건 분기', choice: '갈래 선택', index: '첨자 규칙' };
export const COND_KINDS = [
  ['odd', 'a 홀수'], ['even', 'a 짝수'],
  ['ge', 'a ≥ k'], ['gt', 'a > k'], ['le', 'a ≤ k'], ['lt', 'a < k'],
  ['mod', 'a가 k의 배수'], ['notmod', 'a가 k의 배수 아님'],
  ['nodd', 'n 홀수'], ['neven', 'n 짝수'], ['nle', 'n ≤ k'], ['nge', 'n ≥ k'], ['always', '항상'], ['custom', '직접 입력'],
];
export const NEEDS_K = new Set(['ge', 'gt', 'le', 'lt', 'mod', 'notmod', 'nle', 'nge']);
export const ASKS = {
  search: [['sum', '값의 합'], ['product', '값의 곱'], ['sumsq', '제곱의 합'], ['max', '최댓값'], ['min', '최솟값'], ['maxPlusMin', '최댓값+최솟값'], ['count', '개수']],
  fixed: [['am', 'a_m의 값'], ['Sm', 'a_1+…+a_m'], ['value', '식의 값'], ['countWhere', '조건 만족 항의 개수'], ['firstWhere', '조건 만족 첫 항 번호']],
};

const isInt = (x) => Number.isFinite(x) && Math.abs(x - Math.round(x)) < 1e-9;
const mod = (a, k) => ((a % k) + k) % k;
const LIMIT = 9e15;
export const valKey = (v) => {
  if (!Number.isFinite(v)) return String(v);
  if (isInt(v)) return String(Math.round(v));
  const f = toFrac(v, 100000);
  return f ? `${f[0]}/${f[1]}` : v.toPrecision(12);
};
export function fmt(v) {
  if (v === undefined || v === null || Number.isNaN(v)) return '–';
  if (typeof v === 'string') return v;
  if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞';
  if (isInt(v)) { const r = Math.round(v); return Math.abs(r) >= 1e12 ? r.toExponential(4) : String(r); }
  const f = toFrac(v);
  return f ? `${f[0]}/${f[1]}` : String(+v.toPrecision(6));
}
export function parseNum(s) {
  if (typeof s === 'number') return s;
  const str = String(s ?? '').trim();
  if (!str) return NaN;
  try { const v = compileSrc(str, [])({}); return Number.isFinite(v) ? v : NaN; } catch { return NaN; }
}

function compileCond(pc, vars) {
  const k = NEEDS_K.has(pc.kind) ? parseNum(pc.k) : 0;
  if (NEEDS_K.has(pc.kind) && !Number.isFinite(k)) throw new Error('k 값이 수가 아닙니다');
  switch (pc.kind) {
    case 'odd': return (s) => isInt(s.a) && mod(Math.round(s.a), 2) === 1;
    case 'even': return (s) => isInt(s.a) && mod(Math.round(s.a), 2) === 0;
    case 'ge': return (s) => s.a > k || near(s.a, k);
    case 'gt': return (s) => s.a > k && !near(s.a, k);
    case 'le': return (s) => s.a < k || near(s.a, k);
    case 'lt': return (s) => s.a < k && !near(s.a, k);
    case 'mod': return (s) => isInt(s.a) && isInt(k) && k !== 0 && mod(Math.round(s.a), Math.round(k)) === 0;
    case 'notmod': return (s) => !(isInt(s.a) && isInt(k) && k !== 0 && mod(Math.round(s.a), Math.round(k)) === 0);
    case 'nle': return (s) => s.n <= k;
    case 'nge': return (s) => s.n >= k;
    case 'nodd': return (s) => s.n % 2 === 1;
    case 'neven': return (s) => s.n % 2 === 0;
    case 'always': return () => true;
    case 'custom': { const f = compileSrc(pc.cexpr || '1', vars, ['t']); return (s) => !!f(s); }
  }
  throw new Error(`알 수 없는 조건: ${pc.kind}`);
}

export function initExprs(st) {
  if (st.mode === 'index') return [];
  if (st.init && st.init.length) return st.init;
  if (st.param && st.withA1) return (st.order || 1) === 2 ? ['x', 'y'] : ['x'];
  if (st.param) return [st.a1 ?? 'p'];
  return (st.order || 1) === 2 ? ['x', 'y'] : ['x'];
}

export function buildModel(st) {
  const mode = st.mode || 'cond';
  const order = mode === 'index' ? 1 : (st.order || 1);
  const vars = mode === 'index' ? ['n', 'p', 'x', 'y'] : ['a', 'b', 'n', 'p', 'x', 'y'];
  const errs = {};
  const pieces = (st.pieces || []).map((pc, i) => {
    try { return { cond: compileCond(pc, vars), val: compileSrc(pc.expr, vars, ['t']) }; }
    catch (e) { errs[i] = e.message; return null; }
  });
  let init = [];
  try { init = initExprs(st).map((e) => compileSrc(String(e), ['x', 'y', 'p'])); } catch (e) { errs.init = e.message; }
  if (!pieces.length) errs.none = '조건 줄이 없습니다';
  if (Object.keys(errs).length) return { errs };
  const domOK = st.domain === 'nat' ? (v) => isInt(v) && v > 0.5 : st.domain === 'int' ? isInt : Number.isFinite;

  function makeScope(seed, terms) {
    return { p: seed.p, x: seed.x, y: seed.y, n: 0, a: NaN, b: NaN,
      t_: (j) => (Number.isInteger(j) && j >= 1 && j <= terms.length ? terms[j - 1] : NaN) };
  }
  function start(seed) {
    const terms = [], br = [];
    const sc = makeScope(seed, terms);
    for (const f of init) { terms.push(snap(f(sc))); br.push(-1); }
    return { terms, br, sc };
  }

  // one path (cond / index modes)
  function run(seed, L) {
    const { terms, br, sc } = start(seed);
    let ok = terms.every(domOK), overflow = false, nomatch = false;
    if (mode === 'index') {
      for (let n = 1; n <= L; n++) {
        sc.n = n;
        let used = -1, v = NaN;
        for (let i = 0; i < pieces.length; i++) if (pieces[i].cond(sc)) { used = i; v = pieces[i].val(sc); break; }
        if (used < 0) { nomatch = true; ok = false; break; }
        if (!Number.isFinite(v) || Math.abs(v) > LIMIT) { overflow = true; break; }
        terms.push(v); br.push(used);
        if (!domOK(v)) ok = false;
      }
      return { terms, br, ok, overflow, nomatch };
    }
    if (terms.length < order) return { terms, br, ok: false, overflow, nomatch: true };
    for (let i = terms.length; i < L; i++) {
      sc.n = i - order + 1; sc.a = terms[i - 1]; sc.b = order === 2 ? terms[i - 2] : NaN;
      let used = -1, v = NaN;
      for (let k = 0; k < pieces.length; k++) if (pieces[k].cond(sc)) { used = k; v = pieces[k].val(sc); break; }
      if (used < 0) { nomatch = true; ok = false; break; }
      if (!Number.isFinite(v) || Math.abs(v) > LIMIT) { overflow = true; break; }
      terms.push(v); br.push(used);
      if (!domOK(v)) { ok = false; }
    }
    return { terms, br, ok, overflow, nomatch };
  }

  // all paths (choice mode): each step may take any piece whose condition holds
  function runAll(seed, L, cap = 20000) {
    const { terms, br, sc } = start(seed);
    const paths = [];
    if (!terms.every(domOK) || terms.length < order) return paths;
    const dfs = () => {
      if (paths.length >= cap) return;
      const i = terms.length;
      if (i >= L) { paths.push({ terms: terms.slice(), br: br.slice(), ok: true }); return; }
      sc.n = i - order + 1; sc.a = terms[i - 1]; sc.b = order === 2 ? terms[i - 2] : NaN;
      const opts = [], seen = new Set();
      for (let k = 0; k < pieces.length; k++) {
        if (!pieces[k].cond(sc)) continue;
        const v = pieces[k].val(sc);
        if (!Number.isFinite(v) || Math.abs(v) > LIMIT || !domOK(v)) continue;
        const key = valKey(v);
        if (seen.has(key)) continue;
        seen.add(key); opts.push([v, k]);
      }
      for (const [v, k] of opts) { terms.push(v); br.push(k); dfs(); terms.pop(); br.pop(); }
    };
    dfs();
    return paths;
  }

  const paths = (seed, L) => {
    if (mode === 'choice') return runAll(seed, L);
    const r = run(seed, L);
    return [r];
  };
  return { errs: null, mode, order, run, runAll, paths, domOK, usesN: usesN(st) };
}

function usesN(st) {
  const re = /(?<![A-Za-z])n(?![A-Za-z])/;
  return (st.pieces || []).some((pc) => pc.kind === 'nodd' || pc.kind === 'neven' || re.test(pc.expr || '') || re.test(pc.cexpr || ''));
}

// ---------- search space
function rangeVals(lo, hi, step, integer, cap) {
  const L = parseNum(lo), H = parseNum(hi);
  if (!Number.isFinite(L) || !Number.isFinite(H) || H < L) throw new Error('탐색 범위를 확인하세요');
  let st = parseNum(step);
  if (!(st > 0)) st = integer ? 1 : 1 / 64;
  if (integer && st < 1) st = 1;
  const n = Math.floor((H - L) / st + 1e-9) + 1;
  if (n > cap) throw new Error(`탐색 점이 ${n.toLocaleString()}개입니다. ${cap.toLocaleString()}개 이하로 줄이세요`);
  const out = new Array(n);
  for (let i = 0; i < n; i++) out[i] = snap(L + i * st);
  return out;
}
export function seedsOf(st) {
  const c = st.cond || {};
  if (c.kind === 'fixed') return st.param ? [{ p: parseNum(c.c) }] : [{ x: parseNum(c.c), y: parseNum(c.c2 ?? 0) }];
  const integer = st.domain !== 'real';
  if (st.param && st.withA1 && st.mode !== 'index') {
    // search k and a_1 together (k on lo..hi, a_1 on lo2..hi2)
    const P = rangeVals(st.lo, st.hi, st.step, integer && !st.step, 4000);
    const X = rangeVals(st.lo2 || '-50', st.hi2 || '50', st.step2 || st.step, integer, 4000);
    if (P.length * X.length > 400000) throw new Error('k와 a₁의 조합이 40만 개를 넘습니다. 범위를 줄이거나 간격을 넓히세요');
    const out = [];
    for (const p of P) for (const x of X) out.push({ p, x });
    return out;
  }
  if (st.param) return rangeVals(st.lo, st.hi, st.step, integer && !st.step, 400000).map((p) => ({ p }));
  if ((st.order || 1) === 2 && st.mode !== 'index') {
    const X = rangeVals(st.lo, st.hi, st.step, integer, 2000);
    const Y = rangeVals(st.lo2 ?? st.lo, st.hi2 ?? st.hi, st.step, integer, 2000);
    if (X.length * Y.length > 400000) throw new Error('두 첫째항의 조합이 40만 개를 넘습니다. 범위를 줄이세요');
    const out = [];
    for (const x of X) for (const y of Y) out.push({ x, y });
    return out;
  }
  return rangeVals(st.lo, st.hi, st.step, integer, 1000000).map((x) => ({ x }));
}

export function condDepth(st) {
  const c = st.cond || {};
  if (c.kind === 'ak') return +c.k;
  if (c.kind === 'ak2') return +c.k + 1;
  if (c.kind === 'Sk') return +c.k;
  if (c.kind === 'custom') return +c.cK || 8;
  return Math.max(1, +st.m || 1) + 1;
}

// a term fixed in the problem statement (e.g. a_4 = 2) that every sequence must satisfy
export function givenOf(st) {
  const g = st.given;
  if (!g || !(+g.k >= 1) || String(g.c ?? '').trim() === '') return null;
  const v = parseNum(g.c);
  return Number.isFinite(v) ? { k: +g.k, v } : null;
}
function makePred(st) {
  const base = makeCondPred(st);
  const g = givenOf(st);
  return g ? (t, seed) => near(t[g.k - 1], g.v) && base(t, seed) : base;
}
function makeCondPred(st) {
  const c = st.cond || {};
  const cv = parseNum(c.c);
  if (c.kind === 'ak') return (t) => near(t[c.k - 1], cv);
  if (c.kind === 'ak2') return (t) => near(t[c.k - 1] + t[c.k], cv);
  if (c.kind === 'Sk') return (t) => { let s = 0; for (let i = 0; i < c.k; i++) s += t[i]; return near(s, cv); };
  if (c.kind === 'custom') {
    const f = compileSrc(c.cexpr || '1', ['p', 'x', 'y'], ['a', 'S']);
    return (t, seed) => { try { return !!f(seqScope(t, seed)); } catch { return false; } };
  }
  return () => true;
}
function seqScope(t, seed = {}) {
  return {
    p: seed.p, x: seed.x, y: seed.y,
    a_: (k) => (k >= 1 && k <= t.length ? t[k - 1] : NaN),
    S_: (k) => { if (k < 0 || k > t.length) return NaN; let s = 0; for (let i = 0; i < k; i++) s += t[i]; return snap(s); },
  };
}
export function defaultTarget(st) { return st.param ? 'p' : 'a(1)'; }

// ---------- solve
export function solve(st) {
  const out = { flags: [], solutions: [], answer: null, alt: [], metrics: {} };
  const model = buildModel(st);
  out.model = model;
  if (model.errs) { out.flags.push(['bad', '식에 오류가 있어 계산하지 못했습니다.']); return out; }
  const c = st.cond || {};
  try {
    if (c.kind === 'fixed') return solveFixed(st, model, out);
    const K = condDepth(st);
    if (!(K >= 1 && K <= 200)) throw new Error('조건의 항 번호는 1–200 사이여야 합니다');
    const pred = makePred(st);
    const tgt = compileSrc(st.target || defaultTarget(st), ['p', 'x', 'y'], ['a', 'S']);
    const seeds = seedsOf(st);
    const shift = (c.kind === 'ak' || c.kind === 'ak2') && st.mode !== 'choice';
    const need = Math.max(K + (shift ? 1 : 0), maxIndex(st.target), maxIndex(c.cexpr), givenOf(st)?.k || 0);
    const check = st.mode === 'choice' || st.mode === 'index' || st.domain === 'real' ? need : Math.max(need, 30);
    const off = { lo: [], hi: [] };
    const cv = parseNum(c.c);
    const at = (t, j) => (c.kind === 'ak' ? t[j - 1] : t[j - 1] + t[j]);
    let overflow = 0, invalid = 0;
    const t0 = performance.now();
    for (const seed of seeds) {
      for (const path of model.paths(seed, check)) {
        if (path.overflow && path.terms.length < K) { overflow++; continue; }
        if (!path.ok || path.terms.length < K) { invalid++; continue; }
        const t = path.terms;
        if (pred(t, seed)) {
          const value = tgt(seqScope(t, seed));
          out.solutions.push({ seed, terms: t.slice(0, Math.max(K, 1)), br: path.br.slice(0, Math.max(K, 1)), value });
        } else if (shift) {
          if (c.k >= 2 && near(at(t, c.k - 1), cv)) off.lo.push(tgtSafe(tgt, t, seed));
          if (t.length > K && near(at(t, c.k + 1), cv)) off.hi.push(tgtSafe(tgt, t, seed));
        }
        if (out.solutions.length > 20000) break;
      }
      if (performance.now() - t0 > 8000) { out.flags.push(['warn', '계산이 8초를 넘어 중간에 멈췄습니다. 범위를 줄이세요.']); break; }
    }
    aggregate(st, out, off);
    if (overflow) out.flags.push(['info', `${overflow.toLocaleString()}개 출발값은 항이 9×10¹⁵을 넘어 뺐습니다.`]);
    out.metrics = { count: out.solutions.length, distinct: out.values ? out.values.length : 0, patterns: new Set(out.solutions.map((s) => s.br.join(''))).size, depth: K, seeds: seeds.length };
    edgeWarnings(st, out);
  } catch (e) { out.flags.push(['bad', e.message]); }
  return out;
}
const tgtSafe = (tgt, t, seed) => { try { return tgt(seqScope(t, seed)); } catch { return NaN; } };
// highest literal index used as a(k) or S(k) in an expression
function maxIndex(src) {
  let m = 0;
  for (const x of String(src || '').matchAll(/[aS]\((\d+)\)/g)) m = Math.max(m, +x[1]);
  return m;
}

function aggregate(st, out, off) {
  const sols = out.solutions;
  if (!sols.length) { out.flags.push(['bad', '조건을 만족하는 경우가 탐색 범위 안에 없습니다.']); return; }
  let vals = sols.map((s) => s.value).filter(Number.isFinite);
  if ((st.distinct || 'value') === 'value') {
    const seen = new Map();
    for (const v of vals) seen.set(valKey(v), v);
    vals = [...seen.values()];
  }
  vals.sort((a, b) => a - b);
  out.values = vals;
  const sum = (a) => snap(a.reduce((x, y) => x + y, 0));
  const prod = (a) => snap(a.reduce((x, y) => x * y, 1));
  const n = vals.length;
  const ask = st.ask || 'sum';
  const hiFirst = [...vals].sort((a, b) => b - a);
  switch (ask) {
    case 'sum': {
      out.answer = sum(vals);
      out.alt = hiFirst.map((v) => [snap(out.answer - v), `${fmt(v)}을(를) 빠뜨림`]);
      const extra = [...off.lo, ...off.hi].filter(Number.isFinite).sort((a, b) => Math.abs(a) - Math.abs(b))[0];
      if (extra !== undefined) out.alt.splice(1, 0, [snap(out.answer + extra), `한 칸 어긋난 경우(${fmt(extra)})를 더함`]);
      if (off.lo.length && off.lo.length <= 30) out.alt.splice(2, 0, [sum(off.lo), '조건을 한 항 앞에 걸어 계산']);
      if (off.hi.length && off.hi.length <= 30) out.alt.splice(3, 0, [sum(off.hi), '조건을 한 항 뒤에 걸어 계산']);
      if (n >= 2) out.alt.push([snap(out.answer - vals[0] - vals[1]), '가장 작은 두 값을 빠뜨림']);
      break;
    }
    case 'product': out.answer = prod(vals); out.alt = vals.filter((v) => v !== 0).map((v) => [snap(out.answer / v), `${fmt(v)}을(를) 빠뜨림`]); out.alt.push([-out.answer, '부호 실수']); break;
    case 'sumsq': out.answer = sum(vals.map((v) => v * v)); out.alt = vals.map((v) => [snap(out.answer - v * v), `${fmt(v)}을(를) 빠뜨림`]); out.alt.push([sum(vals), '제곱하지 않음']); break;
    case 'max': out.answer = vals[n - 1]; out.alt = hiFirst.slice(1).map((v, i) => [v, `${i + 2}번째로 큰 값`]); out.alt.push([vals[0], '최솟값과 혼동']); break;
    case 'min': out.answer = vals[0]; out.alt = vals.slice(1).map((v, i) => [v, `${i + 2}번째로 작은 값`]); out.alt.push([vals[n - 1], '최댓값과 혼동']); break;
    case 'maxPlusMin': {
      out.answer = snap(vals[n - 1] + vals[0]);
      if (n >= 2) out.alt.push([snap(vals[n - 1] + vals[1]), '최솟값 대신 두 번째로 작은 값'], [snap(vals[n - 2] + vals[0]), '최댓값 대신 두 번째로 큰 값']);
      out.alt.push([vals[n - 1], '최댓값만'], [vals[0], '최솟값만'], [snap(vals[n - 1] - vals[0]), '차를 구함']);
      break;
    }
    case 'count': out.answer = n; out.alt = [[n - 1, '하나 빠뜨림'], [n + 1, '어긋난 경우 하나 추가'], [n - 2, '둘 빠뜨림'], [n + 2, '둘 추가']]; if (off.lo.length) out.alt.splice(1, 0, [off.lo.length, '조건을 한 항 앞에 걸어 계산']); break;
    default: out.flags.push(['bad', '이 조건에는 쓸 수 없는 질문입니다.']);
  }
}

function solveFixed(st, model, out) {
  const m = Math.max(1, Math.round(+st.m || 1));
  const seed = seedsOf(st)[0];
  const L = Math.max(m + 1, maxIndex(st.target) + 1);
  const paths = model.paths(seed, L);
  if (!paths.length) { out.flags.push(['bad', '수열을 만들 수 없습니다.']); return out; }
  if (paths.length > 1) out.flags.push(['info', `갈래가 ${paths.length}개라 첫 번째 갈래만 계산했습니다.`]);
  const p = paths[0];
  if (!p.ok) out.flags.push(['bad', p.nomatch ? '어느 조건에도 맞지 않는 항이 나옵니다.' : '항의 범위를 벗어나는 항이 나옵니다.']);
  const t = p.terms;
  if (t.length < m) { out.flags.push(['bad', `${t.length}항까지만 계산됐습니다.`]); }
  const S = (k) => snap(t.slice(0, k).reduce((x, y) => x + y, 0));
  out.fixed = { seed, terms: t, br: p.br, m };
  const ask = st.ask || 'am';
  if (ask === 'am') {
    out.answer = t[m - 1];
    out.alt = [[t[m - 2], '한 항 앞에서 멈춤'], [t[m], '한 항 더 감'], [snap(t[m - 1] + t[m - 2]), '두 항을 더함'], [-t[m - 1], '부호 실수']];
  } else if (ask === 'Sm') {
    out.answer = S(m);
    out.alt = [[S(m - 1), '마지막 항 빠뜨림'], [S(m + 1), '한 항 더 더함'], [snap(S(m) - t[0]), '첫째항 빠뜨림'], [snap(S(m) + t[m - 1]), '마지막 항 두 번']];
  } else if (ask === 'value') {
    const f = compileSrc(st.target || `a(${m})`, ['p', 'x', 'y'], ['a', 'S']);
    out.answer = f(seqScope(t, seed));
    const g = compileSrc(String(st.target || `a(${m})`).replace(/([aS])\((\d+)\)/g, (_, f2, k) => `${f2}(${+k + 1})`), ['p', 'x', 'y'], ['a', 'S']);
    out.alt = [[tgtSafe(g, t, seed), '첨자를 하나씩 밀어 계산'], [snap(out.answer + 1), '1 차이'], [snap(out.answer - 1), '1 차이'], [-out.answer, '부호 실수']];
  } else if (ask === 'countWhere' || ask === 'firstWhere') {
    const f = compileSrc(st.target || 'x>0', ['x', 'k', 'p']);
    const hits = [];
    for (let k = 1; k <= Math.min(m, t.length); k++) if (f({ x: t[k - 1], k, p: seed.p })) hits.push(k);
    out.hits = hits;
    if (ask === 'countWhere') { out.answer = hits.length; out.alt = [[hits.length - 1, '하나 빠뜨림'], [hits.length + 1, '하나 더 셈'], [hits.length - 2, '둘 빠뜨림'], [hits.length + 2, '둘 더 셈']]; }
    else { out.answer = hits.length ? hits[0] : null; if (!hits.length) out.flags.push(['bad', `${m}항 안에 조건을 만족하는 항이 없습니다.`]); else out.alt = [[hits[0] - 1, '한 칸 앞'], [hits[0] + 1, '한 칸 뒤'], [hits[1], '두 번째로 만족하는 항'], [hits[0] + 2, '두 칸 뒤']]; }
  }
  out.period = findPeriod(model, st, seed);
  out.metrics = { pattern: out.period ? (out.period.pre ? `${out.period.pre}개 항 뒤 주기 ${out.period.len}` : `처음부터 주기 ${out.period.len}`) : '200항 안에 주기 없음' };
  return out;
}

export function findPeriod(model, st, seed) {
  if (model.mode === 'index') return null;
  const p = model.paths(seed, 240)[0];
  if (!p) return null;
  const t = p.terms, order = model.order;
  const seen = new Map();
  for (let i = order - 1; i < t.length; i++) {
    let key = valKey(t[i]);
    if (order === 2) key += '|' + valKey(t[i - 1]);
    if (model.usesN) key += '|' + (i % 6);
    if (seen.has(key)) return { pre: seen.get(key) - order + 1, len: i - seen.get(key) };
    seen.set(key, i);
  }
  return null;
}

function edgeWarnings(st, out) {
  const v = out.solutions.map((s) => (st.param ? s.seed.p : s.seed.x)).filter(Number.isFinite);
  if (!v.length || st.domain === 'real') {
    if (st.domain === 'real' && v.length) out.flags.push(['info', '실수 범위는 격자 위 점만 탐색합니다. 격자 밖의 해는 손으로 확인하세요.']);
    return;
  }
  const lo = parseNum(st.lo), hi = parseNum(st.hi);
  const mx = Math.max(...v), mn = Math.min(...v);
  if (mx > lo + (hi - lo) * 0.5) out.flags.push(['warn', `가장 큰 출발값(${fmt(mx)})이 탐색 범위 위쪽 절반에 있습니다. 끝 값을 늘려 범위 밖 해가 없는지 확인하세요.`]);
  if (lo < 0 && mn < lo + (hi - lo) * 0.5 && mn < 0) out.flags.push(['warn', `가장 작은 출발값(${fmt(mn)})이 범위 아래쪽에 있습니다. 시작 값을 낮춰 확인하세요.`]);
}

// ---------- multiple-choice options
export function buildChoices(out, fmtType = 'mc') {
  if (out.answer == null || !Number.isFinite(out.answer) || fmtType !== 'mc') return null;
  const ans = out.answer, seen = new Set([valKey(ans)]), pool = [];
  for (const [v, why] of out.alt || []) {
    if (v == null || !Number.isFinite(v)) continue;
    const k = valKey(v);
    if (seen.has(k)) continue;
    if (isInt(ans) && ans > 0 && v <= 0) continue;
    seen.add(k); pool.push({ v, why });
  }
  // pad with evenly spaced values (e.g. 8, 12, 16, 20, 24), as KICE choices usually are
  const nice = (x) => [1, 2, 3, 4, 5, 10, 20, 25, 50, 100, 200, 250, 500].filter((s) => s <= Math.max(1, x)).pop();
  const unit = isInt(ans) ? nice(Math.abs(ans) / 4) : Math.abs(ans) / 8 || 0.25;
  const slot = Math.abs(Math.round(ans * 7 + (isInt(ans) ? 0 : 3))) % 5;
  const below = pool.filter((p) => p.v < ans), above = pool.filter((p) => p.v > ans);
  let nb = Math.min(slot, below.length);
  const na = Math.min(4 - nb, above.length);
  if (nb + na < 4) nb = Math.min(4 - na, below.length);
  const pick = below.slice(0, nb).concat(above.slice(0, na));
  const ok = (v) => !pick.some((p) => valKey(p.v) === valKey(v)) && !(isInt(ans) && ans > 0 && v <= 0) && valKey(v) !== valKey(ans);
  for (let d = 1; pick.length < 4 && d < 300; d++) {
    const wantBelow = pick.filter((p) => p.v < ans).length < slot;
    const first = snap(ans + (wantBelow ? -1 : 1) * d * unit), second = snap(ans + (wantBelow ? 1 : -1) * d * unit);
    // fall back to the other side when the preferred one is taken or not allowed (e.g. would go below 1)
    for (const v of [first, second]) if (pick.length < 4 && ok(v)) { pick.push({ v, why: '근처 값(채움)' }); break; }
  }
  return pick.slice(0, 4).concat([{ v: ans, why: '정답', correct: true }]).sort((a, b) => a.v - b.v);
}

// ---------- variant sweep over (k, c) for a_k = c or a_k + a_{k+1} = c
export function sweep(st, { kind = 'ak', k1 = 4, k2 = 8, c1 = 1, c2 = 20, n1 = 3, n2 = 8, natural = true }) {
  const model = buildModel(st);
  if (model.errs) throw new Error('점화식 오류를 먼저 고치세요');
  if (!(k1 >= 1 && k2 >= k1 && k2 <= 40 && c2 >= c1)) throw new Error('k와 c의 범위를 확인하세요');
  const seeds = seedsOf({ ...st, cond: { kind: 'ak' } });
  const K = kind === 'ak2' ? k2 + 1 : k2;
  const tgt = compileSrc(st.target || defaultTarget(st), ['p', 'x', 'y'], ['a', 'S']);
  const sims = [];
  const check = st.domain === 'real' || st.mode === 'choice' ? K : Math.max(K, 30);
  for (const seed of seeds) for (const p of model.paths(seed, check)) if (p.ok && p.terms.length >= K) sims.push({ seed, t: p.terms, br: p.br, v: tgt(seqScope(p.terms, seed)) });
  const rows = [];
  for (let k = k1; k <= k2; k++) {
    const idx = new Map();
    for (const s of sims) {
      const v = kind === 'ak' ? s.t[k - 1] : s.t[k - 1] + s.t[k];
      const key = valKey(v);
      if (!idx.has(key)) idx.set(key, []);
      idx.get(key).push(s);
    }
    for (let c = c1; c <= c2; c++) {
      const L = idx.get(valKey(c)) || [];
      const vals = [...new Map(L.map((s) => [valKey(s.v), s.v])).values()];
      if (vals.length < n1 || vals.length > n2) continue;
      const sum = snap(vals.reduce((a, b) => a + b, 0));
      if (natural && !(isInt(sum) && sum >= 1 && sum <= 999)) continue;
      const pats = new Set(L.map((s) => s.br.slice(0, (kind === 'ak' ? k : k + 1)).join(''))).size;
      rows.push({ k, c, n: vals.length, pats, sum, list: vals.sort((a, b) => a - b) });
    }
  }
  rows.sort((a, b) => b.pats - a.pats || b.n - a.n);
  return { rows, seeds: seeds.length };
}
