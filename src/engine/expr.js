// Small expression language for recurrences and conditions.
// Parsed to an AST (no eval), compiled to closures, and printed as TeX.

const FUNCS = new Set(['abs', 'sqrt', 'floor', 'ceil', 'min', 'max', 'log', 'ln', 'log2', 'round', 'pow', 'isq', 'a', 'S', 't',
  'sum', 'prod', 'cnt', 'exists', 'forall', 'if', 'fact', 'num', 'den']);
// forms whose first argument is a bound variable: sum(k, 1, n, body)
export const BINDERS = new Set(['sum', 'prod', 'cnt', 'exists', 'forall']);
const CONSTS = { pi: Math.PI };
export const EPS = 1e-9;

export function snap(v) {
  if (!Number.isFinite(v)) return v;
  const r = Math.round(v);
  return Math.abs(v - r) <= EPS * Math.max(1, Math.abs(v)) ? r : v;
}
export const near = (l, r) => Math.abs(l - r) <= EPS * Math.max(1, Math.abs(l), Math.abs(r));

// ---------- tokenizer
function tokenize(src) {
  const s = String(src).replace(/×/g, '*').replace(/÷/g, '/').replace(/≤/g, '<=').replace(/≥/g, '>=').replace(/≠/g, '!=');
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const num = /^\d+(\.\d+)?(e[-+]?\d+)?/i.exec(s.slice(i));
    if (num) { out.push({ t: 'num', v: parseFloat(num[0]) }); i += num[0].length; continue; }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
    if (id) { out.push({ t: 'id', v: id[0] }); i += id[0].length; continue; }
    const two = s.slice(i, i + 2);
    if (['**', '<=', '>=', '==', '!=', '&&', '||'].includes(two)) { out.push({ t: 'op', v: two === '**' ? '^' : two }); i += 2; continue; }
    if ('+-*/%^()<>!,='.includes(c)) { out.push({ t: 'op', v: c === '=' ? '==' : c }); i++; continue; }
    throw new Error(`쓸 수 없는 기호: ${c}`);
  }
  return out;
}

// ---------- Pratt parser
const BP = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '<=': 4, '>': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6, '^': 8 };

export function parse(src, { funcs = [] } = {}) {
  const toks = tokenize(src);
  if (!toks.length) throw new Error('식이 비어 있습니다');
  const callable = new Set(funcs);
  let pos = 0;
  const peek = () => toks[pos];
  const next = () => toks[pos++];
  const expect = (v) => { const t = next(); if (!t || t.v !== v) throw new Error(`'${v}'가 필요합니다`); };

  function nud(tok) {
    if (!tok) throw new Error('식이 끝났습니다');
    if (tok.t === 'num') return { t: 'num', v: tok.v };
    if (tok.t === 'id') {
      const name = tok.v;
      const isFn = callable.has(name) || (FUNCS.has(name) && !['a', 'S', 't'].includes(name));
      if (isFn && peek() && peek().v === '(') {
        next();
        const args = [];
        if (peek() && peek().v !== ')') {
          args.push(expr(0));
          while (peek() && peek().v === ',') { next(); args.push(expr(0)); }
        }
        expect(')');
        return { t: 'call', name, args };
      }
      if (name in CONSTS) return { t: 'num', v: CONSTS[name], name };
      return { t: 'var', name };
    }
    if (tok.v === '(') { const e = expr(0); expect(')'); return { t: 'paren', x: e }; }
    if (tok.v === '-') return { t: 'un', op: '-', x: expr(7) };
    if (tok.v === '+') return expr(7);
    if (tok.v === '!') return { t: 'un', op: '!', x: expr(7) };
    throw new Error(`예상하지 못한 '${tok.v}'`);
  }
  function expr(rbp) {
    let left = nud(next());
    for (;;) {
      const tok = peek();
      if (!tok) break;
      // implicit multiplication: 2a, 2(n+1), (a)(b)
      if ((tok.t === 'num' || tok.t === 'id' || tok.v === '(') && 6 > rbp) {
        const right = expr(6);
        left = { t: 'bin', op: '*', l: left, r: right, implicit: true };
        continue;
      }
      if (tok.t !== 'op' || !(tok.v in BP)) break;
      const bp = BP[tok.v];
      if (bp <= rbp) break;
      next();
      const right = expr(tok.v === '^' ? bp - 1 : bp);
      left = { t: 'bin', op: tok.v, l: left, r: right };
    }
    return left;
  }
  const ast = expr(0);
  if (pos < toks.length) throw new Error(`해석하지 못한 부분: ${toks.slice(pos).map((t) => t.v).join('')}`);
  return ast;
}

