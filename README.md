# Prop Stack

A small HTML5 puzzle demo. A big shape stands on a plate, built from small
props (donuts, bananas, cups, cookies) stacked neatly on a grid. Numbered
crates wait in columns below; each one shows a prop and how many of it it
holds. Tap the front crate of a column and it moves to one of five slots in
the tray, then that many matching props hop off the outside of the pile into
it. A full crate leaves and frees its slot. Props of the same colour but a
different kind sit side by side, and as layers come off new props show up
inside. Pack every prop before all five slots hold a crate that cannot find
its prop.

The pile turns slowly by itself; drag to turn it and look at the other side.

**Play:** https://senihyildirim.github.io/prop-stack/

Three levels: Easy (a cupcake), Medium (a burger) and Hard (a party cake).

## Run locally

The game is plain static files with no build step. ES modules do not load from
`file://`, so start the small local server:

```
python serve.py
```

Then open http://localhost:8775.

## Handy URLs

- `?level=1` … `?level=3` starts a level directly.
- `?sim=1` shows how the tuning bots do on each level.

## Tuning levels

Levels are generated from a seed (`src/generator.js`, shapes in
`src/shapes.js`, specs in `src/levels.js`). To look for other seeds:

```
node tools/tune.mjs hard 50
```

It prints, per seed, the fewest slots the level can be won with and how often
a random-tapping bot and a bot that only sends crates whose prop it can see
win. A third JSON argument overrides the spec, for example
`node tools/tune.mjs medium 20 '{"mix":0.5}'`.

## Credits

- [three.js](https://threejs.org) (MIT), vendored in `vendor/three`.
- [Fredoka](https://fonts.google.com/specimen/Fredoka) font (OFL), vendored in `vendor/fonts`.

All models are generated in code (`src/props.js`, `src/models.js`) and all
sounds are synthesized with WebAudio (`src/audio.js`).
