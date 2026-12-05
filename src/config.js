// Shared constants for Prop Stack.

// Every kind of prop. `color` is used for its particles and for its name in
// the tutorial; the models themselves are built in props.js. Kinds that share
// a colour are listed next to each other: telling them apart is the game.
export const PROPS = {
  croissant: { name: 'croissants', color: '#f0a23c' },
  donut: { name: 'glazed donuts', color: '#dd9a55' },
  donutPink: { name: 'pink donuts', color: '#ff6fae' },
  strawberry: { name: 'strawberries', color: '#ff3d55' },
  donutBlue: { name: 'blue donuts', color: '#3d9bff' },
  cup: { name: 'cups', color: '#2f7fe6' },
  banana: { name: 'bananas', color: '#f5c518' },
  cheese: { name: 'cheese', color: '#ffb81f' },
  apple: { name: 'apples', color: '#6fc722' },
  broccoli: { name: 'broccoli', color: '#2fa043' },
  cookie: { name: 'cookies', color: '#c98a4b' },
  sausage: { name: 'sausages', color: '#d2452f' },
};

export const PROP_IDS = Object.keys(PROPS);

// Crates wait in this many slots of the tray.
export const SLOTS = 5;

export const STORAGE_KEY = 'propstack.save.v1';
export const START_COINS = 752;

// World sizes of a crate. x runs right, y up and z toward the player.
export const CRATE_W = 1.06;
export const CRATE_H = 0.76;
export const CRATE_D = 0.72;
