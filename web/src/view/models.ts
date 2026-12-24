import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TowerKind, UnitKind } from '../config.ts';
import { PALETTE as C } from './palette.ts';

/** Every model is one merged, flat-shaded, vertex-coloured geometry: one draw call each. */
type Vec = [number, number, number];

function part(geo: THREE.BufferGeometry, color: string, at: Vec, scale: Vec | number = 1, rot: Vec = [0, 0, 0]): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale);
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), s));
  const c = new THREE.Color(color);
  const colors = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function build(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  return g;
}

const ball = (detail = 1) => new THREE.IcosahedronGeometry(1, detail);
const box = () => new THREE.BoxGeometry(1, 1, 1);
const cone = (sides = 5) => new THREE.ConeGeometry(1, 1, sides);
const drum = (top: number, bottom: number, h: number, sides = 8) => new THREE.CylinderGeometry(top, bottom, h, sides);

/** Units stand on y = 0 and face +z. */
const UNITS: Record<Exclude<UnitKind, 'jellyling'>, () => THREE.BufferGeometry> = {
  goblin: () => build([
    part(drum(0.12, 0.27, 0.42, 6), C.goblinCloth, [0, 0.24, 0]),
    part(ball(0), C.goblin, [0, 0.6, 0.03], [0.3, 0.26, 0.28]),
    part(cone(4), C.goblin, [-0.38, 0.66, 0], [0.09, 0.42, 0.13], [0, 0, 1.25]),
    part(cone(4), C.goblin, [0.38, 0.66, 0], [0.09, 0.42, 0.13], [0, 0, -1.25]),
    part(box(), C.eye, [-0.11, 0.65, 0.26], [0.1, 0.1, 0.06]),
    part(box(), C.eye, [0.11, 0.65, 0.26], [0.1, 0.1, 0.06]),
    part(box(), C.horn, [0.29, 0.42, 0.22], [0.07, 0.07, 0.5], [-0.5, 0, 0]),
  ]),
  brute: () => build([
    part(ball(1), C.brute, [0, 0.36, 0], [0.5, 0.42, 0.5]),
    part(drum(0.5, 0.56, 0.12, 9), C.bruteDark, [0, 0.07, 0]),
    part(new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), C.bruteDark, [0, 0.5, 0], [0.4, 0.42, 0.4]),
    part(drum(0.42, 0.44, 0.1, 8), C.gold, [0, 0.55, 0]),
    part(cone(5), C.horn, [0, 1.02, 0], [0.11, 0.32, 0.11]),
    part(cone(4), C.horn, [-0.46, 0.72, 0], [0.1, 0.32, 0.1], [0, 0, 0.8]),
    part(cone(4), C.horn, [0.46, 0.72, 0], [0.1, 0.32, 0.1], [0, 0, -0.8]),
    part(box(), C.eye, [-0.16, 0.38, 0.45], [0.13, 0.1, 0.1]),
    part(box(), C.eye, [0.16, 0.38, 0.45], [0.13, 0.1, 0.1]),
  ]),
  imp: () => build([
    part(ball(0), C.imp, [0, 0.2, 0], [0.26, 0.24, 0.24]),
    part(ball(0), C.imp, [0, 0.5, 0.05], [0.34, 0.24, 0.3]),
    part(box(), C.eye, [-0.11, 0.53, 0.29], [0.1, 0.1, 0.06]),
    part(box(), C.eye, [0.11, 0.53, 0.29], [0.1, 0.1, 0.06]),
    part(box(), C.imp, [-0.25, 0.62, 0], [0.07, 0.42, 0.07], [0, 0, 0.25]),
    part(box(), C.imp, [0.25, 0.62, 0], [0.07, 0.42, 0.07], [0, 0, -0.25]),
    part(ball(1), C.bomb, [0, 0.93, 0], 0.24),
    part(drum(0.25, 0.25, 0.1, 8), C.fuse, [0, 0.93, 0]),
    part(box(), C.horn, [0.06, 1.2, 0], [0.05, 0.16, 0.05], [0, 0, -0.4]),
    part(ball(0), C.fuse, [0.11, 1.32, 0], 0.13),
  ]),
  jelly: () => build([
    part(ball(1), C.jelly, [0, 0.36, 0], [0.4, 0.4, 0.4]),
    part(drum(0.38, 0.46, 0.1, 9), C.jelly, [0, 0.06, 0]),
    part(ball(0), C.jellyLight, [-0.12, 0.62, 0.1], [0.15, 0.1, 0.13]),
    part(box(), C.jellyCore, [-0.13, 0.4, 0.37], [0.1, 0.16, 0.06]),
    part(box(), C.jellyCore, [0.13, 0.4, 0.37], [0.1, 0.16, 0.06]),
    part(box(), C.jellyCore, [0, 0.24, 0.38], [0.18, 0.05, 0.05]),
  ]),
  bat: () => build([
    part(ball(0), C.bat, [0, 0.4, 0], [0.27, 0.25, 0.3]),
    ...[-1, 1].flatMap((side) => [
      part(cone(3), C.batWing, [side * 0.5, 0.46, -0.05], [0.3, 0.62, 0.07], [Math.PI / 2, 0, side * 1.35]),
      part(cone(4), C.bat, [side * 0.14, 0.68, 0.02], [0.08, 0.24, 0.08]),
      part(box(), C.eye, [side * 0.11, 0.45, 0.27], [0.1, 0.09, 0.05]),
      part(cone(3), C.horn, [side * 0.07, 0.26, 0.27], [0.04, 0.14, 0.04], [Math.PI, 0, 0]),
    ]),
  ]),
  thief: () => build([
    part(drum(0.13, 0.28, 0.46, 6), C.thief, [0, 0.25, 0]),
    part(cone(6), C.thief, [0, 0.7, -0.02], [0.29, 0.56, 0.29], [-0.18, 0, 0]),
    part(ball(0), C.thiefDark, [0, 0.58, 0.08], [0.2, 0.18, 0.19]),
    part(box(), C.eye, [-0.08, 0.6, 0.25], [0.09, 0.06, 0.05]),
    part(box(), C.eye, [0.08, 0.6, 0.25], [0.09, 0.06, 0.05]),
    part(ball(0), C.gold, [-0.2, 0.44, -0.26], [0.23, 0.25, 0.21]),
  ]),
  boss: () => build([
    part(box(), C.bossDark, [-0.2, 0.14, 0], [0.22, 0.3, 0.3]),
    part(box(), C.bossDark, [0.2, 0.14, 0], [0.22, 0.3, 0.3]),
    part(ball(1), C.boss, [0, 0.58, 0], [0.5, 0.42, 0.38]),
    part(drum(0.45, 0.47, 0.12, 9), C.gold, [0, 0.38, 0], [1, 1, 0.8]),
    part(ball(0), C.bossDark, [-0.5, 0.82, 0], [0.24, 0.2, 0.26]),
    part(ball(0), C.bossDark, [0.5, 0.82, 0], [0.24, 0.2, 0.26]),
    part(cone(4), C.horn, [-0.56, 1.04, 0], [0.07, 0.24, 0.07], [0, 0, 0.3]),
    part(cone(4), C.horn, [0.56, 1.04, 0], [0.07, 0.24, 0.07], [0, 0, -0.3]),
    part(ball(1), C.boss, [0, 1.06, 0.1], [0.27, 0.24, 0.25]),
    part(cone(5), C.horn, [-0.28, 1.3, 0.08], [0.09, 0.42, 0.09], [0, 0, 0.6]),
    part(cone(5), C.horn, [0.28, 1.3, 0.08], [0.09, 0.42, 0.09], [0, 0, -0.6]),
    part(box(), C.eye, [-0.11, 1.11, 0.33], [0.11, 0.06, 0.06], [0, 0, -0.3]),
    part(box(), C.eye, [0.11, 1.11, 0.33], [0.11, 0.06, 0.06], [0, 0, 0.3]),
    part(box(), C.horn, [0, 0.95, 0.34], [0.24, 0.06, 0.05]),
    part(box(), C.boss, [-0.6, 0.5, 0.1], [0.17, 0.5, 0.2]),
    part(box(), C.boss, [0.6, 0.55, 0.2], [0.17, 0.42, 0.2], [-0.6, 0, 0]),
    part(drum(0.16, 0.07, 0.95, 6), C.door, [0.62, 0.78, 0.55], 1, [0.7, 0, 0]),
    part(drum(0.2, 0.2, 0.1, 6), C.steel, [0.62, 1, 0.73], 1, [0.7, 0, 0]),
  ]),
};

