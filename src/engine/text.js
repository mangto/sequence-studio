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
  return finishSa(st, segs);
}

function finishSa(st, segs) {
  if (st.qfmt === 'sa') {
    const last = segs[segs.length - 1];
    if (last && last[0] === 't') last[1] = last[1].replace(/은\?$/, '을 구하시오.').replace(/는\?$/, '를 구하시오.');
  }
  return segs;
}

export function segmentsToLatex(segs, pts, choices) {
  const one = ([k, v]) => {
    if (k === 't') return v;
    if (k === 'm') return `$${v}$`;
    if (k === 'd') return `\n\\[ ${v} \\]\n`;
    if (k === 'br') return '\\\\\n';
    if (k === 'blank') return `\\fbox{(${v})}`;
    if (k === 'box') return `\n\\begin{center}\\fbox{\\parbox{0.9\\linewidth}{${v.map((line) => line.map(one).join('')).join('\\\\\n')}}}\\end{center}\n`;
    return '';
  };
  let s = '\\item ' + segs.map(one).join('');
  s += ` [${pts}점]`;
  if (choices) s += '\n\n' + choices.map((c, i) => `${'①②③④⑤'[i]}~$${numTex(c.v)}$`).join(' \\qquad ');
  return s;
}
export { texToHwp };

// ---------- rich text: plain text with $inline$, $$display$$, [가] blanks and line breaks
export function richSegments(text) {
  const out = [];
  const src = String(text || '');
  const boxed = (m) => m.replace(/\[(가|나|다|라|마)\]/g, (_, l) => `\\boxed{\\,(\\text{${l}})\\,}`);
  const re = /\$\$([\s\S]+?)\$\$|\$([^$]+)\$|\[(가|나|다|라|마)\]|\n/g;
  let last = 0, m;
  while ((m = re.exec(src))) {
    if (m.index > last) out.push(['t', src.slice(last, m.index)]);
    if (m[1] !== undefined) out.push(['d', boxed(m[1])]);
    else if (m[2] !== undefined) out.push(['m', boxed(m[2])]);
    else if (m[3] !== undefined) out.push(['blank', m[3]]);
    else out.push(['br', '']);
    last = re.lastIndex;
  }
  if (last < src.length) out.push(['t', src.slice(last)]);
  return out;
}

// ---------- 조건식 모델 problem text
// simple conditions that read better folded into the opening phrase
const ABSORB = {
  'a1>0': '모든 항이 양수', 'r>0': '공비가 양수', 'd>0': '공차가 양수',
  'd!=0': '공차가 0이 아님', 'r!=0': '공비가 0이 아님', 'a1!=0': '첫째항이 0이 아님',
};
// ["첫째항이 2", "공차가 0이 아님"] -> "첫째항이 2이고 공차가 0이 아닌 "
function joinFacts(list) {
  if (!list.length) return '';
  const lastForm = (f) => (f.endsWith('아님') ? f.slice(0, -2) + '아닌' : f.endsWith('$') ? `${f}인` : `${f}인`);
  const midForm = (f) => (f.endsWith('아님') ? f.slice(0, -2) + '아니고' : `${f}이고`);
  return list.map((f, i) => (i === list.length - 1 ? lastForm(f) : midForm(f))).join(' ') + ' ';
}
function texNum(s) { const v = parseNum(s); return Number.isFinite(v) ? numTex(v) : String(s); }

