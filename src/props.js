// Procedural models of the props. No model files. Every prop fits a cell one
// unit wide, stands with its middle at the origin and shows its face to +z.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';

// ------------------------------------------------------------- helpers ----

// Colours every vertex: `color` is a colour, or a function of the position.
function paint(geometry, color) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const position = g.attributes.position;
  const data = new Float32Array(position.count * 3);
  const fixed = typeof color === 'function' ? null : new THREE.Color(color);
  const c = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    if (fixed) c.copy(fixed);
    else c.set(color(position.getX(i), position.getY(i), position.getZ(i)));
    data[i * 3] = c.r;
    data[i * 3 + 1] = c.g;
    data[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return g;
}

// Scales, turns and moves a geometry, in that order.
function place(geometry, { at = [0, 0, 0], turn = [0, 0, 0], size = 1 } = {}) {
  const scale = typeof size === 'number' ? new THREE.Vector3(size, size, size) : new THREE.Vector3(...size);
  const matrix = new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), scale);
  return geometry.applyMatrix4(matrix);
}

const ball = (radius, color, options, wide = 10, high = 7) => paint(place(new THREE.SphereGeometry(radius, wide, high), options), color);

// ---------------------------------------------------------------- props ----

// A ring donut lying in the x-y plane. The front half carries the icing,
// which runs down the sides in drips, and a few sprinkles.
function donut(dough, icing, sprinkles) {
  const ring = 0.262;
  const tube = 0.168;
  const edge = (x, y) => 0.02 + 0.045 * Math.sin(Math.atan2(y, x) * 7);
  const parts = [paint(new THREE.TorusGeometry(ring, tube, 10, 24), (x, y, z) => (z > edge(x, y) ? icing : dough))];
  sprinkles.forEach((color, i) => {
    const angle = (i / sprinkles.length) * Math.PI * 2 + 0.4;
    const reach = ring + (i % 2 ? 0.05 : -0.05);
    const bit = new THREE.BoxGeometry(0.085, 0.03, 0.03);
    parts.push(paint(place(bit, { at: [Math.cos(angle) * reach, Math.sin(angle) * reach, tube * 0.93], turn: [0, 0, angle * 2.7 + i] }), color));
  });
  return mergeGeometries(parts);
}

// A crescent of rolls, fat in the middle and thin at the tips, tips down.
function croissant() {
  const parts = [];
  const rolls = 7;
  for (let i = 0; i < rolls; i++) {
    const t = (i / (rolls - 1)) * 2 - 1;
    const angle = t * 1.2;
    const fat = 1 - 0.6 * Math.abs(t) ** 1.5;
    parts.push(
      ball(1, i % 2 ? '#f7bd58' : '#e8952f', { at: [Math.sin(angle) * 0.36, Math.cos(angle) * 0.3 - 0.16, 0], turn: [0, 0, -angle], size: [0.095, 0.21 * fat, 0.23 * fat] }, 9, 6),
    );
  }
  return mergeGeometries(parts);
}

// A tube along a curve that is thick in the middle and thin at both ends.
function taperedTube(curve, radius, color, steps = 10, sides = 7) {
  const tube = new THREE.TubeGeometry(curve, steps, radius, sides, false);
  const position = tube.attributes.position;
  const centre = new THREE.Vector3();
  for (let ring = 0; ring <= steps; ring++) {
    const u = ring / steps;
    curve.getPointAt(u, centre);
    const taper = 0.5 + 0.5 * Math.sin(Math.PI * u) ** 0.55;
    for (let side = 0; side <= sides; side++) {
      const i = ring * (sides + 1) + side;
      position.setXYZ(
        i,
        centre.x + (position.getX(i) - centre.x) * taper,
        centre.y + (position.getY(i) - centre.y) * taper,
        centre.z + (position.getZ(i) - centre.z) * taper,
      );
    }
  }
  tube.computeVertexNormals();
  return paint(tube, color);
}

