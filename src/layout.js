// Where everything sits in the world for one board. The pile stands on a
// plate whose top is y = 0 and turns about the y axis. The tray hangs under it
// and the crate columns under that, both a little in front of the middle of
// the pile. x runs right, y up, z toward the player.

import { CRATE_H } from './config.js';

const PILE_WIDTH = 5.3; // the widest a pile is drawn
const PILE_HEIGHT = 4.4; // and the tallest
const SLOT_PITCH = 1.25;
const ROW_PITCH = 1.3;
const DROP = 0.37; // how far a step toward the player moves a thing down the screen (tan of the camera pitch)

export const QUEUE_SCALE = 1.08; // crates in the columns are a little bigger than in the tray

export function makeLayout(board) {
  const span = Math.max(board.w, board.d);
  const cell = Math.min(PILE_WIDTH / span, PILE_HEIGHT / board.h);
  const radius = (span * cell) / 2;
  const plate = radius * 1.05 + 0.15;
  const height = board.h * cell;
  const cols = board.columns.length;
  const slots = board.slotCount;
  const front = 0.9;

  // The front edge of the plate hangs below y = 0 on screen; the tray starts under it.
  const padHeight = CRATE_H + 0.22;
  const slotY = -(plate - front + 0.45) * DROP - 0.34 - padHeight;
  const rowY = (row) => slotY - 0.42 - CRATE_H * QUEUE_SCALE - row * ROW_PITCH;
  const rows = Math.max(1, ...board.columns.map((c) => c.length));
  const colPitch = Math.min(2, (slots * SLOT_PITCH - 0.4) / Math.max(1, cols));

  return {
    w: board.w,
    h: board.h,
    d: board.d,
    cell,
    radius,
    plate,
    height,
    cols,
    slots,
    rows,
    front,
    padHeight,
    slotPitch: SLOT_PITCH,
    slotY,
    halfWidth: (slots * SLOT_PITCH) / 2 + 0.06,
    rowY,
    colX: (c) => (c - (cols - 1) / 2) * colPitch,
    slotX: (i) => (i - (slots - 1) / 2) * SLOT_PITCH,
    // Middle of cell (x, y, z) in the frame of the pile, which turns about its y axis.
    spot: (x, y, z) => ({ x: (x - (board.w - 1) / 2) * cell, y: (y + 0.5) * cell, z: (z - (board.d - 1) / 2) * cell }),
  };
}
