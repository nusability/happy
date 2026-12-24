import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { LANE_LENGTH, lanePoint } from '../sim/lane.ts';
import { createRng } from '../sim/rng.ts';
import { rockGeometry, treeGeometry } from './models.ts';
import { PALETTE as C } from './palette.ts';

const GROUND = 280;
/** The road is drawn this far back before the lane begins: past any screen edge. */
const ROAD_FROM = -25;
const SCENERY_SEED = 7;

/** The parts of the world that never change: light, ground, road and woods. */
export function buildScenery(scene: THREE.Scene, solid: THREE.Material): void {
  scene.background = new THREE.Color(C.sky);
  scene.add(new THREE.HemisphereLight('#f3fbff', '#8fbf7a', 1.9));
  const sun = new THREE.DirectionalLight('#fff0cf', 2.5);
  sun.position.set(-16, 30, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 90 });
  sun.shadow.normalBias = 0.06;
  scene.add(sun);

  scene.add(ground(), ribbon(CONFIG.lane.halfWidth + 0.75, C.sandEdge, 0.015), ribbon(CONFIG.lane.halfWidth + 0.3, C.sand, 0.03));

  plant(scene, solid);
}

function plant(scene: THREE.Scene, solid: THREE.Material): void {
  const rng = createRng(SCENERY_SEED);
  const gate = lanePoint(CONFIG.lane.gateAt);
  const road = Array.from({ length: Math.ceil(LANE_LENGTH - ROAD_FROM) }, (_, i) => lanePoint(ROAD_FROM + i));
  const pads = CONFIG.pads.map((p) => lanePoint(p.at, p.side));
  const groves = CONFIG.groves.map((g) => lanePoint(g.at, g.side));
  const end = lanePoint(LANE_LENGTH);
  const near = (x: number, z: number, points: { x: number; z: number }[], d: number) => points.some((p) => Math.hypot(p.x - x, p.z - z) < d);
  const trees: THREE.Matrix4[] = [];
  const rocks: THREE.Matrix4[] = [];
  for (let n = 0; n < 3600; n++) {
    const x = (rng() - 0.5) * 150;
    const z = (rng() - 0.5) * 130;
    const scale = 0.8 + rng() * 0.75;
    const wallDistance = Math.abs((x - gate.x) * gate.tx + (z - gate.z) * gate.tz);
    if (near(x, z, road, 5) || near(x, z, pads, 2.8) || near(x, z, groves, 3.6) || wallDistance < 1.6) continue;
    if (Math.abs(x - end.x) < 8 && z < end.z + 3 && z > end.z - 11) continue;
    const m = new THREE.Matrix4().makeRotationY(rng() * 6).scale(new THREE.Vector3(scale, scale, scale)).setPosition(x, 0, z);
    if (rng() < 0.12) rocks.push(m);
    else if (near(x, z, road, 7.5) ? rng() < 0.25 : rng() < 0.6) trees.push(m);
  }
  const models: [THREE.BufferGeometry, THREE.Matrix4[]][] = [[treeGeometry(), trees], [rockGeometry(), rocks]];
  for (const [geometry, places] of models) {
    const mesh = new THREE.InstancedMesh(geometry, solid, places.length);
    places.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = true;
    scene.add(mesh);
  }
}

function ground(): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(GROUND, GROUND, 180, 180).rotateX(-Math.PI / 2);
  const p = geometry.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const [mid, light, dark] = [C.grass, C.grassLight, C.grassDark].map((c) => new THREE.Color(c));
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const n = Math.sin(x * 0.31 + Math.sin(z * 0.23) * 2) * Math.cos(z * 0.27 + Math.sin(x * 0.19) * 2);
    c.copy(mid).lerp(n > 0 ? light : dark, Math.abs(n) * 0.75);
    c.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.receiveShadow = true;
  return mesh;
}

function ribbon(halfWidth: number, color: string, y: number): THREE.Mesh {
  const positions: number[] = [];
  const index: number[] = [];
  let row = 0;
  for (let s = ROAD_FROM; s <= LANE_LENGTH + 0.5; s += 0.5, row++) {
    const wobble = halfWidth + Math.sin(s * 1.9) * 0.08;
    for (const side of [-1, 1]) {
      const p = lanePoint(s, side * wobble);
      positions.push(p.x, y, p.z);
    }
    if (row > 0) {
      const a = (row - 1) * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }));
  mesh.receiveShadow = true;
  return mesh;
}