// Two bananas joined at the stalk.
function banana() {
  const parts = [];
  for (const side of [-1, 1]) {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.36, 0.2, side * 0.02),
      new THREE.Vector3(0.02, -0.5, side * 0.17),
      new THREE.Vector3(0.38, 0.1, side * 0.13),
    );
    parts.push(taperedTube(curve, 0.135, side < 0 ? '#ffd83a' : '#f7c81e'));
    parts.push(ball(0.045, '#6a4a22', { at: [0.38, 0.1, side * 0.13] }, 6, 4));
  }
  parts.push(paint(place(new THREE.CylinderGeometry(0.05, 0.065, 0.14, 6), { at: [-0.39, 0.25, 0], turn: [0, 0, 0.5] }), '#8a6a2a'));
  return mergeGeometries(parts);
}

// A wedge of cheese with holes in the side that faces out.
function cheese() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.4, -0.3);
  shape.lineTo(0.4, -0.3);
  shape.lineTo(0.4, 0.3);
  shape.lineTo(0.3, 0.33);
  shape.lineTo(-0.4, -0.08);
  shape.closePath();
  const depth = 0.5;
  const wedge = new THREE.ExtrudeGeometry(shape, { depth: depth - 0.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 2, curveSegments: 4 });
  wedge.translate(0, 0, -depth / 2 + 0.04);
  const parts = [paint(wedge, (x, y) => (y > 0.586 * x + 0.1 ? '#ffe070' : '#ffc928'))];
  const holes = [
    [0.2, 0.06, 0.1],
    [-0.05, -0.14, 0.075],
    [0.22, -0.18, 0.055],
    [-0.24, -0.2, 0.045],
  ];
  for (const [x, y, r] of holes) parts.push(paint(place(new THREE.CircleGeometry(r, 10), { at: [x, y, depth / 2 + 0.004] }), '#e89a0c'));
  return mergeGeometries(parts);
}

function apple() {
  const body = new THREE.SphereGeometry(0.37, 14, 10);
  const position = body.attributes.position;
  // A dip at the stalk and a slightly narrower bottom.
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const side = Math.hypot(x, z);
    const dip = y > 0 ? 0.11 * Math.max(0, 1 - side / 0.2) : 0;
    const narrow = y < 0 ? 1 + y * 0.35 : 1;
    position.setXYZ(i, x * narrow, y * 0.92 - dip, z * narrow);
  }
  body.computeVertexNormals();
  return mergeGeometries([
    paint(body, (x, y) => (y > 0.16 ? '#9be33c' : '#76cf22')),
    paint(place(new THREE.CylinderGeometry(0.022, 0.03, 0.17, 6), { at: [0.01, 0.34, 0], turn: [0, 0, -0.2] }), '#6b4423'),
    ball(1, '#2f9e3f', { at: [0.13, 0.37, 0], turn: [0, 0, 0.5], size: [0.13, 0.035, 0.075] }, 8, 5),
  ]);
}

// A pale stalk under a head of dark florets.
function broccoli() {
  const parts = [paint(place(new THREE.CylinderGeometry(0.1, 0.14, 0.36, 8), { at: [0, -0.26, 0] }), '#a6d968')];
  const florets = [[0, 0.24, 0, 0.19]];
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + 0.3;
    florets.push([Math.cos(angle) * 0.23, 0.07 + (i % 2) * 0.05, Math.sin(angle) * 0.23, 0.17]);
  }
  florets.forEach(([x, y, z, r], i) => parts.push(ball(r, i % 2 ? '#2f9a3d' : '#3fb24c', { at: [x, y, z] }, 8, 6)));
  return mergeGeometries(parts);
}

// A round biscuit facing out, with chocolate chips.
function cookie() {
  const disc = new THREE.CylinderGeometry(0.41, 0.41, 0.17, 20, 1);
  const position = disc.attributes.position;
  for (let i = 0; i < position.count; i++) {
    // Rounds the rim a little.
    const side = Math.hypot(position.getX(i), position.getZ(i));
    if (side > 0.3) position.setY(i, position.getY(i) * 0.72);
  }
  disc.computeVertexNormals();
  const parts = [paint(place(disc, { turn: [Math.PI / 2, 0, 0] }), (x, y) => (Math.hypot(x, y) > 0.34 ? '#c98a45' : '#dfa861'))];
  const chips = [
    [0.02, 0.05],
    [0.21, 0.17],
    [-0.2, 0.19],
    [-0.24, -0.1],
    [0.05, -0.24],
    [0.26, -0.1],
  ];
  for (const [x, y] of chips) parts.push(ball(0.062, '#57301a', { at: [x, y, 0.078], size: [1, 1, 0.7] }, 7, 4));
  return mergeGeometries(parts);
}

