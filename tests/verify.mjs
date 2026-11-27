// Re-solve every past item that has an encoded recurrence and compare with the official answer.
// usage: npm run verify
import { readFileSync } from 'node:fs';
import { solve, parseNum, fmt } from '../src/engine/seq.js';
import { normalizeState } from '../src/engine/state.js';
import { near } from '../src/engine/expr.js';

const items = JSON.parse(readFileSync(new URL('../src/data/items.json', import.meta.url), 'utf8'));
const CIRC = '①②③④⑤';
let pass = 0, fail = 0, skip = 0;
for (const it of items.filter((i) => i.rec)) {
  let expected = null;
  if (typeof it.answer === 'number') expected = it.answer;
  else if (CIRC.includes(it.answer) && it.choices) expected = parseNum(it.choices[CIRC.indexOf(it.answer)]);
  if (it.rec.partial) { skip++; console.log(`SKIP ${it.id}  (${it.rec.note})`); continue; }
  const st = normalizeState(it.rec);
  const t0 = Date.now();
  const r = solve(st);
  const ms = Date.now() - t0;
  const got = r.answer;
  if (expected == null) { skip++; console.log(`SKIP ${it.id}  (no comparable answer)  engine=${fmt(got)}`); continue; }
  const ok = got != null && near(got, expected);
  ok ? pass++ : fail++;
  const flags = r.flags.filter((f) => f[0] === 'bad').map((f) => f[1]).join(' / ');
  console.log(`${ok ? 'PASS' : 'FAIL'} ${it.id.padEnd(18)} expected=${fmt(expected).padEnd(8)} engine=${fmt(got).padEnd(8)} n=${r.metrics?.count ?? '-'} ${ms}ms ${flags}`);
}
console.log(`\n${pass} pass, ${fail} fail, ${skip} skipped`);
process.exitCode = fail ? 1 : 0;