export const unitGeometry = (kind: UnitKind): THREE.BufferGeometry => UNITS[kind === 'jellyling' ? 'jelly' : kind]();

function crenels(radius: number, y: number, n: number): THREE.BufferGeometry[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return part(box(), C.wall, [Math.sin(a) * radius, y, Math.cos(a) * radius], [0.3, 0.32, 0.2], [0, a, 0]);
  });
}

function flag(x: number, y: number, z: number, size = 1, color: string = C.banner): THREE.BufferGeometry[] {
  return [
    part(drum(0.035, 0.035, 0.9, 4), C.gold, [x, y + 0.45 * size, z], size),
    part(cone(3), color, [x + 0.32 * size, y + 0.72 * size, z], [0.2 * size, 0.6 * size, 0.04], [0, 0, -Math.PI / 2]),
  ];
}

/** Level 3 is taller, gilded and flies a flag; level 2 sits between. */
export function towerGeometry(kind: TowerKind, level: number): THREE.BufferGeometry {
  const h = 1.5 + level * 0.45;
  const parts = [
    part(drum(1.12, 1.22, 0.28, 10), C.wallShade, [0, 0.14, 0]),
    part(drum(0.78, 0.95, h, 10), C.wall, [0, h / 2 + 0.2, 0]),
  ];
  for (let i = 1; i < level; i++) parts.push(part(drum(0.93, 0.95, 0.17, 10), C.gold, [0, 0.35 + i * 0.6, 0]));
  if (kind === 'archer') {
    parts.push(
      part(drum(1, 0.8, 0.32, 10), C.wallShade, [0, h + 0.35, 0]),
      ...crenels(0.9, h + 0.62, 6),
      part(drum(0.42, 0.42, 0.7, 6), C.wood, [0, h + 0.8, 0]),
      part(cone(8), level === 3 ? C.roofDark : C.roof, [0, h + 1.75, 0], [1.12, 1.35, 1.12]),
      part(ball(0), C.gold, [0, h + 2.45, 0], 0.14),
      ...(level === 3 ? flag(0, h + 2.4, 0) : []),
    );
  } else if (kind === 'mortar') {
    parts.push(
      part(drum(1.12, 0.85, 0.42, 10), C.roof, [0, h + 0.35, 0]),
      ...crenels(1, h + 0.68, 8),
      part(drum(0.62, 0.44, 1.15, 9), C.iron, [0, h + 0.95, 0.12], 1, [0.35, 0, 0]),
      part(drum(0.7, 0.7, 0.2, 9), level === 3 ? C.gold : C.steel, [0, h + 1.42, 0.29], 1, [0.35, 0, 0]),
      part(drum(0.48, 0.48, 0.04, 9), C.ink, [0, h + 1.53, 0.33], 1, [0.35, 0, 0]),
    );
  } else {
    parts.push(
      part(drum(0.95, 0.75, 0.3, 10), C.roof, [0, h + 0.3, 0]),
      part(new THREE.OctahedronGeometry(1), C.ice, [0, h + 1.35, 0], [0.48, 1, 0.48]),
      ...[0, 1, 2, 3].map((i) => {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        return part(new THREE.OctahedronGeometry(1), C.iceDeep, [Math.sin(a) * 0.68, h + 0.72, Math.cos(a) * 0.68], [0.2, 0.52, 0.2], [Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4]);
      }),
      ...(level === 3 ? [part(drum(1, 1, 0.14, 10), C.gold, [0, h + 0.5, 0])] : []),
    );
  }
  return build(parts);
}