// A plump sausage with tied ends, lying across the cell.
function sausage() {
  const body = place(new THREE.CapsuleGeometry(0.175, 0.4, 5, 12), { turn: [0, 0, Math.PI / 2] });
  const position = body.attributes.position;
  for (let i = 0; i < position.count; i++) position.setY(i, position.getY(i) + 0.42 * position.getX(i) ** 2 - 0.03);
  body.computeVertexNormals();
  return mergeGeometries([
    paint(body, (x, y) => (Math.abs(x) > 0.3 ? '#b03a22' : y > 0.08 ? '#e8674a' : '#d24a2f')),
    ball(0.05, '#8a2c1a', { at: [-0.4, 0.035, 0] }, 6, 4),
    ball(0.05, '#8a2c1a', { at: [0.4, 0.035, 0] }, 6, 4),
  ]);
}

// A blue cup of coffee with a handle and a white rim.
function cup() {
  return mergeGeometries([
    paint(place(new THREE.CylinderGeometry(0.31, 0.23, 0.52, 16), { at: [0, -0.02, 0] }), (x, y) => (y > -0.06 && y < 0.08 ? '#8cc6ff' : '#3a8df0')),
    paint(place(new THREE.TorusGeometry(0.3, 0.04, 6, 18), { at: [0, 0.24, 0], turn: [Math.PI / 2, 0, 0] }), '#ffffff'),
    paint(place(new THREE.CircleGeometry(0.28, 16), { at: [0, 0.245, 0], turn: [-Math.PI / 2, 0, 0] }), '#7a4a25'),
    paint(place(new THREE.TorusGeometry(0.13, 0.042, 6, 10, Math.PI), { at: [0.27, -0.02, 0], turn: [0, 0, -Math.PI / 2] }), '#2f7fe6'),
  ]);
}

function strawberry() {
  const profile = [
    [0.001, -0.4],
    [0.11, -0.33],
    [0.25, -0.12],
    [0.32, 0.08],
    [0.28, 0.22],
    [0.15, 0.29],
    [0.001, 0.3],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const parts = [paint(new THREE.LatheGeometry(profile, 12), (x, y) => (y > 0.18 ? '#ff6274' : '#ff3048'))];
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    parts.push(ball(1, '#3aa845', { at: [Math.cos(angle) * 0.13, 0.3, Math.sin(angle) * 0.13], turn: [0, -angle, 0.25], size: [0.15, 0.03, 0.065] }, 7, 4));
  }
  parts.push(paint(place(new THREE.CylinderGeometry(0.02, 0.028, 0.12, 5), { at: [0, 0.36, 0] }), '#2f8a3a'));
  // Seeds on the side that faces out.
  for (let i = 0; i < 7; i++) {
    const angle = -1.1 + (i % 4) * 0.72 + (i > 3 ? 0.36 : 0);
    const y = i > 3 ? -0.14 : 0.06;
    const reach = i > 3 ? 0.235 : 0.31;
    parts.push(ball(0.022, '#ffe27a', { at: [Math.sin(angle) * reach, y, Math.cos(angle) * reach] }, 5, 3));
  }
  return mergeGeometries(parts);
}

const BUILDERS = {
  croissant,
  donut: () => donut('#d58a3a', '#f4c98b', []),
  donutPink: () => donut('#e7a85a', '#ff6fae', ['#ffffff', '#ffe14d', '#7ad7ff', '#ffffff', '#b6f36a', '#ffe14d', '#ffffff']),
  strawberry,
  donutBlue: () => donut('#e7a85a', '#3d9bff', ['#ffffff', '#ffd1e8', '#ffe14d', '#ffffff', '#ffd1e8', '#ffffff', '#ffe14d']),
  cup,
  banana,
  cheese,
  apple,
  broccoli,
  cookie,
  sausage,
};

const cache = new Map();

// The shared geometry of a kind of prop.
export function propGeometry(kind) {
  if (!cache.has(kind)) {
    const geometry = BUILDERS[kind]();
    geometry.computeBoundingSphere();
    cache.set(kind, geometry);
  }
  return cache.get(kind);
}