// ---------- compile to closure over a scope object
const LOOP_MAX = 200000;
export function compile(ast, allowedVars, opts = {}) {
  const allowed = new Set(allowedVars);
  const userFns = new Set(opts.userFns || []);
  // sum / prod / cnt / exists / forall with a bound variable; body sees a child scope
  function binder(n) {
    const [v, loN, hiN, bodyN] = n.args;
    if (!v || v.t !== 'var' || n.args.length !== 4) throw new Error(`${n.name}(변수, 시작, 끝, 식) 꼴로 쓰세요`);
    const lo = c(loN), hi = c(hiN);
    const had = allowed.has(v.name);
    allowed.add(v.name);
    const body = c(bodyN);
    if (!had) allowed.delete(v.name);
    const k = v.name;
    const range = (s) => {
      const L = Math.ceil(snap(lo(s))), H = Math.floor(snap(hi(s)));
      if (H - L > LOOP_MAX) throw new Error('반복 범위가 너무 큽니다');
      return [L, H];
    };
    switch (n.name) {
      case 'sum': return (s) => { const [L, H] = range(s); const ch = Object.create(s); let acc = 0; for (let i = L; i <= H; i++) { ch[k] = i; acc += body(ch); } return snap(acc); };
      case 'prod': return (s) => { const [L, H] = range(s); const ch = Object.create(s); let acc = 1; for (let i = L; i <= H; i++) { ch[k] = i; acc *= body(ch); } return snap(acc); };
      case 'cnt': return (s) => { const [L, H] = range(s); const ch = Object.create(s); let acc = 0; for (let i = L; i <= H; i++) { ch[k] = i; if (body(ch)) acc++; } return acc; };
      case 'exists': return (s) => { const [L, H] = range(s); const ch = Object.create(s); for (let i = L; i <= H; i++) { ch[k] = i; if (body(ch)) return true; } return false; };
      case 'forall': return (s) => { const [L, H] = range(s); const ch = Object.create(s); for (let i = L; i <= H; i++) { ch[k] = i; if (!body(ch)) return false; } return true; };
    }
    throw new Error('알 수 없는 반복');
  }
  function c(n) {
    switch (n.t) {
      case 'num': return () => n.v;
      case 'paren': return c(n.x);
      case 'var': {
        if (!allowed.has(n.name)) throw new Error(`쓸 수 없는 이름: ${n.name}`);
        const k = n.name;
        return (s) => s[k];
      }
      case 'un': {
        const x = c(n.x);
        return n.op === '-' ? (s) => -x(s) : (s) => !x(s);
      }
      case 'call': {
        if (BINDERS.has(n.name) && !userFns.has(n.name)) return binder(n);
        if (userFns.has(n.name)) {
          const args = n.args.map(c), nm = n.name;
          if (args.length === 1) { const [f0] = args; return (s) => s.__f[nm](f0(s)); }
          return (s) => s.__f[nm](...args.map((f) => f(s)));
        }
        const args = n.args.map(c);
        const [f0, f1] = args;
        switch (n.name) {
          case 'if': { const f2 = args[2]; return (s) => (f0(s) ? f1(s) : f2(s)); }
          case 'fact': return (s) => { let r = 1; for (let i = 2; i <= Math.round(f0(s)); i++) r *= i; return r; };
          case 'num': return (s) => { const f = toFrac(f0(s), 100000); return f ? Math.abs(f[0]) : NaN; };
          case 'den': return (s) => { const f = toFrac(f0(s), 100000); return f ? f[1] : NaN; };
          case 'abs': return (s) => Math.abs(f0(s));
          case 'sqrt': return (s) => snap(Math.sqrt(f0(s)));
          case 'floor': return (s) => Math.floor(snap(f0(s)));
          case 'ceil': return (s) => Math.ceil(snap(f0(s)));
          case 'round': return (s) => Math.round(f0(s));
          case 'min': return (s) => Math.min(...args.map((f) => f(s)));
          case 'max': return (s) => Math.max(...args.map((f) => f(s)));
          case 'log': return (s) => snap(Math.log10(f0(s)));
          case 'ln': return (s) => Math.log(f0(s));
          case 'log2': return (s) => snap(Math.log2(f0(s)));
          case 'pow': return (s) => snap(Math.pow(f0(s), f1(s)));
          case 'isq': return (s) => { const v = snap(f0(s)); const r = Math.round(Math.sqrt(v)); return v >= 1 && r * r === v; };
          case 'a': return (s) => s.a_(Math.round(f0(s)));
          case 'S': return (s) => s.S_(Math.round(f0(s)));
          case 't': return (s) => s.t_(snap(f0(s)));
        }
        throw new Error(`알 수 없는 함수: ${n.name}`);
      }
      case 'bin': {
        const l = c(n.l), r = c(n.r);
        switch (n.op) {
          case '+': return (s) => snap(l(s) + r(s));
          case '-': return (s) => snap(l(s) - r(s));
          case '*': return (s) => snap(l(s) * r(s));
          case '/': return (s) => snap(l(s) / r(s));
          case '%': return (s) => { const a = snap(l(s)), b = snap(r(s)); return a % b; };
          case '^': return (s) => snap(Math.pow(l(s), r(s)));
          case '==': return (s) => near(l(s), r(s));
          case '!=': return (s) => !near(l(s), r(s));
          case '<': return (s) => { const a = l(s), b = r(s); return a < b && !near(a, b); };
          case '>': return (s) => { const a = l(s), b = r(s); return a > b && !near(a, b); };
          case '<=': return (s) => { const a = l(s), b = r(s); return a < b || near(a, b); };
          case '>=': return (s) => { const a = l(s), b = r(s); return a > b || near(a, b); };
          case '&&': return (s) => !!(l(s) && r(s));
          case '||': return (s) => !!(l(s) || r(s));
        }
      }
    }
    throw new Error('해석할 수 없는 식');
  }
  return c(ast);
}

