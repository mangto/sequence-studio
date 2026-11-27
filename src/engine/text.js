// Problem text in the KICE register, built as segments of plain text, inline math and display math.
import { srcToTex, numTex, texToHwp } from './expr.js';
import { parseNum, defaultTarget, initExprs, NEEDS_K, givenOf } from './seq.js';

// particle after a number as read aloud (영 일 이 삼 사 오 육 칠 팔 구)
export function josa(x, afterCons, afterVowel) {
  let s = String(x).trim();
  const fr = s.match(/^-?(\d+)\s*\/\s*\d+$/);
  if (fr) s = fr[1];
  const last = s.slice(-1);
  const cons = { 0: 1, 1: 1, 2: 0, 3: 1, 4: 0, 5: 0, 6: 1, 7: 1, 8: 1, 9: 0 };
  if (last in cons) return cons[last] ? afterCons : afterVowel;
  if (/[a-zA-Z}]$/.test(s)) return afterCons;
  return afterCons;
}

const ctxOf = (st) => ({ order: st.mode === 'index' ? 1 : st.order || 1, param: st.paramSym || 'k' });

export function condTex(pc, st) {
  const ctx = ctxOf(st);
  const lhs = ctx.order === 2 ? 'a_{n+1}' : 'a_n';
  const k = NEEDS_K.has(pc.kind) ? numTexSrc(pc.k) : '';
  switch (pc.kind) {
    case 'odd': return `${lhs}\\text{이 홀수인 경우}`;
    case 'even': return `${lhs}\\text{이 짝수인 경우}`;
    case 'ge': return `${lhs} \\ge ${k}`;
    case 'gt': return `${lhs} > ${k}`;
    case 'le': return `${lhs} \\le ${k}`;
    case 'lt': return `${lhs} < ${k}`;
    case 'mod': return `${lhs}\\text{이 }${k}\\text{의 배수인 경우}`;
    case 'notmod': return `${lhs}\\text{이 }${k}\\text{의 배수가 아닌 경우}`;
    case 'nle': return `n \\le ${k}`;
    case 'nge': return `n \\ge ${k}`;
    case 'nodd': return 'n\\text{이 홀수인 경우}';
    case 'neven': return 'n\\text{이 짝수인 경우}';
    case 'always': return '';
    case 'custom': return pc.ctex || srcToTex(pc.cexpr, ctx);
  }
  return '';
}
function numTexSrc(s) {
  const v = parseNum(s);
  return Number.isFinite(v) ? numTex(v) : String(s);
}
export const pieceTex = (pc, st) => pc.tex || srcToTex(pc.expr, ctxOf(st), ['t']);

export function recTex(st) {
  const ctx = ctxOf(st);
  const pcs = st.pieces || [];
  if (st.mode === 'index') {
    const lines = pcs.map((pc) => {
      const c = pc.ctex || srcToTex(pc.cexpr, ctx);
      return c.includes('=') ? c : `${c} = ${pieceTex(pc, st)}`;
    });
    return `\\begin{aligned} ${lines.join(' \\\\ ')} \\end{aligned}`;
  }
  const lhs = ctx.order === 2 ? 'a_{n+2}' : 'a_{n+1}';
  if (st.mode === 'choice') {
    return pcs.map((pc) => `\\left(${lhs}-\\left(${pieceTex(pc, st)}\\right)\\right)`).join('') + ' = 0';
  }
  if (pcs.length === 1 && pcs[0].kind === 'always') return `${lhs} = ${pieceTex(pcs[0], st)}`;
  const rows = pcs.map((pc) => `${pieceTex(pc, st)} & \\left(${condTex(pc, st)}\\right)`);
  return `${lhs} = \\begin{cases} ${rows.join(' \\\\ ')} \\end{cases}`;
}

function condPhrase(st) {
  const c = st.cond;
  const cv = numTexSrc(c.c);
  const j = (x) => josa(x, '이', '가') + ' 되도록 하는 ';
  if (c.kind === 'ak') return [['m', `a_{${c.k}} = ${cv}`], ['t', j(c.c)]];
  if (c.kind === 'ak2') return [['m', `a_{${c.k}} + a_{${+c.k + 1}} = ${cv}`], ['t', j(c.c)]];
  if (c.kind === 'Sk') return [['m', `\\sum_{n=1}^{${c.k}} a_n = ${cv}`], ['t', j(c.c)]];
  const tex = c.ctex || srcToTex(c.cexpr, ctxOf(st), ['a', 'S']);
  return [['m', tex], ['t', /\d$/.test(tex) ? j(tex.slice(-1)) : '을 만족시키는 ']];
}

function targetTex(st) {
  const tg = st.target || defaultTarget(st);
  if (tg === 'p') return st.paramSym || 'k';
  if (tg === 'a(1)') return 'a_1';
  return srcToTex(tg, ctxOf(st), ['a', 'S']);
}