export const scaffoldGeometry = (): THREE.BufferGeometry => build([
  ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => part(box(), C.wood, [x * 1.05, 1.3, z * 1.05], [0.14, 2.6, 0.14])),
  ...[0.8, 1.7, 2.5].flatMap((y) => [
    part(box(), C.wood, [0, y, 1.05], [2.4, 0.12, 0.12]), part(box(), C.wood, [0, y, -1.05], [2.4, 0.12, 0.12]),
    part(box(), C.wood, [1.05, y, 0], [0.12, 0.12, 2.4]), part(box(), C.wood, [-1.05, y, 0], [0.12, 0.12, 2.4]),
  ]),
]);

export const padGeometry = (): THREE.BufferGeometry => build([
  part(drum(1.3, 1.4, 0.14, 10), C.wallShade, [0, 0.07, 0]),
  part(drum(1, 1, 0.05, 10), C.rock, [0, 0.16, 0]),
]);

export const rubbleGeometry = (): THREE.BufferGeometry => build(
  [[0.3, 0.2, 0.5], [-0.5, 0.18, 0.2], [0.1, 0.24, -0.4], [0.6, 0.12, -0.2], [-0.3, 0.14, -0.6], [-0.1, 0.32, 0.1]].map(([x, y, z], i) =>
    part(box(), i % 3 === 0 ? C.roof : C.wall, [x, y + 0.1, z], [0.45, 0.36, 0.4], [i, i * 2, i * 3])),
);

