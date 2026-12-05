// Procedural models of everything that is not a prop: the crates, their
// labels, the plate the pile stands on and the tray. No model files.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { CRATE_D, CRATE_H, CRATE_W } from './config.js';
import { propGeometry } from './props.js';

const WOOD = '#f3b866';
const WOOD_SIDE = '#e9a653';
const WOOD_IN = '#b97a3a';
const WOOD_TRIM = '#ffd28a';
const PLATE = '#fffaf0';
const PLATE_RIM = '#f0dcba';
const PAD = '#fffdf8';
const PAD_LEDGE = '#f1e0c4';
const INK = '#4b2d18';

const geometryCache = new Map();
function cached(key, build) {
  if (!geometryCache.has(key)) geometryCache.set(key, build());
  return geometryCache.get(key);
}

let environmentMap = null;
export function setEnvironmentMap(texture) {
  environmentMap = texture;
}

// ------------------------------------------------------------- helpers ----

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

function box(w, h, d, radius, x, y, z, color, segments = 2) {
  const g = new RoundedBoxGeometry(w, h, d, segments, Math.min(radius, w / 2, h / 2, d / 2));
  g.translate(x, y, z);
  return paint(g, color);
}

function roundedRect(x0, y0, x1, y1, radius) {
  const shape = new THREE.Shape();
  shape.moveTo(x0 + radius, y0);
  shape.lineTo(x1 - radius, y0);
  shape.quadraticCurveTo(x1, y0, x1, y0 + radius);
  shape.lineTo(x1, y1 - radius);
  shape.quadraticCurveTo(x1, y1, x1 - radius, y1);
  shape.lineTo(x0 + radius, y1);
  shape.quadraticCurveTo(x0, y1, x0, y1 - radius);
  shape.lineTo(x0, y0 + radius);
  shape.quadraticCurveTo(x0, y0, x0 + radius, y0);
  return shape;
}

function matteMaterial(extra = {}) {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, envMap: environmentMap, envMapIntensity: 0.2, ...extra });
}

// The glossy toy material every prop shares.
let sharedPropMaterial = null;
export function propMaterial() {
  sharedPropMaterial ??= new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.34,
    metalness: 0,
    clearcoat: 0.75,
    clearcoatRoughness: 0.22,
    envMap: environmentMap,
    envMapIntensity: 0.42,
  });
  return sharedPropMaterial;
}

