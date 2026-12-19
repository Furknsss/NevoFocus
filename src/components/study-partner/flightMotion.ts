import type { Point } from './worldCatalog';

export const FLIGHT_SCAN_MS = 1060;
export const AIRPORT_HOLD_MS = 570;
export const PARTNER_SCAN_MS = 3600;
export type AirframeState = 'airborne' | 'paused' | 'arrived';
export type Airframe = { progress: number; state: AirframeState; deadline?: number; totalMs?: number };

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export function flightProgress(remaining: number, total: number): number {
  return total > 0 ? clamp01(1 - remaining / total) : 0;
}
export const smoothStep = (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); };
export function cameraSweep(start: number, end: number, elapsed: number, duration: number): number {
  const short = ((end - start + 540) % 360 + 360) % 360 - 180;
  const distance = short > 0 ? short - 360 : short + 360;
  return start + distance * smoothStep(elapsed / duration);
}

export function unitFromPoint({ lat, lon }: Point): [number, number, number] {
  const p = lat * Math.PI / 180, t = lon * Math.PI / 180;
  return [Math.cos(p) * Math.cos(t), Math.sin(p), -Math.cos(p) * Math.sin(t)];
}
export function greatCirclePoint(origin: Point, destination: Point, progress: number): Point {
  const t = clamp01(progress);
  if (t === 0) return origin;
  if (t === 1) return destination;
  const a = unitFromPoint(origin), b = unitFromPoint(destination);
  const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const omega = Math.acos(dot);
  let ix = b[0] - a[0] * dot, iy = b[1] - a[1] * dot, iz = b[2] - a[2] * dot;
  let norm = Math.hypot(ix, iy, iz);
  if (norm < 1e-10) {
    if (dot > 0) return origin;
    const [vx, vy, vz] = Math.abs(a[1]) < .9 ? [0, 1, 0] : [1, 0, 0];
    ix = a[1] * vz - a[2] * vy; iy = a[2] * vx - a[0] * vz; iz = a[0] * vy - a[1] * vx;
    norm = Math.hypot(ix, iy, iz);
  }
  const c = Math.cos(omega * t), s = Math.sin(omega * t) / norm;
  const x = a[0] * c + ix * s, y = a[1] * c + iy * s, z = a[2] * c + iz * s;
  return { lat: Math.atan2(y, Math.hypot(x, z)) * 180 / Math.PI, lon: Math.atan2(-z, x) * 180 / Math.PI };
}

// A pixel budget is more predictive than DPR alone on large, high-density tablets.
export function globePixelRatio(width: number, height: number, deviceRatio: number, touch: boolean, quality = 1): number {
  const budget = touch ? 320_000 : 580_000;
  return Math.min(deviceRatio || 1, touch ? 1.45 : 1.75, Math.sqrt(budget / Math.max(1, width * height))) * quality;
}

export function frameFlightProgress(airframe: Airframe, now: number): number {
  if (airframe.state === 'arrived') return 1;
  if (airframe.state === 'airborne' && airframe.deadline !== undefined && airframe.totalMs) {
    return flightProgress(Math.max(0, airframe.deadline - now), airframe.totalMs);
  }
  return clamp01(airframe.progress);
}

// This is the exact equirectangular projection used by world-v2.webp.
// The marker tip and route share these coordinates, including at the date line.
export function airportAtlasPoint({ lat, lon }: Point) {
  return { x: (lon + 180) / 360, y: (90 - lat) / 180 };
}

export function airportAtlasArc(from: Point, to: Point): string {
  let last = from.lon, lon = from.lon;
  return Array.from({ length: 51 }, (_, i) => {
    const at = greatCirclePoint(from, to, i / 50);
    lon += ((at.lon - last + 540) % 360 + 360) % 360 - 180;
    last = at.lon;
    const { x, y } = airportAtlasPoint({ lat: at.lat, lon });
    return `${(x * 1000).toFixed(3)},${(y * 500).toFixed(3)}`;
  }).join(' ');
}
