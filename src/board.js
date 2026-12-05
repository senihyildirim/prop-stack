// Game rules, with no rendering. A Board holds the pile of props on its voxel
// grid, the crate columns and the tray slots. Everything a tap causes is
// decided here at once; the scene only plays the result back as animation.
//
// Cells are (x, y, z) with y = 0 the layer standing on the plate.

import { SLOTS } from './config.js';

// The faces a prop can leave through: the four sides and the top.
const OPEN = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
  [0, 1, 0],
];
const NEAR = [...OPEN, [0, -1, 0]];

export class Board {
  // level: { w, h, d, slots?, kinds: [name], props: [{ x, y, z, kind }],
  //          columns: [[{ kind, amount }, ...], ...] } with kind an index into kinds.
  constructor(level) {
    this.level = level;
    this.w = level.w;
    this.h = level.h;
    this.d = level.d;
    this.kinds = level.kinds;
    this.slotCount = level.slots ?? SLOTS;

    const n = level.props.length;
    this.count = n;
    this.kind = Uint8Array.from(level.props, (p) => p.kind);
    this.x = Int8Array.from(level.props, (p) => p.x);
    this.z = Int8Array.from(level.props, (p) => p.z);
    this.y = Int8Array.from(level.props, (p) => p.y); // changes when a piece of the pile drops
    // How far from the middle of the pile each prop stands, for picking the outermost.
    const cx = (this.w - 1) / 2;
    const cz = (this.d - 1) / 2;
    this.far = Float32Array.from(level.props, (p) => (p.x - cx) ** 2 + (p.z - cz) ** 2);
    this.gone = new Uint8Array(n);
    this.grid = new Int16Array(this.w * this.h * this.d).fill(-1);
    for (let i = 0; i < n; i++) this.grid[this.cell(this.x[i], this.y[i], this.z[i])] = i;
    this.propsLeft = n;
    this.hash = 0; // identifies which props are gone

    let crateId = 0;
    this.columns = level.columns.map((column, col) => column.map((c) => ({ id: crateId++, col, kind: c.kind, amount: c.amount })));
    this.crates = this.columns.flat();
    this.left = this.crates.map((c) => c.amount); // props each crate still has room for
    this.seq = this.crates.map(() => 0); // when each crate reached the tray
    this.front = new Uint8Array(this.columns.length); // index of the next crate of each column
    this.slots = new Int16Array(this.slotCount).fill(-1); // crate id per slot
    this.taps = 0;
    this.state = 'playing'; // 'playing' | 'won' | 'lost'
  }

  clone() {
    const copy = Object.create(Board.prototype);
    Object.assign(copy, this);
    copy.y = this.y.slice();
    copy.gone = this.gone.slice();
    copy.grid = this.grid.slice();
    copy.left = this.left.slice();
    copy.seq = this.seq.slice();
    copy.front = this.front.slice();
    copy.slots = this.slots.slice();
    return copy;
  }

  // Identifies a position for the solver.
  key() {
    const tray = [];
    for (const id of this.slots) if (id >= 0) tray.push(`${id}:${this.left[id]}`);
    return `${this.front.join(',')}|${tray.sort().join(',')}|${this.hash}`;
  }

  // ------------------------------------------------------------------ pile --

  cell(x, y, z) {
    return (y * this.d + z) * this.w + x;
  }

  // The prop in a cell, or -1 when the cell is empty or outside the grid.
  at(x, y, z) {
    if (x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.h || z >= this.d) return -1;
    return this.grid[(y * this.d + z) * this.w + x];
  }

  // A prop is on the outside when one of its sides or its top is free.
  isOpen(i) {
    const x = this.x[i];
    const y = this.y[i];
    const z = this.z[i];
    for (const [dx, dy, dz] of OPEN) if (this.at(x + dx, y + dy, z + dz) < 0) return true;
    return false;
  }

  // Per kind, the props a crate could take right now, the ones it takes first
  // in front: the highest, then the furthest out.
  openByKind() {
    const lists = this.kinds.map(() => []);
    for (let i = 0; i < this.count; i++) if (!this.gone[i] && this.isOpen(i)) lists[this.kind[i]].push(i);
    const { y, far } = this;
    for (const list of lists) list.sort((a, b) => y[b] - y[a] || far[b] - far[a] || a - b);
    return lists;
  }

  // How many props of each kind are on the outside.
  openCounts() {
    const counts = new Array(this.kinds.length).fill(0);
    for (let i = 0; i < this.count; i++) if (!this.gone[i] && this.isOpen(i)) counts[this.kind[i]]++;
    return counts;
  }

