import * as THREE from 'three';

/** What the decal shader draws inside a decal's circle. */
export const Mark = { disc: 0, ring: 1, telegraph: 2, splat: 3, vortex: 4 } as const;
type MarkKind = (typeof Mark)[keyof typeof Mark];

const CAPACITY = 2600;
const COLORS = new Map<string, THREE.Color>();

function colorOf(hex: string): THREE.Color {
  let c = COLORS.get(hex);
  if (!c) COLORS.set(hex, c = new THREE.Color(hex));
  return c;
}

/**
 * Flat circles on the ground, immediate mode: everyone redraws theirs each frame and they all go
 * out in one draw call. Unit shadows are decals too, which is far cheaper than shadow-mapping a horde.
 */
export class Decals {
  private readonly place = attribute(4);
  private readonly look = attribute(2);
  private readonly tint = attribute(4);
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private n = 0;

  constructor(scene: THREE.Scene) {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1]), 3));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('aPlace', this.place);
    geometry.setAttribute('aLook', this.look);
    geometry.setAttribute('aColor', this.tint);
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
  }

  begin(): void { this.n = 0; }

  shadow(x: number, z: number, radius: number): void { this.add(Mark.disc, x, z, radius, 0, '#17351f', 0.38); }

  add(mark: MarkKind, x: number, z: number, radius: number, progress: number, color: string, alpha: number): void {
    if (this.n >= CAPACITY) return;
    const i = this.n++;
    const c = colorOf(color);
    this.place.setXYZW(i, x, 0.06, z, radius);
    this.look.setXY(i, mark, progress);
    this.tint.setXYZW(i, c.r, c.g, c.b, alpha);
  }

  end(): void {
    this.mesh.geometry.instanceCount = this.n;
    for (const a of [this.place, this.look, this.tint]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
  }
}

function attribute(size: number): THREE.InstancedBufferAttribute {
  return new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * size), size).setUsage(THREE.DynamicDrawUsage);
}

const VERTEX = /* glsl */ `
attribute vec4 aPlace;
attribute vec2 aLook;
attribute vec4 aColor;
varying vec2 vUv;
varying vec2 vLook;
varying vec4 vColor;
varying float vSeed;
void main() {
  vUv = position.xz;
  vLook = aLook;
  vColor = aColor;
  vSeed = fract(aPlace.x * 3.7 + aPlace.z * 5.3) * 6.28;
  gl_Position = projectionMatrix * viewMatrix * vec4(aPlace.x + position.x * aPlace.w, aPlace.y, aPlace.z + position.z * aPlace.w, 1.0);
}`;

const FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec2 vLook;
varying vec4 vColor;
varying float vSeed;
void main() {
  float r = length(vUv);
  float angle = atan(vUv.y, vUv.x);
  float soft = fwidth(r) * 1.5;
  float a = 0.0;
  if (vLook.x < 0.5) a = 1.0 - smoothstep(0.6, 1.0, r);
  else if (vLook.x < 1.5) a = smoothstep(0.72, 0.9, r) * (1.0 - smoothstep(1.0 - soft, 1.0, r));
  else if (vLook.x < 2.5) {
    // The rim is where it will hit; the filling disc is how soon.
    float rim = smoothstep(0.86 - soft, 0.86, r) * (1.0 - smoothstep(1.0 - soft, 1.0, r));
    float fill = 1.0 - smoothstep(vLook.y - soft, vLook.y, r);
    a = max(rim, max(0.22, fill * 0.6) * (1.0 - smoothstep(1.0 - soft, 1.0, r)));
  } else if (vLook.x > 3.5) {
    // Arms wind into a dark throat; the progress is the turn of the whole thing.
    float arms = 0.5 + 0.5 * sin(angle * 4.0 + 9.0 * sqrt(r) - vLook.y);
    float fine = 0.5 + 0.5 * sin(angle * 7.0 + 15.0 * sqrt(r) - vLook.y * 1.7);
    float heat = smoothstep(0.12, 0.8, r) * (0.35 + 0.65 * arms) + 0.25 * fine * r;
    vec3 hot = mix(vec3(0.05, 0.0, 0.1), vColor.rgb, clamp(heat, 0.0, 1.0));
    hot = mix(hot, vec3(1.0), smoothstep(0.86, 1.0, r) * 0.75 + 0.35 * arms * fine * r);
    gl_FragColor = vec4(hot, vColor.a * (1.0 - smoothstep(1.0 - soft, 1.0, r)));
    #include <colorspace_fragment>
    return;
  } else {
    float edge = 0.72 + 0.14 * sin(angle * 5.0 + vSeed) + 0.1 * sin(angle * 9.0 + vSeed * 2.0);
    a = 1.0 - smoothstep(edge - soft, edge, r);
  }
  if (a <= 0.003) discard;
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
  #include <colorspace_fragment>
}`;