function askPhrase(st, single) {
  const T = targetTex(st);
  const plain = !st.target || st.target === 'a(1)' || st.target === 'p';
  // "모든 k에 대하여 |a_1|+|a_2|의 최댓값은?"
  const perK = st.param && st.target && st.target !== 'p' && !['am', 'Sm', 'value', 'countWhere', 'firstWhere'].includes(st.ask);
  const body = askBody(st, single, T, plain, perK);
  return perK ? [['t', '모든 '], ['m', st.paramSym || 'k'], ['t', '에 대하여 '], ...body] : body;
}
function askBody(st, single, T, plain, perK) {
  switch (st.ask) {
    case 'sum': return (single && !plain) || perK ? [['m', T], ['t', single ? '의 값은?' : '의 값의 합은?']] : [['t', '모든 '], ['m', T], ['t', '의 값의 합은?']];
    case 'product': return [['t', '모든 '], ['m', T], ['t', '의 값의 곱은?']];
    case 'sumsq': return [['t', '서로 다른 모든 '], ['m', T], ['t', '에 대하여 '], ['m', `${T}^2`], ['t', '의 값의 합은?']];
    case 'max': return [['m', T], ['t', '의 최댓값은?']];
    case 'min': return [['m', T], ['t', '의 최솟값은?']];
    case 'maxPlusMin': return [['m', T], ['t', '의 최댓값과 최솟값의 합은?']];
    case 'count': return [['m', T], ['t', '의 개수는?']];
    case 'am': return [['m', `a_{${st.m}}`], ['t', '의 값은?']];
    case 'Sm': return [['m', `\\sum_{n=1}^{${st.m}} a_n`], ['t', '의 값은?']];
    case 'value': return [['m', srcToTex(st.target || `a(${st.m})`, ctxOf(st), ['a', 'S'])], ['t', '의 값은?']];
    case 'countWhere': {
      const P = srcToTex(st.target || 'x>0', ctxOf(st)).replace(/a_1/g, 'a_k');
      return [['m', P], ['t', '를 만족시키는 '], ['m', String(st.m)], ['t', ' 이하의 자연수 '], ['m', 'k'], ['t', '의 개수는?']];
    }
    case 'firstWhere': {
      const P = srcToTex(st.target || 'x>0', ctxOf(st)).replace(/a_1/g, 'a_k');
      return [['m', P], ['t', '인 자연수 '], ['m', 'k'], ['t', '의 최솟값은?']];
    }
  }
  return [];
}

export function problemSegments(st, info = {}) {
  const segs = [];
  const T = (t) => segs.push(['t', t]), M = (t) => segs.push(['m', t]), D = (t) => segs.push(['d', t]);
  const fixed = st.cond.kind === 'fixed';
  const dom = st.domain === 'nat' ? '모든 항이 자연수인 ' : st.domain === 'int' ? '모든 항이 정수인 ' : '';
  const P = st.paramSym || 'k';
  const inits = initExprs(st);
  const initTex = inits.map((e, i) => `a_${i + 1} = ${fixed && !st.param ? srcToTex(String(e).replace(/\bx\b/g, String(st.cond.c)), ctxOf(st)) : srcToTex(e, ctxOf(st))}`);
  const g = givenOf(st);
  const givenTex = g ? [`a_{${g.k}} = ${numTex(g.v)}`] : [];

  if (st.param) {
    const lo = parseNum(st.lo);
    T(Number.isInteger(lo) && lo >= 1 && !(parseNum(st.step) < 1) ? '자연수 ' : lo > 0 ? '양수 ' : '실수 ');
    M(P); T('에 대하여 ');
    T(`다음 조건을 만족시키는 ${dom}수열 `); M('\\{a_n\\}'); T('이 있다. ');
    const facts = [...(st.withA1 ? [] : initTex), ...givenTex];
    if (facts.length) { M(facts.join(',\\ ')); T('이고, '); }
    T('모든 자연수 '); M('n'); T('에 대하여');
    D(recTex(st));
    T('이다. ');
  } else if (st.mode === 'index') {
    T(`${dom}수열 `); M('\\{a_n\\}'); T('이 다음 조건을 만족시킨다.');
    D(recTex(st));
    T(fixed ? '를 만족시킨다. ' : '를 만족시킬 때, ');
  } else if (fixed || st.init || givenTex.length) {
    T(`${dom}수열 `); M('\\{a_n\\}'); T('은 ');
    M([...(fixed || st.init ? initTex : []), ...givenTex].join(',\\ ')); T('이고, 모든 자연수 '); M('n'); T('에 대하여');
    D(recTex(st));
    T(fixed ? '를 만족시킨다. ' : '를 만족시킬 때, ');
  } else {
    if (st.inText) { M(`${numTexSrc(st.lo)} \\le a_1 \\le ${numTexSrc(st.hi)}`); T('인 '); }
    T(`${dom}수열 `); M('\\{a_n\\}'); T('이 모든 자연수 '); M('n'); T('에 대하여');
    D(recTex(st));
    T('를 만족시킬 때, ');
  }
  if (!fixed) segs.push(...condPhrase(st));
  segs.push(...askPhrase(st, info.single));
  if (st.qfmt === 'sa') {
    const last = segs[segs.length - 1];
    if (last && last[0] === 't') last[1] = last[1].replace(/은\?$/, '을 구하시오.').replace(/는\?$/, '를 구하시오.');
  }
  return segs;
}

export function segmentsToLatex(segs, pts, choices) {
  let s = '\\item ';
  for (const [k, v] of segs) s += k === 't' ? v : k === 'm' ? `$${v}$` : `\n\\[ ${v} \\]\n`;
  s += ` [${pts}점]`;
  if (choices) s += '\n\n' + choices.map((c, i) => `${'①②③④⑤'[i]}~$${numTex(c.v)}$`).join(' \\qquad ');
  return s;
}
export { texToHwp };