export function compileSrc(src, vars, funcs = [], userFns = []) {
  return compile(parse(src, { funcs: [...funcs, ...userFns] }), vars, { userFns });
}

// ---------- numbers to TeX
export function toFrac(x, maxDen = 2000, tol = 1e-9) {
  if (!Number.isFinite(x)) return null;
  const sign = x < 0 ? -1 : 1; x = Math.abs(x);
  let h1 = 1, h0 = 0, k1 = 0, k0 = 1, b = x;
  for (let i = 0; i < 40; i++) {
    const a = Math.floor(b);
    const h2 = a * h1 + h0, k2 = a * k1 + k0;
    if (k2 > maxDen) break;
    h0 = h1; h1 = h2; k0 = k1; k1 = k2;
    if (Math.abs(x - h1 / k1) < tol) return [sign * h1, k1];
    b = 1 / (b - a);
    if (!Number.isFinite(b)) break;
  }
  return k1 && Math.abs(x - h1 / k1) < tol ? [sign * h1, k1] : null;
}
export function numTex(v) {
  if (Number.isInteger(v)) return String(v);
  const f = toFrac(v);
  if (f) return (f[0] < 0 ? '-' : '') + `\\frac{${Math.abs(f[0])}}{${f[1]}}`;
  const s = surd(v);
  if (s) {
    const [sg, p, m, q] = s;
    const top = `${p === 1 ? '' : p}\\sqrt{${m}}`;
    return (sg < 0 ? '-' : '') + (q === 1 ? top : `\\frac{${top}}{${q}}`);
  }
  return String(+v.toPrecision(6));
}