function castleTower(x: number, z: number, h: number, r: number): THREE.BufferGeometry[] {
  return [
    part(drum(r, r * 1.1, h, 10), C.wall, [x, h / 2, z]),
    part(drum(r * 1.25, r, 0.5, 10), C.wallShade, [x, h + 0.2, z]),
    part(cone(10), C.roof, [x, h + 0.4 + r * 1.35, z], [r * 1.4, r * 2.7, r * 1.4]),
    part(ball(0), C.gold, [x, h + 0.5 + r * 2.7, z], 0.2),
    part(box(), C.roofDark, [x, h * 0.72, z + r * 0.98], [0.34, 0.75, 0.2]),
  ];
}

function battlement(x: number, y: number, z: number, length: number, depth: number, turned = false): THREE.BufferGeometry[] {
  const n = Math.floor(length / 0.95);
  const parts = [part(box(), C.wall, [x, y / 2, z], turned ? [depth, y, length] : [length, y, depth])];
  for (let i = 0; i < n; i++) {
    const o = ((i + 0.5) / n - 0.5) * length;
    parts.push(part(box(), C.wallShade, turned ? [x, y + 0.2, z + o] : [x + o, y + 0.2, z], turned ? [depth + 0.1, 0.42, 0.5] : [0.5, 0.42, depth + 0.1]));
  }
  return parts;
}

/** The door is at the origin, facing +z; the keep stands behind it. */
export const castleGeometry = (): THREE.BufferGeometry => build([
  ...battlement(0, 2.9, -0.6, 10.5, 1),
  ...battlement(-5.2, 2.7, -4, 6.8, 0.9, true),
  ...battlement(5.2, 2.7, -4, 6.8, 0.9, true),
  ...castleTower(-5.2, -0.5, 4.2, 1.15),
  ...castleTower(5.2, -0.5, 4.2, 1.15),
  ...castleTower(-5.2, -7.5, 5, 1.1),
  ...castleTower(5.2, -7.5, 5, 1.1),
  part(box(), C.wall, [0, 2.8, -5], [5.6, 5.6, 4.6]),
  part(box(), C.wallShade, [0, 5.75, -5], [6, 0.4, 5]),
  ...castleTower(-2.4, -3.2, 6, 0.75),
  ...castleTower(2.4, -3.2, 6, 0.75),
  ...castleTower(0, -5.2, 7.6, 1.45),
  ...flag(0, 12, -5.2, 1.8, C.gold),
  ...flag(-5.2, 7.6, -0.5, 1.2),
  ...flag(5.2, 7.6, -0.5, 1.2),
  part(drum(1.35, 1.35, 0.5, 12), C.gold, [0, 1.7, -0.02], 1, [Math.PI / 2, 0, 0]),
  part(box(), C.gold, [0, 0.85, -0.02], [2.7, 1.7, 0.5]),
  part(drum(1.1, 1.1, 0.5, 12), C.door, [0, 1.7, 0.06], 1, [Math.PI / 2, 0, 0]),
  part(box(), C.door, [0, 0.85, 0.06], [2.2, 1.7, 0.5]),
  part(box(), C.banner, [-3.1, 1.75, -0.04], [0.8, 1.7, 0.1]),
  part(box(), C.banner, [3.1, 1.75, -0.04], [0.8, 1.7, 0.1]),
  part(ball(0), C.gold, [-3.1, 1.9, 0.02], [0.22, 0.22, 0.08]),
  part(ball(0), C.gold, [3.1, 1.9, 0.02], [0.22, 0.22, 0.08]),
]);

