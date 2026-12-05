// Deterministic level generator. From a seed it fills a shape with props,
// plays the pile down to nothing to find crates that can clear it, and lines
// those crates up in columns so that at least one tap order works.

import { Board } from './board.js';
import { PROP_IDS } from './config.js';
import { SHAPES } from './shapes.js';

const SIDES = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
  [0, 1, 0],
];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted(items, weightOf, rng) {
  let total = 0;
  for (const item of items) total += weightOf(item);
  let roll = rng() * total;
  for (const item of items) {
    roll -= weightOf(item);
    if (roll <= 0) return item;
  }
  return items[items.length - 1];
}

function shuffled(items, rng) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// How many layers of props lie between each cell and the outside: 0 for the
// cells that have a side or the top free.
function depths(shape, cells) {
  const { w, h, d } = shape;
  const grid = new Int32Array(w * h * d).fill(-1);
  const at = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= w || y >= h || z >= d ? -1 : grid[(y * d + z) * w + x]);
  cells.forEach((c, i) => (grid[(c.y * d + c.z) * w + c.x] = i));
  const depth = new Int16Array(cells.length).fill(-1);
  let ring = [];
  cells.forEach((c, i) => {
    if (SIDES.some(([dx, dy, dz]) => at(c.x + dx, c.y + dy, c.z + dz) < 0)) {
      depth[i] = 0;
      ring.push(i);
    }
  });
  while (ring.length) {
    const next = [];
    for (const i of ring) {
      const c = cells[i];
      for (const [dx, dy, dz] of [...SIDES, [0, -1, 0]]) {
        const j = at(c.x + dx, c.y + dy, c.z + dz);
        if (j >= 0 && depth[j] < 0) {
          depth[j] = depth[i] + 1;
          next.push(j);
        }
      }
    }
    ring = next;
  }
  return depth;
}

// Gives every cell of a group a kind. A few of the cells are picked as the
// middles of patches, each with a kind, and every cell takes the kind of the
// patch nearest to it. Patches are wider than tall, like layers of a cake.
function fillPatches(group, weights, patch, rng) {
  const kinds = Object.keys(weights);
  if (kinds.length === 1) {
    for (const cell of group) cell.kind = kinds[0];
    return;
  }
  const count = Math.max(kinds.length, Math.round(group.length / patch));
  const total = kinds.reduce((sum, k) => sum + weights[k], 0);
  const bag = [];
  for (const kind of kinds) {
    const share = Math.max(1, Math.round((weights[kind] / total) * count));
    for (let i = 0; i < share; i++) bag.push(kind);
  }
  const mixed = shuffled(bag, rng);
  const middles = shuffled(group, rng)
    .slice(0, Math.min(mixed.length, group.length))
    .map((cell, i) => ({ cell, kind: mixed[i] }));
  for (const cell of group) {
    let best = null;
    let bestDist = Infinity;
    for (const middle of middles) {
      const dist = (cell.x - middle.cell.x) ** 2 + (cell.z - middle.cell.z) ** 2 + ((cell.y - middle.cell.y) * 1.6) ** 2;
      if (dist < bestDist) {
        bestDist = dist;
        best = middle;
      }
    }
    cell.kind = best.kind;
  }
}

// Fills the cells of a shape with props, zone by zone and ring by ring.
function dress(shape, rng) {
  const cells = shape.cells();
  const depth = depths(shape, cells);
  const groups = new Map();
  cells.forEach((cell, i) => {
    const rings = shape.zones[cell.zone];
    let index = 0;
    let from = 0; // depth at which this ring starts
    while (index < rings.length - 1 && depth[i] >= from + (rings[index].thick ?? 1)) {
      from += rings[index].thick ?? 1;
      index++;
    }
    const ring = rings[index];
    const key = `${cell.zone}:${index}`;
    if (!groups.has(key)) groups.set(key, { ring, cells: [], outside: [] });
    groups.get(key).cells.push(cell);
    if (index === 0 && depth[i] === 0) groups.get(key).outside.push(cell);
  });
  for (const { ring, cells: group, outside } of groups.values()) {
    fillPatches(group, ring.kinds, ring.patch ?? 5, rng);
    // A few props of another kind dotted over the outside of the ring.
    for (const [kind, share] of Object.entries(ring.dots ?? {})) {
      const count = Math.round(outside.length * share);
      for (const cell of shuffled(outside, rng).slice(0, count)) cell.kind = kind;
    }
  }
  return cells;
}