// v = sign * p * sqrt(m) / q with m square-free, when v^2 is a simple fraction
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
export function surd(v) {
  if (!Number.isFinite(v) || v === 0) return null;
  const f = toFrac(v * v, 10000);
  if (!f || f[0] <= 0) return null;
  const [num, den] = f;
  let inner = num * den, out = 1;
  if (inner > 1e9) return null;
  for (let k = 2; k * k <= inner; k++) while (inner % (k * k) === 0) { inner /= k * k; out *= k; }
  if (inner === 1) return null;
  const g = gcd(out, den);
  return [v < 0 ? -1 : 1, out / g, inner, den / g];
}
// plain-text exact form: 3/4, 3√3, √3/2
export function niceText(v) {
  if (!Number.isFinite(v)) return String(v);
  if (Math.abs(v - Math.round(v)) < 1e-9) return String(Math.round(v));
  const f = toFrac(v);
  if (f) return `${f[0]}/${f[1]}`;
  const s = surd(v);
  if (s) { const [sg, p, m, q] = s; return `${sg < 0 ? '−' : ''}${p === 1 ? '' : p}√${m}${q === 1 ? '' : `/${q}`}`; }
  return String(+v.toPrecision(6));
}

// ---------- TeX printer
const PREC = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '<=': 4, '>': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 9, '%': 6, '^': 8 };
const REL = { '==': '=', '!=': '\\ne', '<': '<', '<=': '\\le', '>': '>', '>=': '\\ge' };

export function toTex(ast, ctx = {}) {
  const v = (name) => {
    if (ctx.varTex && name in ctx.varTex) return ctx.varTex[name];
    if (ctx.eq) {
      const m = /^([A-Za-z])(\d+)$/.exec(name);
      return m ? `${m[1]}_{${m[2]}}` : name;
    }
    if (name === 'a') return ctx.order === 2 ? 'a_{n+1}' : 'a_n';
    if (name === 'b') return 'a_n';
    if (name === 'p') return ctx.param || 'k';
    if (name === 'x') return 'a_1';
    if (name === 'y') return 'a_2';
    return name;
  };
  const seqs = new Set(ctx.seqs || []);
  const prec = (n) => (n.t === 'bin' ? PREC[n.op] : n.t === 'un' ? 7 : 10);
  const startsWithVar = (n) => {
    while (n.t === 'bin' && n.op !== '+' && n.op !== '-') n = n.l;
    return n.t === 'var' || n.t === 'call' || n.t === 'paren';
  };
  function wrap(n, minPrec) {
    const s = p(n);
    return prec(n) < minPrec ? `\\left(${s}\\right)` : s;
  }
  function p(n) {
    switch (n.t) {
      case 'num': return n.name === 'pi' ? '\\pi' : numTex(n.v);
      case 'var': return v(n.name);
      case 'paren': return `\\left(${p(n.x)}\\right)`;
      case 'un': return n.op === '-' ? `-${wrap(n.x, 6)}` : `\\lnot ${wrap(n.x, 7)}`;
      case 'call': {
        if (BINDERS.has(n.name) && !seqs.has(n.name)) {
          const [bv, lo, hi, body] = n.args;
          const k = p(bv), L = p(lo), H = p(hi);
          switch (n.name) {
            case 'sum': return `\\sum_{${k}=${L}}^{${H}} ${wrap(body, 6)}`;
            case 'prod': return `\\prod_{${k}=${L}}^{${H}} ${wrap(body, 6)}`;
            case 'cnt': return `n\\left(\\left\\{${k}\\,\\middle|\\,${p(body)},\\ ${L}\\le ${k}\\le ${H}\\right\\}\\right)`;
            case 'exists': return `${p(body)}\\text{인 자연수 }${k}\\text{가 존재한다}`;
            case 'forall': return `\\text{모든 자연수 }${k}\\text{에 대하여 }${p(body)}`;
          }
        }
        const a = n.args.map(p);
        if (seqs.has(n.name)) return a.length === 1 ? `${n.name}_{${a[0]}}` : `${n.name}\\left(${a.join(', ')}\\right)`;
        switch (n.name) {
          case 'if': return `\\begin{cases} ${a[1]} & \\left(${a[0]}\\right) \\\\ ${a[2]} & (\\text{그 외}) \\end{cases}`;
          case 'fact': return `${wrap(n.args[0], 9)}!`;
          case 'abs': return `\\left|${a[0]}\\right|`;
          case 'sqrt': return `\\sqrt{${a[0]}}`;
          case 'floor': return `\\left\\lfloor ${a[0]}\\right\\rfloor`;
          case 'ceil': return `\\left\\lceil ${a[0]}\\right\\rceil`;
          case 'log': return `\\log ${wrap(n.args[0], 9)}`;
          case 'ln': return `\\ln ${wrap(n.args[0], 9)}`;
          case 'log2': return `\\log_2 ${wrap(n.args[0], 9)}`;
          case 'pow': return `${wrap(n.args[0], 9)}^{${a[1]}}`;
          case 'a': case 't': return `a_{${a[0]}}`;
          case 'S': return `S_{${a[0]}}`;
          case 'isq': return `\\sqrt{${a[0]}}\\text{이 자연수}`;
          default: return ['min', 'max'].includes(n.name) ? `\\${n.name}\\left(${a.join(', ')}\\right)` : `${n.name}(${a.join(', ')})`;
        }
      }
      case 'bin': {
        const op = n.op;
        if (op === '/') { const un = (x) => (x.t === 'paren' ? x.x : x); return `\\frac{${p(un(n.l))}}{${p(un(n.r))}}`; }
        if (op === '^') return `${wrap(n.l, 9)}^{${p(n.r)}}`;
        if (op === '*') {
          const L = wrap(n.l, 6), R = wrap(n.r, 7);
          const numLike = n.l.t === 'un' && n.l.op === '-' && n.l.x.t === 'num';
          const juxt = (n.l.t === 'num' || numLike || n.l.t === 'var' || n.l.t === 'call' || (n.l.t === 'bin' && (n.l.op === '/' || n.l.op === '^'))) && startsWithVar(n.r);
          if (n.l.t === 'num' && n.l.v === 1 && juxt) return R;
          if (n.l.t === 'un' && n.l.x.t === 'num' && n.l.x.v === 1 && startsWithVar(n.r)) return `-${R}`;
          return juxt ? `${L}${R}` : `${L}\\times ${R}`;
        }
        if (op === '+' || op === '-') {
          const R = op === '-' ? wrap(n.r, 6) : wrap(n.r, 5);
          return `${wrap(n.l, 5)}${op}${R}`;
        }
        if (op === '%') return `${wrap(n.l, 6)}\\bmod ${wrap(n.r, 7)}`;
        if (op in REL) return `${wrap(n.l, 5)} ${REL[op]} ${wrap(n.r, 5)}`;
        if (op === '&&') return `${p(n.l)},\\ ${p(n.r)}`;
        if (op === '||') return `${p(n.l)}\\text{ 또는 }${p(n.r)}`;
      }
    }
    return '';
  }
  return p(ast);
}

