// Three.js view of a Board: the turning pile of props, the tray, the crates
// and every animation. The Board decides what happens; this file only shows it.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/RoomEnvironment.js';
import { CRATE_D, CRATE_H, CRATE_W } from './config.js';
import { QUEUE_SCALE, makeLayout } from './layout.js';
import { HEAP_SIZE, createCrate, createStage, numberTexture, propMaterial, setEnvironmentMap } from './models.js';
import { propGeometry } from './props.js';

const PITCH = Math.atan(0.37); // the camera looks down at the pile (layout.js knows this slope)
const FOV = 24;
const GAME_BAND = { top: 0.092, bottom: 0.995 }; // share of the frame the level may use
const MENU_BAND = { top: 0.325, bottom: 0.615 }; // on the menu the pile is a showpiece
const ROWS_SHOWN = 3; // rows of the crate columns on screen

const PROP_SIZE = 1.12; // props are drawn a little larger than their cell, so they sit snug
const HEAP_PROP = 0.44; // size of a prop once it lies in a crate
const SPIN = 0.2; // radians a second the pile turns by itself
const FLY_TIME = 0.34; // a crate's trip to its slot
const HOP_TIME = 0.46; // a prop's jump into a crate
const HOP_GAP = 0.055; // seconds between two props leaving for the same crate
const LEAVE_TIME = 0.3; // a full crate going
const CATCH_UP = { behind: 1.6, speed: 1.8 }; // playback runs faster when taps pile up

export const ease = {
  linear: (t) => t,
  outCubic: (t) => 1 - (1 - t) ** 3,
  inCubic: (t) => t * t * t,
  inQuad: (t) => t * t,
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outBack: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
};

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => Math.min(1, Math.max(0, t));

