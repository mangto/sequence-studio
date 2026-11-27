// 조건식 모델: unknowns + defined sequences + conditions → solutions.
// Covers 등차·등비·Σ·합과 일반항·빈칸 추론·주기 and anything expressible with defs.
import { parse, compile, near, snap, toFrac, niceText } from './expr.js';
import { valKey } from './seq.js';

// round away solver noise: a very simple fraction (denominator ≤ 60) within 1e-7,
// or any fraction (denominator ≤ 2000) within 1e-9; otherwise keep the value
export function loose(v) {
  if (!Number.isFinite(v)) return v;
  const s = Math.max(1, Math.abs(v));
  const f = toFrac(v, 60, 1e-7 * s) || toFrac(v, 2000, 1e-9 * s);
  return f ? f[0] / f[1] : v;
}
export const DOMS = [['fix', '고정값'], ['N', '자연수'], ['Z', '정수'], ['Q', '유리수'], ['R', '실수 (등식으로 풂)']];

export const TEMPLATES = {
  ap: { name: '등차수열', unknowns: [{ name: 'a1', label: '첫째항', dom: 'R' }, { name: 'd', label: '공차', dom: 'R' }],
    defs: [{ name: 'a', arg: 'n', expr: 'a1+(n-1)*d' }, { name: 'S', arg: 'n', expr: 'n*(2*a1+(n-1)*d)/2' }] },
  gp: { name: '등비수열', unknowns: [{ name: 'a1', label: '첫째항', dom: 'R' }, { name: 'r', label: '공비', dom: 'R' }],
    defs: [{ name: 'a', arg: 'n', expr: 'a1*r^(n-1)' }, { name: 'S', arg: 'n', expr: 'sum(k,1,n,a(k))' }] },
  sn: { name: '합과 일반항', unknowns: [],
    defs: [{ name: 'S', arg: 'n', expr: 'n^2-10n' }, { name: 'a', arg: 'n', expr: 'if(n==1, S(1), S(n)-S(n-1))' }] },
  sum: { name: 'Σ 계산', unknowns: [{ name: 'A', label: 'Σa_k', dom: 'R' }, { name: 'B', label: 'Σb_k', dom: 'R' }], defs: [] },
  free: { name: '직접 정의', unknowns: [], defs: [{ name: 'a', arg: 'n', expr: 'if(n==1, 1, a(n-1)+n)' }] },
  blank: { name: '빈칸 추론', unknowns: [],
    defs: [{ name: 'f', arg: 'n', expr: '2^n' }, { name: 'g', arg: 'n', expr: '2^n-2' }] },
};

export function normalizeEq(m = {}, extra = {}) {
  const M = {
    engine: 'eq', template: 'free', unknowns: [], defs: [], conds: [], target: '', targetTex: '',
    ask: 'value', distinct: 'value', intro: '', outro: '', derivation: '', blanks: [], box: false,
    N: 12, qno: 15, qpts: '4', qfmt: 'mc', title: '', choices: null,
    ...JSON.parse(JSON.stringify(m)), ...extra,
  };
  M.engine = 'eq';
  M.unknowns = (M.unknowns || []).map((u) => ({ name: '', label: '', dom: 'R', value: '', lo: '', hi: '', step: '', qmax: '', ...u }));
  M.defs = (M.defs || []).map((d) => ({ name: '', arg: 'n', expr: '', ...d }));
  M.conds = (M.conds || []).map((c) => (typeof c === 'string' ? { expr: c, tex: '', text: '' } : { expr: '', tex: '', text: '', ...c }));
  return M;
}

const num = (s, d) => {
  if (s === '' || s == null) return d;
  try { const v = compile(parse(String(s)), [])({}); return Number.isFinite(v) ? v : d; } catch { return d; }
};