// A crate size between min and max that does not leave a rest too small to
// fill another crate.
function crateSize(rest, min, max, rng) {
  if (rest <= max) return rest;
  let amount = min + Math.floor(rng() * (max - min + 1));
  if (rest - amount < min) amount = rest - min;
  return amount;
}

// Plays the pile down to nothing, one crate at a time, and returns the crates
// in the order they were sent. Most crates are sent when all their props are
// on the outside, so they fill and leave at once. `hold` is how often one is
// sent early and has to wait, and `park` how many may wait at the same time.
// A kind with no crate left to send is never on the outside (a crate waiting
// for it would have taken it), so there is always a crate that can be sent.
function clearPlan(level, spec, rng) {
  const board = new Board({ ...level, columns: [] });
  const [min, max] = spec.crate ?? [6, 14];
  const park = spec.park ?? 1;
  const hold = spec.hold ?? 0;
  const rest = level.kinds.map((_, kind) => level.props.filter((p) => p.kind === kind).length);
  const crates = [];
  while (board.propsLeft > 0) {
    const open = board.openCounts();
    const kinds = level.kinds.map((_, k) => k).filter((k) => open[k] > 0);
    const early = board.slotsUsed() < park && rng() < hold;
    let kind;
    let amount;
    if (early) {
      // Sent before its props are out: best a kind that is still buried.
      const short = level.kinds.map((_, k) => k).filter((k) => rest[k] > 0 && open[k] < Math.min(min, rest[k]));
      kind = short.length ? short[Math.floor(rng() * short.length)] : pickWeighted(kinds, (k) => Math.sqrt(open[k]), rng);
      amount = crateSize(rest[kind], min, max, rng);
    } else {
      // This one has to fill at once: best a kind with a whole crate on show.
      const ready = kinds.filter((k) => open[k] >= Math.min(min, rest[k]));
      kind = ready.length ? pickWeighted(ready, (k) => Math.sqrt(open[k]), rng) : pickWeighted(kinds, (k) => open[k], rng);
      amount = Math.min(crateSize(rest[kind], min, max, rng), open[kind]);
      if (rest[kind] - amount < min && rest[kind] <= open[kind]) amount = rest[kind];
    }
    rest[kind] -= amount;
    crates.push({ kind, amount });
    board.place(kind, amount);
  }
  return crates;
}

// Deals the crates to the columns in the order of the plan. `mix` then swaps
// that share of them with one up to `reach` places later, so the queue is not
// a plain read-out of the solution and some crates have to wait.
function deal(plan, cols, mix, reach, rng) {
  const sequence = plan.map((crate) => ({ ...crate }));
  const swaps = Math.round(mix * sequence.length);
  for (let n = 0; n < swaps; n++) {
    const i = Math.floor(rng() * sequence.length);
    const j = Math.min(sequence.length - 1, i + 1 + Math.floor(rng() * reach));
    [sequence[i], sequence[j]] = [sequence[j], sequence[i]];
  }
  const columns = Array.from({ length: cols }, () => []);
  sequence.forEach((crate, i) => columns[i % cols].push(crate));
  return columns;
}

// spec: { seed, shape, cols, slots?, crate?: [min, max], park?, hold?, mix?, reach? }
export function generateLevel(spec) {
  const rng = mulberry32(spec.seed * 7919 + 101);
  const shape = SHAPES[spec.shape];
  const cells = dress(shape, rng);
  const kinds = PROP_IDS.filter((id) => cells.some((cell) => cell.kind === id));
  const level = {
    id: spec.id,
    name: spec.name,
    title: shape.title,
    w: shape.w,
    h: shape.h,
    d: shape.d,
    slots: spec.slots,
    kinds,
    props: cells.map((cell) => ({ x: cell.x, y: cell.y, z: cell.z, kind: kinds.indexOf(cell.kind) })),
  };
  const plan = clearPlan(level, spec, rng);
  return { ...level, columns: deal(plan, spec.cols, spec.mix ?? 0, spec.reach ?? 2, rng), plan };
}