export class GameScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.NoToneMapping; // keeps the toy colours fully saturated
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.envMap = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    setEnvironmentMap(this.envMap);

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#f1d9b8', 1.25));
    this.keyLight = new THREE.DirectionalLight('#ffffff', 2);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.035;
    this.keyLight.shadow.radius = 3;
    this.scene.add(this.keyLight, this.keyLight.target);

    this.camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 1, 400);

    this.world = new THREE.Group();
    this.scene.add(this.world);

    this.board = null;
    this.layout = null;
    this.menu = false;
    this.pile = null; // the group that turns
    this.stacks = []; // one instanced mesh per kind of prop
    this.props = []; // prop views, by prop id
    this.crates = []; // crate views, by crate id
    this.queues = []; // per column, the crate views still waiting, front first
    this.pads = null;
    this.propsShown = 0; // props still on the pile, as drawn
    this.docked = 0; // crates on their way to a slot or standing in one
    // Per slot on screen, the scene time from which it is empty: -Infinity when
    // nothing stands there, Infinity while its crate has no leave queued yet.
    this.slotFreeAt = [];
    this.stuck = false;
    this.flash = 0;
    this.danger = 0;
    this.busyUntil = 0; // scene time at which the last queued animation ends

    this.angle = 0.5; // how far the pile has turned
    this.spinVel = SPIN;
    this.grabbed = false;
    this.pull = 0; // turn asked for by the drag since the last frame

    // Hooks for sound and effects; main.js fills these in.
    this.on = { dock: null, pack: null, leave: null, land: null, count: null };

    this.tweens = [];
    this.time = 0;
    this.width = 360;
    this.height = 640;
    this.onFrame = null;
    this.raf = 0;

    this.v3 = new THREE.Vector3();
    this.size3 = new THREE.Vector3();
    this.m4 = new THREE.Matrix4();
    this.white = new THREE.Color('#ffffff');
    this.red = new THREE.Color('#ff7a70');
  }

  // ------------------------------------------------------------ sizing ----

  resize(width, height) {
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.fitCamera();
  }

  // Backs the camera off until the level (or, on the menu, just the pile)
  // fits its band of the frame, then slides the picture to centre it there.
  fitCamera() {
    const L = this.layout;
    if (!L) return;
    const points = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      points.push([Math.cos(a) * (L.plate + 0.1), -0.25, Math.sin(a) * (L.plate + 0.1)], [Math.cos(a) * L.radius, L.height + 0.1, Math.sin(a) * L.radius]);
    }
    let band = MENU_BAND;
    if (!this.menu) {
      band = GAME_BAND;
      const bottom = L.rowY(Math.min(ROWS_SHOWN, L.rows) - 1) - 0.14;
      for (const x of [-L.halfWidth, L.halfWidth]) points.push([x, L.slotY, L.front + CRATE_D / 2], [x, bottom, L.front + CRATE_D / 2 + 0.1]);
    }
    const ys = points.map((p) => p[1]);
    const target = new THREE.Vector3(0, (Math.min(...ys) + Math.max(...ys)) / 2, 0.3);
    const back = new THREE.Vector3(0, Math.sin(PITCH), Math.cos(PITCH));
    const camera = this.camera;
    camera.aspect = this.width / this.height;
    camera.clearViewOffset();

    const probe = new THREE.Vector3();
    const measure = (distance) => {
      camera.position.copy(target).addScaledVector(back, distance);
      camera.lookAt(target);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      let maxX = 0;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const [x, y, z] of points) {
        probe.set(x, y, z).project(camera);
        maxX = Math.max(maxX, Math.abs(probe.x));
        minY = Math.min(minY, probe.y);
        maxY = Math.max(maxY, probe.y);
      }
      return { maxX, minY, maxY };
    };

    let lo = 4;
    let hi = 300;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      const m = measure(mid);
      if (m.maxX <= 0.97 && m.maxY - m.minY <= 2 * (band.bottom - band.top)) hi = mid;
      else lo = mid;
    }
    const m = measure(hi);
    const wanted = 1 - (band.top + band.bottom); // where the middle of the band is, in NDC
    const shift = (((m.maxY + m.minY) / 2 - wanted) / 2) * this.height;
    camera.setViewOffset(this.width, this.height, 0, -shift, this.width, this.height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    // The shadow map only has to cover the pile and its plate.
    const reach = L.plate * 1.3 + 0.5;
    const shadowCam = this.keyLight.shadow.camera;
    shadowCam.near = 1;
    shadowCam.far = 60;
    shadowCam.left = shadowCam.bottom = -reach;
    shadowCam.right = shadowCam.top = reach;
    shadowCam.updateProjectionMatrix();
    this.keyLight.target.position.set(0, L.height * 0.4, 0);
    this.keyLight.position.set(-6, L.height * 0.4 + 15, 11);
  }

  // ------------------------------------------------------------- level ----

  clearWorld() {
    this.tweens.length = 0;
    for (const stack of this.stacks) stack.dispose();
    this.world.traverse((o) => {
      if (!o.isMesh) return;
      // Shared geometries and materials are cached in models.js and props.js; the stage is not.
      if (o.userData.ownGeometry) o.geometry.dispose();
      if (o.material !== propMaterial()) o.material.dispose();
    });
    this.world.clear();
    this.pile = null;
    this.stacks = [];
    this.props = [];
    this.crates = [];
    this.queues = [];
    this.docked = 0;
    this.stuck = false;
    this.flash = 0;
    this.danger = 0;
    this.busyUntil = 0;
  }

  // Builds the view of a fresh board. Returns the seconds the intro takes.
  loadBoard(board, { intro = true, menu = false } = {}) {
    this.clearWorld();
    this.board = board;
    this.menu = menu;
    const L = (this.layout = makeLayout(board));
    this.slotFreeAt = new Array(L.slots).fill(-Infinity);
    this.propScale = L.cell * PROP_SIZE;

    const stage = createStage(L);
    stage.group.traverse((o) => {
      if (o.isMesh) o.userData.ownGeometry = true;
    });
    this.world.add(stage.group);
    this.pads = stage.pads;
    this.pads.visible = !menu;
    stage.group.children.forEach((child) => {
      if (menu && child !== stage.group.children[0] && child !== stage.group.children[1]) child.visible = false;
    });

    // The pile: one instanced mesh per kind, one instance per prop.
    this.pile = new THREE.Group();
    this.world.add(this.pile);
    const counts = board.kinds.map(() => 0);
    for (let i = 0; i < board.count; i++) counts[board.kind[i]]++;
    this.stacks = board.kinds.map((kind, k) => {
      const mesh = new THREE.InstancedMesh(propGeometry(kind), propMaterial(), Math.max(1, counts[k]));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.pile.add(mesh);
      return mesh;
    });
    const used = board.kinds.map(() => 0);
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < board.count; i++) {
      const at = L.spot(board.x[i], board.y[i], board.z[i]);
      const k = board.kind[i];
      // Every prop shows its face to the nearest side of the pile, square on the grid.
      const yaw = Math.hypot(at.x, at.z) < 0.01 ? 0 : Math.round(Math.atan2(at.x, at.z) / (Math.PI / 2)) * (Math.PI / 2);
      const view = {
        id: i,
        kind: board.kinds[k],
        mesh: this.stacks[k],
        index: used[k]++,
        x: at.x,
        y: at.y,
        z: at.z,
        row: board.y[i], // the layer it is drawn in
        yaw,
        quat: new THREE.Quaternion().setFromAxisAngle(up, yaw),
        scale: 1,
        gone: false,
      };
      this.props[i] = view;
      this.writeProp(view);
    }
    this.propsShown = board.count;

    this.queues = board.columns.map(() => []);
    if (!menu) {
      for (const crate of board.crates) {
        const row = this.queues[crate.col].length;
        const view = {
          ...createCrate(board.kinds[crate.kind], crate.amount),
          crate,
          kind: board.kinds[crate.kind],
          col: crate.col,
          row,
          slot: -1,
          state: 'queue', // queue | fly | slot | leave | gone
          x: L.colX(crate.col),
          y: L.rowY(row),
          z: L.front,
          scale: QUEUE_SCALE,
          grow: 1,
          squash: 0,
          off: new THREE.Vector3(),
          shown: crate.amount, // props it still has room for, as drawn
          number: crate.amount,
          heaped: 0,
          phase: Math.random() * Math.PI * 2,
        };
        this.crates[crate.id] = view;
        this.queues[crate.col].push(view);
        this.world.add(view.group);
      }
    }

    this.fitCamera();
    if (!intro) return 0;

    // The pile grows layer by layer, then the crates pop in.
    const rise = 0.5;
    const grow = 0.32;
    for (const view of this.props) view.scale = 0.001;
    this.tween({
      dur: rise + grow,
      update: (_, raw) => {
        const t = raw * (rise + grow);
        for (const view of this.props) {
          const delay = (view.row / L.h) * rise + (view.id % 7) * 0.008;
          view.scale = Math.max(0.001, ease.outBack(clamp01((t - delay) / grow)));
          this.writeProp(view);
        }
      },
    });
    for (const view of this.crates) {
      view.grow = 0.001;
      this.tween({
        delay: 0.35 + view.row * 0.08 + view.col * 0.05,
        dur: 0.36,
        ease: ease.outBack,
        update: (k) => {
          view.grow = Math.max(0.001, k);
        },
      });
    }
    return 1;
  }

  // Puts a prop's instance where its view says it is.
  writeProp(view) {
    const s = view.gone ? 0 : view.scale * this.propScale;
    this.m4.compose(this.v3.set(view.x, view.y, view.z), view.quat, this.size3.set(s, s, s));
    view.mesh.setMatrixAt(view.index, this.m4);
    view.mesh.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------- playback ----

  // Plays what Board.tap returned: the crate flies to a slot, then every
  // round of props hopping off and pieces dropping follows in order. Taps made
  // while an earlier one is still playing queue up behind it. The Board frees
  // a slot the moment its crate is full, which can be well before that shows,
  // so the crate takes whichever slot is empty on screen and, when none is
  // yet, waits for the first one to clear. Returns the seconds until this tap
  // has played out.
  send(result) {
    const L = this.layout;
    const view = this.crates[result.crate];
    let slot = 0;
    for (let i = 1; i < this.slotFreeAt.length; i++) if (this.slotFreeAt[i] < this.slotFreeAt[slot]) slot = i;
    const clear = this.slotFreeAt[slot];
    const hold = Number.isFinite(clear) ? Math.max(0, clear - this.time) : 0;
    this.slotFreeAt[slot] = Infinity;

    const queue = this.queues[view.col];
    queue.shift();
    queue.forEach((other, row) => {
      other.row = row;
      const y0 = other.y;
      const y1 = L.rowY(row);
      this.tween({
        key: `row:${other.crate.id}`,
        delay: hold + 0.07 + row * 0.04,
        dur: 0.32,
        ease: ease.outBack,
        update: (k) => {
          other.y = lerp(y0, y1, k);
        },
      });
    });

    view.state = 'fly';
    view.slot = slot;
    this.docked++;
    let from = null; // taken at take-off: a crate that waits may still move up its column
    const to = { x: L.slotX(slot), y: L.slotY };
    this.cancel(`off:${view.crate.id}`);
    view.off.set(0, 0, 0);
    this.tween({
      delay: hold,
      dur: FLY_TIME,
      ease: ease.inOutCubic,
      update: (k) => {
        if (!from) {
          this.cancel(`row:${view.crate.id}`);
          from = { x: view.x, y: view.y, scale: view.scale };
        }
        const arc = Math.sin(Math.PI * k);
        view.x = lerp(from.x, to.x, k);
        view.y = lerp(from.y, to.y, k) + arc * 0.25;
        view.z = L.front + arc * 1.2;
        view.scale = lerp(from.scale, 1, k) + arc * 0.1;
      },
      done: () => {
        view.state = 'slot';
        view.scale = 1;
        view.z = L.front;
        this.bounce(view, 0.1);
        this.on.dock?.();
      },
    });

    let at = Math.max(this.busyUntil - this.time, hold + FLY_TIME + 0.06);
    for (const round of result.rounds) {
      let lastHop = 0;
      for (const take of round.takes) {
        const crate = this.crates[take.crate];
        const gap = Math.min(HOP_GAP, 0.7 / take.props.length);
        take.props.forEach((id, i) => this.after(at + i * gap, () => this.hop(id, crate)));
        lastHop = Math.max(lastHop, (take.props.length - 1) * gap);
      }
      let end = at + lastHop + HOP_TIME + 0.03;
      for (const leave of round.leaves) {
        const crate = this.crates[leave.crate];
        this.after(end, () => this.leave(crate));
        this.slotFreeAt[crate.slot] = this.time + end + LEAVE_TIME + 0.04;
      }
      if (round.leaves.length) end += 0.08;
      if (round.falls.length) {
        // Whatever was resting on the props that left drops as soon as they are off.
        const start = at + lastHop + 0.12;
        const dur = 0.16 + 0.06 * Math.max(...round.falls.map((f) => f.rows));
        this.after(start, () => this.fall(round.falls, dur));
        end = Math.max(end, start + dur + 0.1);
      }
      at = end;
    }
    this.busyUntil = this.time + at;
    return at;
  }

  // A prop jumps off the pile and into a crate.
  hop(id, crate) {
    const view = this.props[id];
    if (view.gone) return;
    const L = this.layout;
    this.pile.updateMatrixWorld();
    const start = new THREE.Vector3(view.x, view.y, view.z).applyMatrix4(this.pile.matrixWorld);
    const yaw = view.yaw + this.pile.rotation.y;
    view.gone = true;
    this.writeProp(view);
    this.propsShown--;
    this.on.count?.(this.propsShown);

    const mesh = new THREE.Mesh(view.mesh.geometry, propMaterial());
    mesh.position.copy(start);
    mesh.rotation.y = yaw;
    mesh.scale.setScalar(this.propScale);
    this.world.add(mesh);

    // It pops out the way it faces, then arcs over to the crate.
    const out = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const lift = 0.9 + Math.random() * 0.7;
    const end = new THREE.Vector3();
    const bend = new THREE.Vector3();
    const tumble = (Math.random() - 0.5) * 7;
    const roll = (Math.random() - 0.5) * 5;
    this.tween({
      dur: HOP_TIME,
      update: (k) => {
        end.set(crate.x, crate.y + CRATE_H * crate.scale + 0.12, crate.z);
        bend.copy(start).lerp(end, 0.35).addScaledVector(out, 1.1);
        bend.y = Math.max(start.y, end.y) + lift;
        bend.z += 0.9;
        const a = (1 - k) * (1 - k);
        const b = 2 * (1 - k) * k;
        const c = k * k;
        mesh.position.set(a * start.x + b * bend.x + c * end.x, a * start.y + b * bend.y + c * end.y, a * start.z + b * bend.z + c * end.z);
        const pop = k < 0.25 ? 1 + 0.3 * Math.sin((k / 0.25) * Math.PI) : 1;
        mesh.scale.setScalar(lerp(this.propScale, HEAP_PROP, clamp01((k - 0.2) / 0.8)) * pop);
        mesh.rotation.set(k * tumble, yaw + k * roll, 0);
      },
      done: () => {
        mesh.removeFromParent();
        crate.shown = Math.max(0, crate.shown - 1);
        this.bounce(crate, 0.06);
        this.on.pack?.(view.kind, this.toClient({ x: crate.x, y: crate.y + CRATE_H, z: crate.z }), crate.shown);
      },
    });
  }

  // A full crate hops and goes.
  leave(view) {
    if (view.state === 'leave' || view.state === 'gone') return;
    view.state = 'leave';
    this.docked--;
    this.on.leave?.(view.kind, this.toClient({ x: view.x, y: view.y + CRATE_H / 2, z: view.z + CRATE_D / 2 }));
    const y0 = view.y;
    this.tween({
      dur: LEAVE_TIME,
      update: (k) => {
        view.y = y0 + Math.sin(Math.min(1, k * 1.6) * Math.PI) * 0.22 + k * k * 0.5;
        view.grow = k < 0.45 ? 1 + 0.16 * Math.sin((k / 0.45) * Math.PI) : Math.max(0.001, 1 - ((k - 0.45) / 0.55) ** 2);
      },
      done: () => {
        view.state = 'gone';
        view.group.removeFromParent();
        view.group.traverse((o) => o.isMesh && o.material !== propMaterial() && o.material.dispose());
      },
    });
  }

  // Parts of the pile left hanging drop onto whatever is under them.
  fall(falls, dur) {
    const cell = this.layout.cell;
    const moves = falls.map(({ prop, rows }) => {
      const view = this.props[prop];
      view.row -= rows;
      return { view, from: view.y, to: (view.row + 0.5) * cell };
    });
    this.tween({
      dur,
      ease: ease.inQuad,
      update: (k) => {
        for (const move of moves) {
          move.view.y = lerp(move.from, move.to, k);
          this.writeProp(move.view);
        }
      },
      done: () => {
        this.on.land?.(moves.length);
        // A small squash and stretch as the piece lands.
        this.tween({
          dur: 0.18,
          update: (k) => {
            const dip = Math.sin(k * Math.PI) * 0.06 * cell;
            for (const move of moves) {
              move.view.y = move.to - dip;
              this.writeProp(move.view);
            }
          },
        });
      },
    });
  }

  bounce(view, amount) {
    this.tween({
      key: `squash:${view.crate.id}`,
      dur: 0.18,
      update: (k) => {
        view.squash = Math.sin(k * Math.PI) * amount;
      },
      done: () => {
        view.squash = 0;
      },
    });
  }

  // Idle hint: the front crate of a column hops.
  nudge(col) {
    const view = this.queues[col]?.[0];
    if (!view || view.state !== 'queue') return;
    this.tween({
      key: `off:${view.crate.id}`,
      dur: 0.6,
      update: (k) => {
        view.off.y = Math.sin(k * Math.PI) * 0.24;
      },
      done: () => view.off.set(0, 0, 0),
    });
  }

  // A crate that cannot be sent shakes its head.
  deny(col, row = 0) {
    const view = this.queues[col]?.[row];
    if (!view || view.state !== 'queue') return;
    this.shake(view, 0.1);
  }

  shake(view, amount) {
    this.tween({
      key: `off:${view.crate.id}`,
      dur: 0.34,
      update: (k) => {
        view.off.x = Math.sin(k * Math.PI * 4) * (1 - k) * amount;
      },
      done: () => view.off.set(0, 0, 0),
    });
  }

  // The tray is full: its slots flash and the crates in them rattle.
  refuse(col) {
    this.deny(col);
    this.flash = 1;
    for (const view of this.crates) if (view.state === 'slot') this.shake(view, 0.06);
  }

  setStuck(stuck) {
    this.stuck = stuck;
    if (stuck) for (const view of this.crates) if (view.state === 'slot') this.shake(view, 0.07);
  }

  // ------------------------------------------------------------- turning ----

  grab() {
    this.grabbed = true;
    this.pull = 0;
    this.spinVel = 0;
  }

  // Turns the pile with the finger; `share` is the drag as a part of the frame's width.
  turn(share) {
    if (this.grabbed) this.pull += share * Math.PI * 1.5;
  }

  letGo() {
    this.grabbed = false;
  }

  stepPile(dt) {
    if (!this.pile) return;
    if (this.grabbed) {
      this.angle += this.pull;
      this.spinVel = lerp(this.spinVel, this.pull / Math.max(dt, 0.001), 0.4);
      this.pull = 0;
    } else {
      // A flick keeps turning for a moment, then the slow spin takes over again.
      this.spinVel = lerp(this.spinVel, SPIN, Math.min(1, dt * 1.6));
      this.angle += Math.max(-9, Math.min(9, this.spinVel)) * dt;
    }
    this.pile.rotation.y = this.angle;
  }

  // ----------------------------------------------------------- per frame ----

  stepCrates() {
    for (const view of this.crates) {
      if (view.state === 'gone') continue;
      const waiting = view.state === 'queue';
      view.group.visible = !waiting || view.row <= ROWS_SHOWN;
      if (!view.group.visible) continue;
      const bob = waiting && view.row === 0 ? Math.sin(this.time * 2.6 + view.phase) * 0.02 : 0;
      view.group.position.set(view.x + view.off.x, view.y + view.off.y + bob, view.z);
      const s = view.scale * view.grow;
      view.group.scale.set(s * (1 + view.squash * 0.7), s * (1 - view.squash), s * (1 + view.squash * 0.7));
      view.group.rotation.z = -view.off.x * 1.2;
      view.shadow.material.opacity = view.state === 'fly' || view.state === 'leave' ? 0.15 : 0.5;

      if (view.shown !== view.number) {
        view.number = view.shown;
        view.label.material.map = numberTexture(view.number);
      }
      const packed = view.crate.amount - view.shown;
      const heaped = packed === 0 ? 0 : Math.max(1, Math.round((HEAP_SIZE * packed) / view.crate.amount));
      if (heaped !== view.heaped) {
        view.heaped = heaped;
        view.heap.forEach((mesh, i) => (mesh.visible = i < heaped));
      }
    }
  }

  stepPads(dt) {
    if (!this.pads) return;
    let glow = 0;
    if (this.stuck) glow = 0.55 + 0.45 * Math.sin(this.time * 16);
    else if (this.docked >= this.layout.slots - 1) glow = 0.22 + 0.16 * Math.sin(this.time * 6);
    this.flash = Math.max(0, this.flash - dt * 2.4);
    glow = Math.max(glow, this.flash);
    this.danger = lerp(this.danger, glow, Math.min(1, dt * 12));
    this.pads.material.color.copy(this.white).lerp(this.red, this.danger);
  }

  // True once every queued animation has played out.
  get settled() {
    return this.time >= this.busyUntil;
  }

  // --------------------------------------------------------- projection ----

  canvasRect() {
    return this.canvas.getBoundingClientRect();
  }

  toClient(world) {
    const rect = this.canvasRect();
    const v = this.v3.set(world.x, world.y, world.z ?? 0).project(this.camera);
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }

  // The waiting crate under a client position: { col, row }, or null.
  pick(clientX, clientY) {
    if (!this.board) return null;
    for (let col = 0; col < this.queues.length; col++) {
      const queue = this.queues[col];
      for (let row = 0; row < Math.min(queue.length, ROWS_SHOWN + 1); row++) {
        const view = queue[row];
        if (view.state !== 'queue') continue;
        const middle = { x: view.x, y: view.y + (CRATE_H * view.scale) / 2, z: view.z + CRATE_D / 2 };
        const mid = this.toClient(middle);
        const side = this.toClient({ ...middle, x: middle.x + 1 });
        const unit = side.x - mid.x;
        const halfW = ((CRATE_W * view.scale) / 2 + 0.1) * unit;
        const halfH = ((CRATE_H * view.scale) / 2 + 0.14) * unit;
        if (Math.abs(clientX - mid.x) <= halfW && Math.abs(clientY - mid.y) <= halfH) return { col, row };
      }
    }
    return null;
  }

  // Where the front crate of a column is on screen.
  crateClientPos(col) {
    const view = this.queues[col]?.[0];
    return view ? this.toClient({ x: view.x, y: view.y + CRATE_H * 0.45, z: view.z + CRATE_D / 2 }) : null;
  }

  // ---------------------------------------------------------- animation ----

  tween({ key = null, delay = 0, dur = 0.3, ease: fn = ease.linear, update, done }) {
    if (key) this.cancel(key);
    this.tweens.push({ key, t: -delay, dur, fn, update, done });
  }

  cancel(key) {
    this.tweens = this.tweens.filter((tw) => tw.key !== key);
  }

  after(seconds, done) {
    this.tween({ delay: seconds, dur: 0.0001, update: () => {}, done });
  }

  step(dt) {
    this.stepPile(dt);
    if (this.busyUntil - this.time > CATCH_UP.behind) dt *= CATCH_UP.speed;
    this.time += dt;
    const active = this.tweens;
    this.tweens = [];
    const finished = [];
    for (const tw of active) {
      tw.t += dt;
      if (tw.t < 0) {
        this.tweens.push(tw);
        continue;
      }
      const k = Math.min(1, tw.t / tw.dur);
      tw.update(tw.fn(k), k);
      if (k < 1) this.tweens.push(tw);
      else if (tw.done) finished.push(tw.done);
    }
    for (const done of finished) done();
    this.stepCrates();
    this.stepPads(dt);
  }

  start() {
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.step(dt);
      this.renderer.render(this.scene, this.camera);
      if (this.onFrame) this.onFrame(dt);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
}
