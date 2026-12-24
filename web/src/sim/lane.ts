import { CONFIG } from '../config.ts';

/**
 * The lane as a table of evenly spaced samples. Units live in lane space (s = distance along
 * it, lat = offset to the right of travel), so following a winding road is just s += v * dt.
 */
const SAMPLE = 0.25;

export interface LanePoint { x: number; z: number; tx: number; tz: number }

function catmullRom(p: [number, number][], i: number, t: number): [number, number] {
  const at = (k: number) => p[Math.max(0, Math.min(p.length - 1, k))];
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  const f = (k: 0 | 1) =>
    0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t
      + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
  return [f(0), f(1)];
}

function resample(points: [number, number][]): { x: Float32Array; z: Float32Array; length: number } {
  const dense: [number, number][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    for (let k = 0; k < 200; k++) dense.push(catmullRom(points, i, k / 200));
  }
  dense.push(points[points.length - 1]);
  const xs = [dense[0][0]];
  const zs = [dense[0][1]];
  let travelled = 0;
  for (let i = 1; i < dense.length; i++) {
    travelled += Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]);
    if (travelled >= xs.length * SAMPLE) {
      xs.push(dense[i][0]);
      zs.push(dense[i][1]);
    }
  }
  return { x: Float32Array.from(xs), z: Float32Array.from(zs), length: (xs.length - 1) * SAMPLE };
}

const table = resample(CONFIG.lane.points);

export const LANE_LENGTH = table.length;

/** World position and unit tangent at (s, lat), written into `out`. */
export function laneAt(s: number, lat: number, out: LanePoint): LanePoint {
  const last = table.x.length - 1;
  const f = Math.max(0, Math.min(last - 0.001, s / SAMPLE));
  const i = Math.floor(f);
  const k = f - i;
  // The tangent spans several samples, which rounds off the steps between them.
  const a = Math.max(0, i - 2);
  const b = Math.min(last, i + 3);
  let tx = table.x[b] - table.x[a];
  let tz = table.z[b] - table.z[a];
  const len = Math.hypot(tx, tz);
  tx /= len;
  tz /= len;
  // Past either end the lane continues straight.
  const over = s < 0 ? s : Math.max(0, s - LANE_LENGTH);
  out.x = table.x[i] + (table.x[i + 1] - table.x[i]) * k + tx * over - tz * lat;
  out.z = table.z[i] + (table.z[i + 1] - table.z[i]) * k + tz * over + tx * lat;
  out.tx = tx;
  out.tz = tz;
  return out;
}

export const lanePoint = (s: number, lat = 0): LanePoint => laneAt(s, lat, { x: 0, z: 0, tx: 0, tz: 0 });
