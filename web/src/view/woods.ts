import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import type { Grove } from '../sim/match.ts';
import { createRng } from '../sim/rng.ts';
import type { Fx } from './fx.ts';
import { goldenTreeGeometry } from './models.ts';

const TREES = 16;
const SPREAD = 2.7;
const SEED = 21;

interface GroveView { mesh: THREE.InstancedMesh; places: THREE.Vector3[]; standing: number }

/** The golden groves. A tree falls for every share of the gold that has been picked. */
export class Woods {
  private readonly groves: GroveView[] = [];

  constructor(scene: THREE.Scene, solid: THREE.Material) {
    const rng = createRng(SEED);
    const geometry = goldenTreeGeometry();
    for (let g = 0; g < CONFIG.groves.length; g++) {
      const mesh = new THREE.InstancedMesh(geometry, solid, TREES);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
      // A sunflower's spiral: even, but not a grid.
      const places = Array.from({ length: TREES }, (_, i) => {
        const r = SPREAD * Math.sqrt((i + 0.5) / TREES);
        return new THREE.Vector3(Math.cos(i * 2.4) * r, 0.75 + rng() * 0.4, Math.sin(i * 2.4) * r);
      });
      this.groves.push({ mesh, places, standing: -1 });
    }
  }

  /** True if anything fell or grew, so the shadows need redrawing. */
  update(groves: Grove[], fx: Fx): boolean {
    let changed = false;
    this.groves.forEach((view, g) => {
      const grove = groves[g];
      const standing = Math.ceil((grove.gold / CONFIG.gold.grove) * TREES);
      if (standing === view.standing) return;
      const m = new THREE.Matrix4();
      view.places.forEach((p, i) => view.mesh.setMatrixAt(i, m.makeScale(p.y, p.y, p.y).setPosition(grove.x + p.x, 0, grove.z + p.z)));
      for (let i = standing; i < view.standing; i++) {
        const p = view.places[i];
        fx.burst(grove.x + p.x, grove.z + p.z, { color: '#ffc21f', count: 9, speed: 3.5, up: 6, size: 0.22, span: 0.7, y: 1 });
        fx.dust(grove.x + p.x, grove.z + p.z, 4, 0.4);
      }
      view.mesh.count = standing;
      view.mesh.instanceMatrix.needsUpdate = true;
      view.standing = standing;
      changed = true;
    });
    return changed;
  }
}