function domainValues(u) {
  switch (u.dom) {
    case 'fix': return [num(u.value, NaN)];
    case 'N': { const lo = Math.max(1, num(u.lo, 1)), hi = num(u.hi, 100); return range(lo, hi, 1); }
    case 'Z': return range(num(u.lo, -100), num(u.hi, 100), 1);
    case 'Q': {
      const lo = num(u.lo, -10), hi = num(u.hi, 10), qmax = Math.max(1, Math.round(num(u.qmax, 6)));
      const set = new Map();
      for (let q = 1; q <= qmax; q++) for (let p = Math.ceil(lo * q); p <= Math.floor(hi * q); p++) set.set(valKey(p / q), p / q);
      return [...set.values()].sort((a, b) => a - b);
    }
  }
  return null; // R: solved, not enumerated
}
function range(lo, hi, step) {
  const out = [];
  if (!(hi >= lo)) return out;
  if ((hi - lo) / step > 200000) throw new Error('범위가 너무 큽니다');
  for (let v = lo; v <= hi + 1e-9; v += step) out.push(snap(v));
  return out;
}

// split "A && B && C" into its parts; equations become residuals for the real solver
function conjuncts(ast) {
  if (ast.t === 'bin' && ast.op === '&&') return [...conjuncts(ast.l), ...conjuncts(ast.r)];
  if (ast.t === 'paren') return conjuncts(ast.x);
  return [ast];
}

export function buildEq(M) {
  const errs = {};
  const unk = M.unknowns.filter((u) => u.name.trim());
  const names = unk.map((u) => u.name.trim());
  const defList = M.defs.filter((d) => d.name.trim());
  const defNames = defList.map((d) => d.name.trim());
  const dupe = names.find((n) => defNames.includes(n));
  if (dupe) errs.names = `‘${dupe}’가 미지수와 수열 이름에 함께 쓰였습니다`;
  const opt = { userFns: defNames };
  const defs = defList.map((d, i) => {
    const args = String(d.arg || '').split(',').map((s) => s.trim()).filter(Boolean);
    try { return { name: d.name.trim(), args, body: compile(parse(d.expr, { funcs: defNames }), [...names, ...args], opt) }; }
    catch (e) { errs[`def${i}`] = e.message; return null; }
  });
  const conds = M.conds.map((c, i) => {
    if (!String(c.expr).trim()) return null;
    try {
      const ast = parse(c.expr, { funcs: defNames });
      const parts = conjuncts(ast);
      const residuals = parts.filter((p) => p.t === 'bin' && p.op === '==').map((p) => {
        const l = compile(p.l, names, opt), r = compile(p.r, names, opt);
        return (sc) => { const a = l(sc), b = r(sc); return (a - b) / Math.max(1, Math.min(Math.abs(a), Math.abs(b))); };
      });
      return { i, test: compile(ast, names, opt), residuals };
    } catch (e) { errs[`cond${i}`] = e.message; return null; }
  }).filter(Boolean);
  let target = null;
  try { target = compile(parse(M.target || (names[0] || '0'), { funcs: defNames }), names, opt); } catch (e) { errs.target = e.message; }
  if (Object.keys(errs).length) return { errs };

  function env(vals) {
    const s = { ...vals, __f: {} };
    let depth = 0;
    for (const d of defs) {
      const memo = new Map();
      s.__f[d.name] = (...xs) => {
        const key = xs.map((x) => valKey(x)).join(',');
        if (memo.has(key)) return memo.get(key);
        if (++depth > 4000) { depth = 0; throw new Error('정의가 끝없이 자기 자신을 부릅니다'); }
        const ch = Object.create(s);
        d.args.forEach((a, i) => { ch[a] = xs[i]; });
        let v;
        try { v = d.body(ch); } finally { depth--; }
        memo.set(key, v);
        return v;
      };
    }
    return s;
  }
  const safe = (f, s) => { try { return f(s); } catch { return NaN; } };
  return { errs: null, unk, names, defs, conds, target, env, safe, defNames };
}

