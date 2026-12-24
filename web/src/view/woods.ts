import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import type { Grove } from '../sim/match.ts';
import { createRng } from '../sim/rng.ts';
import type { Decals } from './decals.ts';
import type { Fx } from './fx.ts';
import { goldenTreeGeometry, unitGeometry } from './models.ts';

const TREES = 16;
const SPREAD = 2.7;
const SEED = 21;

/** Goblins at work around each grove. */
const CREW = { count: 4, radius: 3.3, wander: 0.35, chops: 7, scale: CONFIG.units.goblin.scale };

interface GroveView { mesh: THREE.InstancedMesh; crew: THREE.InstancedMesh; places: THREE.Vector3[]; standing: number }

/** The golden groves and the few goblins picking them. A tree falls for every share of the gold that is gone. */
export class Woods {
  private readonly groves: GroveView[] = [];
  private readonly pose = new THREE.Object3D();

  constructor(scene: THREE.Scene, solid: THREE.Material) {
    const rng = createRng(SEED);
    const geometry = goldenTreeGeometry();
    const goblin = unitGeometry('goblin');
    for (let g = 0; g < CONFIG.groves.length; g++) {
      const mesh = new THREE.InstancedMesh(geometry, solid, TREES);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
      const crew = new THREE.InstancedMesh(goblin, solid, CREW.count);
      crew.frustumCulled = false;
      scene.add(crew);
      // A sunflower's spiral: even, but not a grid.
      const places = Array.from({ length: TREES }, (_, i) => {
        const r = SPREAD * Math.sqrt((i + 0.5) / TREES);
        return new THREE.Vector3(Math.cos(i * 2.4) * r, 0.75 + rng() * 0.4, Math.sin(i * 2.4) * r);
      });
      this.groves.push({ mesh, crew, places, standing: -1 });
    }
  }

  /** True if anything fell or grew, so the shadows need redrawing. */
  update(groves: Grove[], time: number, fx: Fx, decals: Decals): boolean {
    let changed = false;
    this.groves.forEach((view, g) => {
      const grove = groves[g];
      this.work(view.crew, grove, time, decals);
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

  /** They shuffle around the edge of the wood and hack away at it, until it is gone and so are they. */
  private work(crew: THREE.InstancedMesh, grove: Grove, time: number, decals: Decals): void {
    crew.visible = grove.gold > 0;
    if (!crew.visible) return;
    for (let i = 0; i < CREW.count; i++) {
      const angle = (i / CREW.count) * Math.PI * 2 + Math.sin(time * 0.5 + i * 2) * CREW.wander;
      const x = grove.x + Math.cos(angle) * CREW.radius;
      const z = grove.z + Math.sin(angle) * CREW.radius;
      const chop = Math.max(0, Math.sin(time * CREW.chops + i * 1.7));
      this.pose.position.set(x, chop * 0.15, z);
      this.pose.rotation.set(chop * 0.6, Math.atan2(grove.x - x, grove.z - z), 0, 'YXZ');
      this.pose.scale.setScalar(CREW.scale);
      this.pose.updateMatrix();
      crew.setMatrixAt(i, this.pose.matrix);
      decals.shadow(x, z, CREW.scale * 0.52);
    }
    crew.instanceMatrix.needsUpdate = true;
  }
}