  // Parts of the pile left hanging in the air drop, as rigid pieces, until
  // they rest on the plate or on the rest of the pile. Returns
  // [{ prop, rows }] for the props that moved.
  settle() {
    if (this.propsLeft === 0) return [];
    const { w, d, h, grid, x, y, z, count } = this;
    let fell = null;
    for (;;) {
      // Everything joined, face to face, to a prop standing on the plate holds.
      const mark = new Uint8Array(count);
      const stack = [];
      let held = 0;
      for (let at = 0; at < w * d; at++) {
        const id = grid[at];
        if (id >= 0) {
          mark[id] = 1;
          stack.push(id);
        }
      }
      while (stack.length) {
        const i = stack.pop();
        held++;
        for (const [dx, dy, dz] of NEAR) {
          const id = this.at(x[i] + dx, y[i] + dy, z[i] + dz);
          if (id >= 0 && !mark[id]) {
            mark[id] = 1;
            stack.push(id);
          }
        }
      }
      if (held === this.propsLeft) break;

      // The lowest hanging piece drops first; the loop then looks again.
      let start = -1;
      for (let i = 0; i < count; i++) if (!this.gone[i] && !mark[i] && (start < 0 || y[i] < y[start])) start = i;
      const piece = [];
      mark[start] = 2;
      stack.push(start);
      while (stack.length) {
        const i = stack.pop();
        piece.push(i);
        for (const [dx, dy, dz] of NEAR) {
          const id = this.at(x[i] + dx, y[i] + dy, z[i] + dz);
          if (id >= 0 && !mark[id]) {
            mark[id] = 2;
            stack.push(id);
          }
        }
      }
      let drop = h;
      for (const i of piece) {
        let below = y[i] - 1;
        let gap = 0;
        while (below >= 0 && grid[this.cell(x[i], below, z[i])] < 0) {
          below--;
          gap++;
        }
        // Another part of the same piece under this one does not stop it.
        if (below >= 0 && mark[grid[this.cell(x[i], below, z[i])]] === 2) continue;
        drop = Math.min(drop, gap);
      }
      for (const i of piece) grid[this.cell(x[i], y[i], z[i])] = -1;
      for (const i of piece) {
        y[i] -= drop;
        grid[this.cell(x[i], y[i], z[i])] = i;
      }
      fell ??= new Map();
      for (const i of piece) fell.set(i, (fell.get(i) ?? 0) + drop);
    }
    return fell ? Array.from(fell, ([prop, rows]) => ({ prop, rows })) : [];
  }

  take(i) {
    this.gone[i] = 1;
    this.grid[this.cell(this.x[i], this.y[i], this.z[i])] = -1;
    this.propsLeft--;
    this.hash = (this.hash ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0;
  }

  // ---------------------------------------------------------------- crates --

  frontCrate(col) {
    return this.columns[col][this.front[col]] ?? null;
  }

  freeSlot() {
    return this.slots.indexOf(-1);
  }

  slotsUsed() {
    let used = 0;
    for (const id of this.slots) if (id >= 0) used++;
    return used;
  }

  // Columns that can be tapped right now.
  moves() {
    if (this.state !== 'playing' || this.freeSlot() < 0) return [];
    const out = [];
    for (let c = 0; c < this.columns.length; c++) if (this.frontCrate(c)) out.push(c);
    return out;
  }

  // One round: every crate in the tray, the one that came first in front,
  // takes as many props of its kind as are on the outside and fit in it. What
  // that uncovers is for the next round. Returns null when no crate found a prop.
  round(record) {
    const waiting = [];
    for (let slot = 0; slot < this.slotCount; slot++) {
      const id = this.slots[slot];
      if (id >= 0) waiting.push({ id, slot });
    }
    if (!waiting.length) return null;
    waiting.sort((a, b) => this.seq[a.id] - this.seq[b.id]);

    const open = this.openByKind();
    const used = new Array(this.kinds.length).fill(0);
    const takes = [];
    for (const { id, slot } of waiting) {
      const kind = this.crates[id].kind;
      const n = Math.min(this.left[id], open[kind].length - used[kind]);
      if (n <= 0) continue;
      takes.push({ crate: id, slot, props: open[kind].slice(used[kind], used[kind] + n) });
      used[kind] += n;
    }
    if (!takes.length) return null;

    const leaves = [];
    for (const t of takes) {
      for (const i of t.props) this.take(i);
      this.left[t.crate] -= t.props.length;
      if (this.left[t.crate] === 0) {
        this.slots[t.slot] = -1;
        leaves.push({ crate: t.crate, slot: t.slot });
      }
    }
    const falls = this.settle();
    return record ? { takes, leaves, falls } : true;
  }

  // ------------------------------------------------------------------- tap --

  // Sends the front crate of a column to the tray and lets every crate there
  // collect. Returns null when the tap does nothing, { ok: false } when the
  // tray is full, and otherwise { ok: true, crate, slot, rounds, state } where
  // each round is { takes: [{ crate, slot, props: [id] }], leaves: [{ crate,
  // slot }], falls: [{ prop, rows }] }.
  tap(col, record = true) {
    if (this.state !== 'playing') return null;
    const crate = this.frontCrate(col);
    if (!crate) return null;
    const slot = this.freeSlot();
    if (slot < 0) return { ok: false, crate: crate.id };

    this.front[col]++;
    this.slots[slot] = crate.id;
    this.seq[crate.id] = ++this.taps;
    const rounds = [];
    for (;;) {
      const round = this.round(record);
      if (!round) break;
      if (record) rounds.push(round);
    }

    // Stuck: every slot holds a crate that cannot find its prop.
    const queued = this.columns.some((column, c) => this.front[c] < column.length);
    if (this.propsLeft === 0) this.state = 'won';
    else if (this.freeSlot() < 0 || !queued) this.state = 'lost';
    return { ok: true, crate: crate.id, slot, rounds, state: this.state };
  }

  // Level generator only: puts a new crate straight into a free slot.
  place(kind, amount) {
    const id = this.crates.length;
    this.crates.push({ id, col: -1, kind, amount });
    this.left.push(amount);
    this.seq.push(++this.taps);
    this.slots[this.freeSlot()] = id;
    while (this.round(false));
  }
}