// ---------- real solver: damped Gauss–Newton with numeric Jacobian
function solveLinear(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-14) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
function gaussNewton(F, x0) {
  let x = x0.slice(), f = F(x);
  const norm = (v) => Math.sqrt(v.reduce((a, b) => a + b * b, 0));
  if (!f.every(Number.isFinite)) return null;
  let lam = 1e-6;
  for (let it = 0; it < 100; it++) {
    const nf = norm(f);
    if (nf < 1e-15) break;
    const n = x.length, m = f.length;
    const J = Array.from({ length: m }, () => new Array(n).fill(0));
    for (let j = 0; j < n; j++) {
      const h = 1e-7 * Math.max(1, Math.abs(x[j]));
      const x2 = x.slice(); x2[j] += h;
      const f2 = F(x2);
      if (!f2.every(Number.isFinite)) return null;
      for (let i = 0; i < m; i++) J[i][j] = (f2[i] - f[i]) / h;
    }
    const JtJ = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => J.reduce((s, r) => s + r[a] * r[b], 0) + (a === b ? lam : 0)));
    const Jtf = Array.from({ length: n }, (_, a) => -J.reduce((s, r, i) => s + r[a] * f[i], 0));
    const dx = solveLinear(JtJ, Jtf);
    if (!dx) return null;
    let t = 1, improved = false;
    for (let k = 0; k < 30; k++) {
      const xn = x.map((v, j) => v + t * dx[j]);
      const fn = F(xn);
      if (fn.every(Number.isFinite) && norm(fn) < nf) { x = xn; f = fn; improved = true; break; }
      t /= 2;
    }
    if (!improved) { lam *= 100; if (lam > 1e6) break; } else lam = Math.max(1e-9, lam / 10);
  }
  return norm(f) < 1e-10 ? x : null;
}
// snap each coordinate to a simple fraction when that keeps the equations satisfied
// (double roots converge slowly, so try a nearby simple fraction and keep it only if it solves exactly)
function polish(F, x) {
  const exact = (v) => v.every((e) => Number.isFinite(e) && Math.abs(e) < 1e-12);
  const near0 = (v) => Math.abs(v) < 0.05;
  const frac = (v) => { const f = toFrac(v, 1000, 1e-3 * Math.max(1, Math.abs(v))); return f ? f[0] / f[1] : v; };
  // all coordinates at once (two rational unknowns usually need snapping together)
  const y = x.map((v) => (near0(v) && exact(F(x.map((w) => (w === v ? 0 : w)))) ? 0 : frac(v)));
  if (exact(F(y))) return y;
  // coordinate by coordinate, for mixed rational / irrational roots and spurious near-zero roots
  const z = x.slice();
  for (let i = 0; i < z.length; i++) {
    for (const c of [near0(z[i]) ? 0 : null, frac(z[i])]) {
      if (c === null || c === z[i]) continue;
      const t = z.slice(); t[i] = c;
      if (exact(F(t))) { z[i] = c; break; }
    }
  }
  return z;
}
function startsFor(u) {
  const given = u.lo !== '' || u.hi !== '';
  const lo = num(u.lo, -12), hi = num(u.hi, 12);
  const pts = [lo, hi, (lo + hi) / 2, lo + (hi - lo) * 0.2, lo + (hi - lo) * 0.8, 0.5, 1.5, -0.7, 2.5, -3].filter((v) => v >= lo && v <= hi);
  if (!given) pts.push(-200, -40, 40, 200);
  return [...new Set(pts)];
}