export function eqSegments(M) {
  const segs = [];
  const T = (t) => segs.push(['t', t]);
  const defNames = M.defs.map((d) => d.name).filter(Boolean);
  // sequences print as a_n; other functions (f, g in 빈칸 추론) keep f(n)
  const ctx = { eq: true, seqs: defNames.filter((n) => /^[abcdSTAB]$/.test(n)) };
  const tex = (src) => srcToTex(src, ctx, defNames);
  const key = (e) => String(e).replace(/\s+/g, '');
  const isTpl = M.template === 'ap' || M.template === 'gp';
  const absorbed = isTpl ? M.conds.filter((c) => !c.tex && ABSORB[key(c.expr)]) : [];
  const shown = M.conds.filter((c) => !c.hide && String(c.expr).trim() && !absorbed.includes(c));
  const uses = (s) => [...shown.map((c) => c.expr + c.tex), M.target].some((x) => String(x).includes(s));

  if (M.template === 'blank') {
    segs.push(...richSegments(M.intro || '다음은 일반항 $a_n$을 구하는 과정이다.'));
    segs.push(['box', [M.derivation ? richSegments(M.derivation) : [['t', '(빈칸이 들어간 풀이 과정을 ‘문제 문장’ 단계의 풀이 과정 칸에 적으세요.)']]]]);
    if (M.outro) segs.push(...richSegments(M.outro));
    else {
      const labels = M.blanks.map((b) => `(${b.label})`).join(', ');
      const fnDefs = new Set(M.defs.filter((d) => d.arg).map((d) => d.name));
      const names = M.blanks.map((b, i) => (fnDefs.has(b.def) ? `${b.def}(n)` : 'pqrst'[i]));
      T(`위의 ${labels}에 알맞은 것을 각각 `);
      names.forEach((n, i) => { segs.push(['m', n]); if (i < names.length - 1) T(', '); });
      T(names.length && names[names.length - 1].endsWith(')') ? '이라 할 때, ' : '라 할 때, ');
      segs.push(['m', M.targetTex || tex(M.target)]);
      T('의 값은?');
    }
    return finishSa(M, segs);
  }

  // opening sentence
  if (M.intro) segs.push(...richSegments(M.intro), ['t', ' ']);
  else if (isTpl) {
    const u = Object.fromEntries(M.unknowns.map((x) => [x.name, x]));
    const kind = M.template === 'ap' ? '등차' : '등비';
    const step = M.template === 'ap' ? 'd' : 'r', word = M.template === 'ap' ? '공차' : '공비';
    const list = [];
    if (u.a1?.dom === 'fix') list.push(`첫째항이 $${texNum(u.a1.value)}$`);
    if (u[step]?.dom === 'fix') list.push(`${word}가 $${texNum(u[step].value)}$`);
    else if (u[step]?.dom === 'N') list.push(`${word}가 자연수`);
    list.push(...absorbed.map((c) => ABSORB[key(c.expr)]));
    const facts = joinFacts(list);
    if (uses('S(')) segs.push(...richSegments(`${facts}${kind}수열 $\\{a_n\\}$의 첫째항부터 제$n$항까지의 합을 $S_n$이라 하자.`), ['t', ' ']);
    else segs.push(...richSegments(`${facts}${kind}수열 $\\{a_n\\}$에 대하여`));
  } else if (M.template === 'sn') {
    const S = M.defs.find((d) => d.name === 'S');
    segs.push(...richSegments(`수열 $\\{a_n\\}$의 첫째항부터 제$n$항까지의 합 $S_n$이 $S_n=${S ? srcToTex(S.expr, ctx, defNames) : ''}$일 때,`), ['t', ' ']);
  } else if (M.template === 'sum') {
    segs.push(...richSegments(shown.some((c) => /b_/.test(c.tex)) ? '두 수열 $\\{a_n\\}$, $\\{b_n\\}$에 대하여' : '수열 $\\{a_n\\}$에 대하여'));
  } else segs.push(...richSegments('수열 $\\{a_n\\}$이 다음 조건을 만족시킨다.'));

  // conditions: one display line, or a (가)(나) box when there are several or they are wordy
  const cTex = (c) => c.tex || tex(c.expr);
  const long = shown.some((c) => /\\text/.test(cTex(c)) || cTex(c).length > 70);
  if (shown.length && (M.box || shown.length >= 3 || long)) {
    segs.push(['box', shown.map((c, i) => [['t', shown.length > 1 ? `(${'가나다라마바사'[i]}) ` : ''], ['m', cTex(c)]])]);
  } else if (shown.length) segs.push(['d', shown.map(cTex).join(',\\quad ')]);

  // question
  if (M.outro) segs.push(...richSegments(M.outro));
  else {
    if (shown.length) T(segs[segs.length - 1][0] === 'box' ? '위 조건을 만족시킬 때, ' : '일 때, ');
    const Tt = M.targetTex || tex(M.target);
    const unk = M.unknowns.find((x) => x.name === key(M.target));
    const kindWord = unk ? ({ N: '자연수 ', Z: '정수 ' }[unk.dom] || '') : '';
    const P = {
      value: [['m', Tt], ['t', '의 값은?']],
      sum: [['t', `모든 ${kindWord}`], ['m', Tt], ['t', '의 값의 합은?']],
      product: [['t', `모든 ${kindWord}`], ['m', Tt], ['t', '의 값의 곱은?']],
      sumsq: [['t', '서로 다른 모든 '], ['m', Tt], ['t', '에 대하여 '], ['m', `${Tt}^2`], ['t', '의 값의 합은?']],
      max: [['m', Tt], ['t', '의 최댓값은?']], min: [['m', Tt], ['t', '의 최솟값은?']],
      maxPlusMin: [['m', Tt], ['t', '의 최댓값과 최솟값의 합은?']],
      count: [['m', Tt], ['t', '의 개수는?']],
    }[M.ask] || [['m', Tt], ['t', '의 값은?']];
    segs.push(...P);
  }
  return finishSa(M, segs);
}