// A soft round shadow, drawn flat under things that do not cast a real one.
function blobTexture() {
  return cached('blob', () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    gradient.addColorStop(0, 'rgba(96, 58, 20, 0.55)');
    gradient.addColorStop(0.55, 'rgba(96, 58, 20, 0.25)');
    gradient.addColorStop(1, 'rgba(96, 58, 20, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  });
}

function blobShadow(width, depth, opacity) {
  const mesh = new THREE.Mesh(
    cached('blob-plane', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
    new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, opacity, depthWrite: false, toneMapped: false }),
  );
  mesh.scale.set(width, 1, depth);
  mesh.renderOrder = -1;
  return mesh;
}

// --------------------------------------------------------------- crates ----

const numberCache = new Map();

// A number in dark ink with a pale edge, for the front of a crate.
export function numberTexture(number) {
  if (!numberCache.has(number)) {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.font = "700 104px 'Fredoka', system-ui, sans-serif";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 14;
    ctx.strokeStyle = 'rgba(255, 236, 196, 0.95)';
    ctx.strokeText(String(number), 80, 70);
    ctx.fillStyle = INK;
    ctx.fillText(String(number), 80, 70);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    numberCache.set(number, texture);
  }
  return numberCache.get(number);
}

// An open wooden box standing on y = 0, darker on the inside.
function crateGeometry() {
  const W = CRATE_W;
  const H = CRATE_H;
  const D = CRATE_D;
  const T = 0.085;
  const inside = (test) => (x, y, z) => (y > H - 0.02 ? WOOD_TRIM : test(x, y, z) ? WOOD_IN : null);
  const wall = (w, h, d, x, y, z, color, test) => {
    const paintWall = inside(test);
    return box(w, h, d, 0.035, x, y, z, (px, py, pz) => paintWall(px, py, pz) ?? color);
  };
  return mergeGeometries([
    box(W - 0.02, T, D - 0.02, 0.03, 0, T / 2, 0, WOOD_IN),
    wall(W, H, T, 0, H / 2, D / 2 - T / 2, WOOD, (x, y, z) => z < D / 2 - T + 0.01),
    wall(W, H, T, 0, H / 2, -D / 2 + T / 2, WOOD_SIDE, (x, y, z) => z > -D / 2 + T - 0.01),
    wall(T, H, D, -W / 2 + T / 2, H / 2, 0, WOOD_SIDE, (x) => x > -W / 2 + T - 0.01),
    wall(T, H, D, W / 2 - T / 2, H / 2, 0, WOOD_SIDE, (x) => x < W / 2 - T + 0.01),
    // Two grooves across the front, like planks.
    box(W - 0.14, 0.014, 0.012, 0.004, 0, H * 0.34, D / 2 + 0.002, WOOD_SIDE, 1),
    box(W - 0.14, 0.014, 0.012, 0.004, 0, H * 0.68, D / 2 + 0.002, WOOD_SIDE, 1),
  ]);
}

// Where the props that reached a crate lie, heaped up in its mouth.
const HEAP = [
  [-0.24, -0.1, 0.06, 0.4],
  [0.22, -0.08, -0.05, -0.5],
  [-0.02, -0.02, 0.14, 0.2],
  [0.26, 0.0, 0.1, 0.9],
  [-0.24, 0.02, -0.1, -0.3],
  [0.02, 0.07, -0.02, 1.4],
];
export const HEAP_SIZE = HEAP.length;

// A crate for `amount` props of one kind: the box, a prop and a number on its
// front, and the heap of props that shows as it fills.
export function createCrate(kind, amount) {
  const group = new THREE.Group();
  const geometry = propGeometry(kind);

  const body = new THREE.Mesh(
    cached('crate', crateGeometry),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0, envMap: environmentMap, envMapIntensity: 0.25 }),
  );

  const icon = new THREE.Mesh(geometry, propMaterial());
  icon.scale.setScalar(0.5);
  icon.position.set(-CRATE_W * 0.23, CRATE_H * 0.5, CRATE_D / 2 + 0.11);
  icon.rotation.x = -0.28;

  const label = new THREE.Mesh(
    cached('crate-label', () => new THREE.PlaneGeometry(0.5, 0.4)),
    new THREE.MeshBasicMaterial({ map: numberTexture(amount), transparent: true, toneMapped: false }),
  );
  label.position.set(CRATE_W * 0.22, CRATE_H * 0.5, CRATE_D / 2 + 0.014);
  label.renderOrder = 2;

  const heap = HEAP.map(([x, y, z, turn]) => {
    const mesh = new THREE.Mesh(geometry, propMaterial());
    mesh.scale.setScalar(0.44);
    mesh.position.set(x, CRATE_H + y, z);
    mesh.rotation.set(-0.5, turn, 0.2);
    mesh.visible = false;
    group.add(mesh);
    return mesh;
  });

  const shadow = blobShadow(CRATE_W * 1.7, CRATE_D * 2.1, 0.5);
  shadow.position.set(0, -0.04, 0.1);

  group.add(shadow, body, icon, label);
  return { group, body, icon, label, heap, shadow };
}

// ------------------------------------------------------------ the scene ----

// Everything that does not move: the plate under the pile and the tray.
// Returns { group, pads } where pads is the mesh of the tray slots, whose
// material colour is tinted when the tray runs out of room.
export function createStage(layout) {
  const group = new THREE.Group();

  const plate = new THREE.Mesh(
    mergeGeometries([
      paint(new THREE.CylinderGeometry(layout.plate, layout.plate * 0.97, 0.16, 56).translate(0, -0.08, 0), PLATE),
      paint(new THREE.CylinderGeometry(layout.plate + 0.1, layout.plate + 0.02, 0.09, 56).translate(0, -0.2, 0), PLATE_RIM),
    ]),
    matteMaterial({ roughness: 0.55 }),
  );
  plate.receiveShadow = true;
  group.add(plate);

  const ground = blobShadow(layout.plate * 3.1, layout.plate * 3.1, 0.6);
  ground.position.y = -0.26;
  group.add(ground);

  // The tray: an upright tile behind every slot and a ledge to stand on.
  const padParts = [];
  const ledgeParts = [];
  const half = layout.slotPitch / 2 - 0.07;
  for (let i = 0; i < layout.slots; i++) {
    const x = layout.slotX(i);
    const tile = new THREE.ExtrudeGeometry(roundedRect(x - half, layout.slotY - 0.02, x + half, layout.slotY + layout.padHeight, 0.2), { depth: 0.06, bevelEnabled: false, curveSegments: 6 });
    tile.translate(0, 0, layout.front - CRATE_D / 2 - 0.14);
    padParts.push(paint(tile, PAD));
    ledgeParts.push(box(half * 2, 0.09, CRATE_D + 0.16, 0.045, x, layout.slotY - 0.045, layout.front, PAD_LEDGE));
  }
  const pads = new THREE.Mesh(mergeGeometries(padParts), matteMaterial({ roughness: 0.6 }));
  const ledges = new THREE.Mesh(mergeGeometries(ledgeParts), matteMaterial());
  group.add(pads, ledges);

  return { group, pads };
}