export function solveEq(M0) {
  const M = M0.engine === 'eq' && M0.unknowns ? M0 : normalizeEq(M0);
  const out = { flags: [], solutions: [], misses: [], answer: null, alt: [], metrics: {} };
  const B = buildEq(M);
  out.model = B;
  if (B.errs) { out.flags.push(['bad', '식에 오류가 있어 계산하지 못했습니다.']); return out; }
  const t0 = performance.now();
  try {
    const real = B.unk.filter((u) => u.dom === 'R');
    const disc = B.unk.filter((u) => u.dom !== 'R');
    const lists = disc.map((u) => { const v = domainValues(u); if (!v.length || v.some((x) => !Number.isFinite(x))) throw new Error(`‘${u.name}’의 값이나 범위를 확인하세요`); return v; });
    const total = lists.reduce((a, l) => a * l.length, 1);
    if (total > 400000) throw new Error(`정수·유리수 미지수 조합이 ${total.toLocaleString()}개입니다. 범위를 줄이세요`);
    const eqs = B.conds.flatMap((c) => c.residuals);
    if (real.length && eqs.length < real.length) throw new Error(`실수 미지수 ${real.length}개를 정하려면 등식(==) 조건이 ${real.length}개 이상 필요합니다. 부족하면 정수·유리수로 바꿔 탐색하세요`);
    const starts = (() => {
      const per = real.map(startsFor);
      let acc = [[]];
      for (const p of per) acc = acc.flatMap((a) => p.map((v) => [...a, v]));
      return acc.slice(0, 600);
    })();
    const seen = new Set();
    const consider = (vals) => {
      // keys use rounded values (many starts land on one root); evaluation keeps the exact ones
      const key = B.names.map((n) => String(+loose(vals[n]).toPrecision(8))).join('|');
      if (seen.has(key)) return;
      seen.add(key);
      const s = B.env(vals);
      const fails = B.conds.filter((c) => !B.safe(c.test, s));
      const value = loose(B.safe(B.target, s));
      if (!fails.length) out.solutions.push({ vals, value });
      else if (!Number.isFinite(value)) return;
      else if (fails.length === 1 && Number.isFinite(value)) out.misses.push({ vals, value, cond: fails[0].i });
    };
    const idx = new Array(disc.length).fill(0);
    for (let c = 0; c < Math.max(1, total); c++) {
      const base = {};
      disc.forEach((u, i) => { base[u.name] = lists[i][idx[i]]; });
      if (real.length) {
        const F = (x) => { const v = { ...base }; real.forEach((u, i) => { v[u.name] = x[i]; }); const s = B.env(v); return eqs.map((r) => B.safe(r, s)); };
        for (const x0 of starts) {
          const x = gaussNewton(F, x0);
          if (!x) continue;
          const y = polish(F, x);
          const v = { ...base }; real.forEach((u, i) => { v[u.name] = y[i]; });
          consider(v);
        }
      } else consider(base);
      for (let i = disc.length - 1; i >= 0; i--) { if (++idx[i] < lists[i].length) break; idx[i] = 0; }
      if (performance.now() - t0 > 9000) { out.flags.push(['warn', '계산이 9초를 넘어 중간에 멈췄습니다. 범위를 줄이세요.']); break; }
      if (out.solutions.length > 5000) break;
    }
    aggregateEq(M, out, B);
  } catch (e) { out.flags.push(['bad', e.message]); }
  out.metrics.count = out.solutions.length;
  out.metrics.distinct = out.values ? out.values.length : 0;
  return out;
}

