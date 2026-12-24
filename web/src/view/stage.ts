import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { LANE_LENGTH, lanePoint } from '../sim/lane.ts';

/** Share of the screen covered by the HUD, which the battlefield is framed clear of. */
export interface Insets { top: number; bottom: number }

const PITCH = 0.93;
const FOV = 26;
const LANDSCAPE_YAW = 1.02;
const SHAKE = 0.9;
const MAX_PIXEL_RATIO = 2;
const MARGIN = 0.97;

/**
 * Renderer and camera. On a phone the horde marches up the screen; on a wide screen the camera
 * swings round so it marches from bottom left to top right. Both show the whole battlefield.
 */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 5, 400);
  width = 1;
  height = 1;
  private readonly home = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly frame = framePoints();
  private readonly v = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
  }

  resize(width: number, height: number, insets: Insets): void {
    this.width = width;
    this.height = height;
    this.renderer.setPixelRatio(Math.min(MAX_PIXEL_RATIO, devicePixelRatio));
    this.renderer.setSize(width, height, false);
    const { camera } = this;
    camera.aspect = width / height;
    const yaw = LANDSCAPE_YAW * THREE.MathUtils.smoothstep(camera.aspect, 0.75, 1.35);
    const back = new THREE.Vector3(Math.sin(yaw) * Math.cos(PITCH), Math.sin(PITCH), Math.cos(yaw) * Math.cos(PITCH));
    const middle = new THREE.Vector3(0, 0, 1);
    const tall = 2 * (1 - insets.top - insets.bottom) * MARGIN;
    let near = 20;
    let far = 300;
    let bounds = this.boundsAt(middle, back, far);
    for (let n = 0; n < 24; n++) {
      const distance = (near + far) / 2;
      bounds = this.boundsAt(middle, back, distance);
      if (bounds.max.x - bounds.min.x > 2 * MARGIN || bounds.max.y - bounds.min.y > tall) near = distance;
      else far = distance;
    }
    // Slide the picture, not the camera: a lens shift centres the frame without changing its size.
    const centre = insets.bottom - insets.top;
    camera.projectionMatrix.elements[8] += (bounds.min.x + bounds.max.x) / 2;
    camera.projectionMatrix.elements[9] += (bounds.min.y + bounds.max.y) / 2 - centre;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    this.home.copy(camera.position);
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    this.up.setFromMatrixColumn(camera.matrixWorld, 1);
    this.renderer.shadowMap.needsUpdate = true;
  }

  render(trauma: number, time: number): void {
    const k = trauma * trauma * SHAKE;
    this.camera.position.copy(this.home)
      .addScaledVector(this.right, Math.sin(time * 71) * k)
      .addScaledVector(this.up, Math.sin(time * 83 + 2) * k);
    this.renderer.render(this.scene, this.camera);
  }

  /** World to CSS pixels. */
  project(x: number, y: number, z: number): { x: number; y: number } {
    this.v.set(x, y, z).project(this.camera);
    return { x: (this.v.x * 0.5 + 0.5) * this.width, y: (0.5 - this.v.y * 0.5) * this.height };
  }

  private boundsAt(middle: THREE.Vector3, back: THREE.Vector3, distance: number): THREE.Box3 {
    const { camera } = this;
    camera.position.copy(middle).addScaledVector(back, distance);
    camera.lookAt(middle);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const box = new THREE.Box3();
    for (const p of this.frame) box.expandByPoint(this.v.copy(p).project(camera));
    return box;
  }
}

/** What must be on screen: the road from the rift on, its towers and the castle. */
function framePoints(): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  const at = (s: number, lat: number, y: number) => {
    const p = lanePoint(s, lat);
    points.push(new THREE.Vector3(p.x, y, p.z));
  };
  for (let s = -1; s <= LANE_LENGTH; s += 2) for (const side of [-1, 1]) at(s, side * (CONFIG.lane.halfWidth + 0.6), 0);
  for (const pad of CONFIG.pads) for (const extra of [-1.2, 1.2]) for (const y of [0, 3.5]) at(pad.at, pad.side + extra, y);
  for (const side of [-6, 6]) for (const y of [0, 7.5]) at(LANE_LENGTH + 1, side, y);
  for (const grove of CONFIG.groves) for (const extra of [-2.4, 2.4]) at(grove.at, grove.side + extra, 1);
  at(LANE_LENGTH + 5, 0, 11.5);
  return points;
}
