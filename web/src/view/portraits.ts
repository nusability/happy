import * as THREE from 'three';
import type { UnitKind } from '../config.ts';
import { unitGeometry } from './models.ts';

const SIZE = 220;

/** Card art is a photo of the real model, so a card always looks like what it spawns. */
export function takePortraits<K extends UnitKind>(kinds: K[]): Record<K, string> {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight('#fff0cf', 2.8);
  sun.position.set(-2, 4, 5);
  scene.add(new THREE.HemisphereLight('#ffffff', '#b58fd0', 2), sun);
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 50);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const shots = {} as Record<K, string>;
  for (const kind of kinds) {
    const mesh = new THREE.Mesh(unitGeometry(kind), material);
    mesh.rotation.y = -0.45;
    scene.add(mesh);
    const { center, radius } = new THREE.Box3().setFromObject(mesh).getBoundingSphere(new THREE.Sphere());
    camera.position.set(center.x, center.y + radius * 1.4, center.z + radius * 4.2);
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
