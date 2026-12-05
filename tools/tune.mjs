// Level tuning helper:
//   node tools/tune.mjs [easy|medium|hard|all] [seedCount] [specOverridesJson] [show|sum]
// For each seed it prints the size of the level, the fewest slots it can be
// won with, and how often simple bots win it. Seeds in src/levels.js were
// picked here. "show" also lists the props of each kind and the crate
// columns; "sum" prints only the totals.

import { generateLevel, mulberry32 } from '../src/generator.js';
import { LEVEL_SPECS } from '../src/levels.js';
import { bots, greedyWins, minSlots, winRate } from '../src/sim.js';

const which = process.argv[2];
const seedCount = Number(process.argv[3] ?? 20);
const overrides = JSON.parse(process.argv[4] ?? '{}');
const mode = process.argv[5] ?? '';
const pct = (v) => `${Math.round(v * 100)}%`.padStart(4);

function show(level) {
  const totals = level.kinds.map((name, kind) => `${name} ${level.props.filter((p) => p.kind === kind).length}`);
  console.log('   ' + totals.join(', '));
  for (const column of level.columns) console.log('   ' + column.map((c) => `${level.kinds[c.kind]}:${c.amount}`).join(' '));
}

for (const base of LEVEL_SPECS) {
  if (which && which !== 'all' && base.id !== which) continue;
  const spec = { ...base, ...overrides };
  console.log(`\n== ${spec.id}  ${spec.shape}  cols=${spec.cols}  crate=${spec.crate}  park=${spec.park} hold=${spec.hold} mix=${spec.mix} reach=${spec.reach}  (current seed ${base.seed})`);
  if (mode !== 'sum') console.log('seed  props crates kinds small  minSlots | random match  fill greedy');
  const tally = {};
  const sums = { random: 0, match: 0, fill: 0 };
  let made = 0;
  for (let seed = 1; seed <= seedCount; seed++) {
    const level = generateLevel({ ...spec, seed });
    const rng = mulberry32(seed);
    const crates = level.columns.flat();
    const least = minSlots(level, 3000);
    const r = winRate(level, bots.random, rng, 60);
    const m = winRate(level, bots.match, rng, 60);
    const f = winRate(level, bots.fill, rng, 60);
    tally[least] = (tally[least] ?? 0) + 1;
    sums.random += r;
    sums.match += m;
    sums.fill += f;
    made++;
    if (mode === 'sum') continue;
    console.log(
      String(seed).padStart(4),
      String(level.props.length).padStart(6),
      String(crates.length).padStart(6),
      String(level.kinds.length).padStart(5),
      String(Math.min(...crates.map((c) => c.amount))).padStart(5),
      String(least).padStart(9),
      '|',
      pct(r).padStart(6),
      pct(m).padStart(5),
      pct(f).padStart(5),
      greedyWins(level) ? '  wins' : '  loses',
    );
    if (mode === 'show') show(level);
  }
  console.log(`minSlots ${JSON.stringify(tally)}  random ${pct(sums.random / made)}  match ${pct(sums.match / made)}  fill ${pct(sums.fill / made)}`);
}
