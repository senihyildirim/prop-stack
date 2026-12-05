// The three demo levels. Each one is generated from its seed (see
// generator.js); seeds were picked with tools/tune.mjs so that a bot tapping
// at random wins about 90% / 55% / 20% of its games, a bot that only taps
// crates whose prop it can see wins 100% / 100% / 55%, and the front row
// always holds at least one crate that can be filled at once.
//
// shape: the big shape the props are stacked into (shapes.js).
// crate: smallest and largest crate, in props.
// park / hold: how many crates the built-in solution lets wait, and how often.
// mix / reach: how far the crate queue is shuffled away from that solution.

import { generateLevel } from './generator.js';

export const LEVEL_SPECS = [
  {
    id: 'easy',
    name: 'EASY',
    seed: 35,
    shape: 'cupcake',
    cols: 3,
    crate: [6, 12],
    park: 4,
    hold: 0.8,
    mix: 0.3,
    reach: 4,
    reward: 50,
  },
  {
    id: 'medium',
    name: 'MEDIUM',
    seed: 8,
    shape: 'burger',
    cols: 3,
    crate: [7, 15],
    park: 4,
    hold: 0.8,
    mix: 0.3,
    reach: 4,
    reward: 100,
  },
  {
    id: 'hard',
    name: 'HARD',
    seed: 37,
    shape: 'cake',
    cols: 3,
    crate: [7, 13],
    park: 4,
    hold: 0.8,
    mix: 0.5,
    reach: 6,
    reward: 200,
  },
];

export const LEVELS = LEVEL_SPECS.map((spec) => ({ ...spec, build: () => generateLevel(spec) }));