export function srcToTex(src, ctx, funcs = ['a', 'S', 't']) {
  try { return toTex(parse(src, { funcs }), ctx); } catch { return String(src); }
}

// ---------- TeX → 한글(HWP) 수식 스크립트 (best effort)
export function texToHwp(t) {
  let s = t;
  s = s.replace(/\\begin\{cases\}/g, 'cases{').replace(/\\end\{cases\}/g, '}').replace(/\\\\/g, ' # ');
  for (let i = 0; i < 8; i++) s = s.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '{$1} over {$2}');
  s = s.replace(/\\text\{([^{}]*)\}/g, '"$1"');
  s = s.replace(/\\sum_\{([^{}]*)\}\^\{([^{}]*)\}/g, 'sum _{$1} ^{$2}');
  s = s.replace(/\\left\|/g, 'LEFT | ').replace(/\\right\|/g, ' RIGHT |');
  s = s.replace(/\\left\(/g, 'LEFT ( ').replace(/\\right\)/g, ' RIGHT )');
  s = s.replace(/\\le\b/g, '<=').replace(/\\ge\b/g, '>=').replace(/\\ne\b/g, '!=').replace(/\\times/g, ' times ').replace(/\\sqrt\{([^{}]*)\}/g, 'sqrt {$1}');
  s = s.replace(/\\log_2/g, 'log _{2}').replace(/\\log/g, 'log').replace(/\\cdots/g, 'cdots');
  s = s.replace(/\\\{/g, 'LEFT lbrace ').replace(/\\\}/g, ' RIGHT rbrace').replace(/\\,|\\ /g, '~');
  s = s.replace(/_\{([^{}]*)\}/g, ' _{$1}').replace(/\^\{([^{}]*)\}/g, ' ^{$1}').replace(/_([A-Za-z0-9])/g, ' _$1');
  return s.replace(/\s+/g, ' ').trim();
}
