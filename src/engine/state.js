// Fill a partial recurrence record (from the dataset or a preset) into a full workshop state.
export function normalizeState(rec = {}, extra = {}) {
  const st = {
    mode: 'cond', order: 1, domain: 'nat', init: null, param: null, a1: null, paramSym: 'k', withA1: false, given: null, step2: '',
    pieces: [], cond: { kind: 'ak', k: 5, c: '1', cexpr: '', ctex: '', cK: 8, c2: '' },
    ask: 'sum', target: '', distinct: 'value', m: 10,
    lo: '1', hi: '1000', step: '', lo2: '', hi2: '',
    a1Graph: '', N: 16, log: false, inText: false,
    qno: 15, qpts: '4', qfmt: 'mc', title: '',
    ...JSON.parse(JSON.stringify(rec)), ...extra,
  };
  st.cond = { kind: 'ak', k: 5, c: '1', cexpr: '', ctex: '', cK: 8, c2: '', ...(rec.cond || {}) };
  st.pieces = (rec.pieces || [{ kind: 'always', expr: 'a+1' }]).map((p) => ({ kind: 'always', k: '', expr: 'a', tex: '', cexpr: '', ctex: '', ...p }));
  if (st.cond.kind === 'fixed' && !['am', 'Sm', 'value', 'countWhere', 'firstWhere'].includes(st.ask)) st.ask = 'am';
  if (st.cond.kind !== 'fixed' && ['am', 'Sm', 'value', 'countWhere', 'firstWhere'].includes(st.ask)) st.ask = 'sum';
  if (st.target === undefined || st.target === null) st.target = '';
  if (!st.a1Graph) st.a1Graph = st.cond.kind === 'fixed' ? String(st.cond.c) : String(st.lo ?? '1');
  return st;
}