/** Everything of the outer wall but the gate itself. `half` = half the opening. */
export const wallGeometry = (half: number): THREE.BufferGeometry => build([
  ...battlement(-half - 10.4, 2, 0, 18.5, 0.8),
  ...battlement(half + 13.4, 2, 0, 24.5, 0.8),
  ...castleTower(-half - 0.7, 0, 3, 0.8),
  ...castleTower(half + 0.7, 0, 3, 0.8),
]);

export const gateGeometry = (half: number): THREE.BufferGeometry => build([
  part(box(), C.wood, [0, 1.25, 0], [half * 2, 2.5, 0.45]),
  ...[0.55, 1.95].map((y) => part(box(), C.iron, [0, y, 0.05], [half * 2, 0.24, 0.5])),
  ...[-0.75, -0.375, 0, 0.375, 0.75].map((x) => part(box(), C.door, [x * half, 1.25, 0.03], [0.12, 2.5, 0.48])),
  part(ball(0), C.gold, [0, 1.3, 0.3], [0.5, 0.5, 0.16]),
  part(box(), C.wallShade, [0, 2.75, 0], [half * 2, 0.5, 0.8]),
]);

/** Broken road and horns around the rift, leaning away from it. */
export const riftRimGeometry = (radius: number): THREE.BufferGeometry => build(
  Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    const at = (r: number, y: number): Vec => [Math.sin(a) * r, y, Math.cos(a) * r];
    const lean: Vec = [Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5];
    return i % 4 === 2
      ? [part(cone(5), C.ink, at(radius + 0.5, 0.2), [0.5, 0.7, 0.5]), part(cone(5), C.horn, at(radius + 0.75, 1), [0.27, 2, 0.27], lean)]
      : [part(ball(0), i % 2 ? C.ink : C.bossDark, at(radius + 0.35, 0.1), [0.55, 0.3 + (i % 3) * 0.12, 0.5], [i, i * 2, i])];
  }).flat(),
);

const treeOf = (leaf: string, light: string): THREE.BufferGeometry => build([
  part(drum(0.14, 0.2, 0.7, 5), C.trunk, [0, 0.35, 0]),
  part(cone(7), leaf, [0, 1.15, 0], [0.95, 1.4, 0.95]),
  part(cone(7), light, [0, 1.95, 0], [0.68, 1.2, 0.68]),
]);
export const treeGeometry = (): THREE.BufferGeometry => treeOf(C.leaf, C.leafLight);
export const goldenTreeGeometry = (): THREE.BufferGeometry => treeOf(C.goldLeaf, C.goldLeafLight);

/** The kingdom's money on the move, facing +z. */
export const wagonGeometry = (): THREE.BufferGeometry => build([
  part(box(), C.wood, [0, 0.62, -0.3], [1.15, 0.5, 1.6]),
  part(box(), C.roof, [0, 0.42, -0.3], [1.25, 0.16, 1.7]),
  part(ball(0), C.gold, [0, 1, -0.3], [0.52, 0.42, 0.72]),
  part(ball(0), C.goldLeafLight, [0.15, 1.2, -0.5], 0.26),
  ...[-0.62, 0.62].flatMap((x) => [-0.8, 0.25].map((z) => part(drum(0.34, 0.34, 0.14, 8), C.door, [x, 0.34, z], 1, [0, 0, Math.PI / 2]))),
  part(box(), C.wall, [0, 0.72, 1.15], [0.42, 0.46, 0.85]),
  part(box(), C.wall, [0, 1.08, 1.62], [0.28, 0.42, 0.36]),
  ...[-0.14, 0.14].flatMap((x) => [0.85, 1.45].map((z) => part(box(), C.wallShade, [x, 0.26, z], [0.12, 0.52, 0.12]))),
  ...flag(0, 0.9, -1, 1.1),
]);

export const rockGeometry = (): THREE.BufferGeometry => build([part(ball(0), C.rock, [0, 0.15, 0], [0.45, 0.32, 0.38])]);
