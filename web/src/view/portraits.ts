import * as THREE from 'three';
import type { TowerKind, UnitKind } from '../config.ts';
import { towerGeometry, unitGeometry } from './models.ts';

const SIZE = 220;

/** What has its picture taken. */
const SITTERS = {
  goblin: () => unitGeometry('goblin'),
  brute: () => unitGeometry('brute'),
  imp: () => unitGeometry('imp'),
  jelly: () => unitGeometry('jelly'),
  bat: () => unitGeometry('bat'),
  thief: () => unitGeometry('thief'),
  boss: () => unitGeometry('boss'),
  archer: () => towerGeometry('archer', 1),
  mortar: () => towerGeometry('mortar', 1),
  frost: () => towerGeometry('frost', 1),
  masonry: () => towerGeometry('archer', 3),
} satisfies Record<Exclude<UnitKind, 'jellyling'> | TowerKind | 'masonry', () => THREE.BufferGeometry>;

const TALL = new Set<string>(['archer', 'mortar', 'frost', 'masonry']);

export type Portraits = Record<keyof typeof SITTERS, string>;

/** Card art is a photo of the real model, so a card always looks like what it spawns. */
export function takePortraits(): Portraits {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight('#fff0cf', 2.8);
  sun.position.set(-2, 4, 5);
  scene.add(new THREE.HemisphereLight('#ffffff', '#b58fd0', 2), sun);
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 50);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const shots = {} as Portraits;
  for (const kind of Object.keys(SITTERS) as (keyof typeof SITTERS)[]) {
    const mesh = new THREE.Mesh(SITTERS[kind](), material);
    mesh.rotation.y = -0.45;
    scene.add(mesh);
    const { center, radius } = new THREE.Box3().setFromObject(mesh).getBoundingSphere(new THREE.Sphere());
    // Towers differ at the top, so that is what their picture is of.
    const closeUp = TALL.has(kind) ? 0.62 : 0.88;
    if (TALL.has(kind)) center.y += radius * 0.42;
    camera.position.set(center.x, center.y + radius * 1.4 * closeUp, center.z + radius * 4.2 * closeUp);
    camera.lookAt(center);
    renderer.render(scene, camera);
    shots[kind] = renderer.domElement.toDataURL();
    scene.remove(mesh);
    mesh.geometry.dispose();
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return shots;
}
