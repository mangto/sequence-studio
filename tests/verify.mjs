// Re-solve every past item with the workshop engines and compare with the official answer.
// usage: npm run verify   (add --quiet to print only failures)
import { readFileSync } from 'node:fs';
import { solve, parseNum, fmt } from '../src/engine/seq.js';
import { normalizeState } from '../src/engine/state.js';
import { solveEq, normalizeEq } from '../src/engine/model.js';
import { near } from '../src/engine/expr.js';
import { MODELS } from '../src/data/models.js';

const quiet = process.argv.includes('--quiet');
const items = JSON.parse(readFileSync(new URL('../src/data/items.json', import.meta.url), 'utf8'));
const CIRC = '①②③④⑤';
let pass = 0, fail = 0, skip = 0, missing = 0;
for (const it of items) {
  const model = MODELS[it.id];
  if (!it.rec && !model) { missing++; console.log(`MISSING ${it.id}`); continue; }
  const choices = it.choices || model?.ch?.map(String);
  let expected = null;
  if (typeof it.answer === 'number') expected = it.answer;
  else if (CIRC.includes(it.answer) && choices) expected = parseNum(choices[CIRC.indexOf(it.answer)]);
  if (it.rec?.partial && !model) { skip++; if (!quiet) console.log(`SKIP ${it.id}  (${it.rec.note})`); continue; }
  const t0 = Date.now();
  const useRec = it.rec && !it.rec.partial;
  const r = useRec ? solve(normalizeState(it.rec)) : solveEq(normalizeEq(model));
  const ms = Date.now() - t0;
  const got = r.answer;
  if (expected == null) { skip++; console.log(`SKIP ${it.id}  (정답과 비교할 선지 값 없음) engine=${fmt(got)}`); continue; }
  const ok = got != null && near(got, expected);
  ok ? pass++ : fail++;
  const flags = r.flags.filter((f) => f[0] !== 'info').map((f) => f[1]).join(' / ');
  if (!ok || !quiet) console.log(`${ok ? 'PASS' : 'FAIL'} ${it.id.padEnd(18)} ${useRec ? 'rec' : 'eq '} expected=${fmt(expected).padEnd(8)} engine=${fmt(got).padEnd(8)} n=${r.metrics?.count ?? '-'} ${ms}ms ${ok ? '' : flags}`);
}
console.log(`\n${pass} pass, ${fail} fail, ${skip} skipped, ${missing} without a model (of ${items.length})`);
process.exitCode = fail || missing ? 1 : 0;