function aggregateEq(M, out, B) {
  const sols = out.solutions;
  if (!sols.length) { out.flags.push(['bad', '조건을 모두 만족하는 경우가 없습니다. 조건이나 미지수 범위를 확인하세요.']); return; }
  let vals = sols.map((s) => s.value).filter(Number.isFinite);
  if (M.distinct !== 'sequence') vals = [...new Map(vals.map((v) => [String(+v.toPrecision(8)), v])).values()];
  vals.sort((a, b) => a - b);
  out.values = vals;
  const n = vals.length;
  const sum = (a) => snap(a.reduce((x, y) => x + y, 0));
  const alt = [];
  const ask = M.ask || 'value';
  if (ask === 'value') {
    out.answer = vals[0];
    if (n > 1) out.flags.push(['warn', `대상의 값이 ${n}개입니다(${vals.slice(0, 6).map((v) => +v.toPrecision(6)).join(', ')}). 조건을 더하거나 묻는 것을 바꾸세요.`]);
  } else if (ask === 'sum') { out.answer = sum(vals); vals.forEach((v) => alt.push([snap(out.answer - v), `${+v.toPrecision(6)}을(를) 빠뜨림`])); }
  else if (ask === 'product') { out.answer = snap(vals.reduce((a, b) => a * b, 1)); vals.filter((v) => v).forEach((v) => alt.push([snap(out.answer / v), '값 하나를 빠뜨림'])); }
  else if (ask === 'sumsq') { out.answer = sum(vals.map((v) => v * v)); alt.push([sum(vals), '제곱하지 않음']); }
  else if (ask === 'max') { out.answer = vals[n - 1]; vals.slice(0, -1).reverse().forEach((v, i) => alt.push([v, `${i + 2}번째로 큰 값`])); }
  else if (ask === 'min') { out.answer = vals[0]; vals.slice(1).forEach((v, i) => alt.push([v, `${i + 2}번째로 작은 값`])); }
  else if (ask === 'maxPlusMin') { out.answer = snap(vals[n - 1] + vals[0]); alt.push([vals[n - 1], '최댓값만'], [vals[0], '최솟값만']); }
  else if (ask === 'count') { out.answer = n; alt.push([n - 1, '하나 빠뜨림'], [n + 1, '하나 더 셈'], [n + 2, '둘 더 셈']); }
  // near misses: cases that break exactly one condition give natural wrong answers
  // one distractor per dropped condition: answer the question over (solutions + cases failing only that condition)
  const label = (i) => `(${'가나다라마바사'[i] || i + 1}) 조건을 빠뜨림`;
  const byCond = new Map();
  for (const m of out.misses) {
    if (!byCond.has(m.cond)) byCond.set(m.cond, new Map());
    byCond.get(m.cond).set(String(+m.value.toPrecision(8)), m.value);
  }
  for (const [ci, mv] of byCond) {
    const extra = [...mv.values()];
    const wide = [...new Map([...vals, ...extra].map((v) => [String(+v.toPrecision(8)), v])).values()].sort((a, b) => a - b);
    let v = null;
    if (ask === 'value') v = extra.sort((a, b) => Math.abs(a - out.answer) - Math.abs(b - out.answer))[0];
    else if (ask === 'sum') v = sum(wide);
    else if (ask === 'max') v = wide[wide.length - 1];
    else if (ask === 'min') v = wide[0];
    else if (ask === 'count') v = wide.length;
    else if (ask === 'maxPlusMin') v = snap(wide[0] + wide[wide.length - 1]);
    else if (ask === 'product') v = snap(wide.reduce((a, b) => a * b, 1));
    if (v != null && Number.isFinite(v)) alt.unshift([v, label(ci)]);
  }
  // off-by-one in the target's integers, e.g. S(10) → S(9), S(11)
  if (['value', 'max', 'min'].includes(ask) && M.target) {
    const s0 = sols[0];
    const re = /\d+/g;
    let mm;
    const src = M.target;
    while ((mm = re.exec(src))) {
      for (const d of [-1, 1]) {
        const alt2 = src.slice(0, mm.index) + (+mm[0] + d) + src.slice(mm.index + mm[0].length);
        try {
          const f = compile(parse(alt2, { funcs: B.defNames }), B.names, { userFns: B.defNames });
          const v = B.safe(f, B.env(s0.vals));
          if (Number.isFinite(v)) alt.push([v, `${mm[0]}을(를) ${+mm[0] + d}(으)로 착각`]);
        } catch { /* ignore */ }
      }
    }
  }
  if (out.answer != null) alt.push([-out.answer, '부호 실수']);
  // keep distractors in the same "kind" of number as the answer (no 146.969 next to 60)
  const kind = (v) => (/[.]/.test(niceText(v)) ? 2 : /√/.test(niceText(v)) ? 1 : 0);
  const a = out.answer;
  // same kind of number as the answer, and within a believable size (no 20009 next to 48)
  const believable = (v) => !Number.isFinite(a) || a === 0 || (Math.abs(v) <= 5 * Math.abs(a) + 10 && Math.abs(v) >= Math.abs(a) / 5 - 10);
  out.alt = alt.map(([v, w]) => [loose(v), w]).filter(([v]) => Number.isFinite(v) && kind(v) <= Math.max(1, kind(a)) && believable(v));
}
