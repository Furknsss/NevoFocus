import { createWorldPartner, type Partner } from './studyPartnerModel';
import { drawCountryBalanced, preferFresh, type Airport, type Point } from './worldCatalog';
export const FLIGHT_SESSION_KEY = 'nevo-random-flight-session-v1';
export const AIRPORT_HISTORY_KEY = 'nevo-random-flight-airports-v1';
export const ROUTE_HISTORY_KEY = 'nevo-random-flight-routes-v1';
export const flightBands = [
  { id: 'mix', label: 'Karışık', hint: '30 dk–6 sa.', min: 30, max: 360 },
  { id: 'short', label: 'Kısa', hint: '30–90 dk', min: 30, max: 90 },
  { id: 'mid', label: 'Orta', hint: '1,5–3 sa.', min: 95, max: 180 },
  { id: 'long', label: 'Uzun', hint: '3–6 sa.', min: 185, max: 360 },
  { id: 'global', label: 'Kıtalar arası', hint: '6 sa. ve üzeri', min: 365, max: 1600 },
] as const;
export type FlightBand = (typeof flightBands)[number];
export type Route = { from: Airport; to: Airport; distance: number; minutes: number };
export type Flight = Route & { partner?: Partner; deadline: number | null; pausedMs: number | null };
export function createFlightPartner(airport: Airport, recentNames: readonly string[], random = Math.random): Partner {
  return createWorldPartner([{
    id: `flight-${airport.code}`, name: airport.city, country: airport.country, lat: airport.lat, lon: airport.lon,
  }], [], [], recentNames, random);
}

function restoreFlightPartner(value: unknown, airport: Airport): Partner | undefined {
  if (!value || typeof value !== 'object') return;
  const candidate = value as Partial<Partner>;
  if (candidate.cityId !== `flight-${airport.code}` || candidate.countryCode !== airport.country ||
      typeof candidate.name !== 'string' || !candidate.name.trim() || candidate.name.length > 50 ||
      typeof candidate.color !== 'string' || !/^#[a-f0-9]{6}$/i.test(candidate.color)) return;
  return {
    ...createFlightPartner(airport, [], () => 0), name: candidate.name,
    initials: Array.from(candidate.name)[0].toLocaleUpperCase('tr'), color: candidate.color,
  };
}
const radians = (x: number) => x * Math.PI / 180;
export function distanceKm(a: Point, b: Point): number {
  const aLat = radians(a.lat), bLat = radians(b.lat);
  const dLat = bLat - aLat, dLon = radians(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat) * Math.cos(bLat) * Math.sin(dLon / 2) ** 2;
  return 6371.0088 * 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h))));
}
export function flightMinutes(distance: number): number {
  // Illustrative block time, not a real flight schedule: 800 km/h + 22 min for airport phases.
  return Math.round((distance / 800 * 60 + 22) / 5) * 5;
}
export const routeKey = (from: Airport, to: Airport) => [from.code, to.code].sort().join('/');
export function selectRoute(airports: readonly Airport[], band: FlightBand, recentAirports: readonly string[],
  recentRoutes: readonly string[], rng = Math.random): Route | null {
  const routeSet = new Set(recentRoutes);
  const preferred = preferFresh(airports, (a) => a.code, recentAirports);
  // First seek two fresh airports. Relax only airport history before ever relaxing route history.
  const match = (originPool: readonly Airport[], arrivalPool: readonly Airport[], excludeRoutes: boolean) => {
    const possible = originPool.slice();
    while (possible.length) {
      const from = drawCountryBalanced(possible, rng);
      const targets = arrivalPool.flatMap((to) => {
        if (from.code === to.code || (excludeRoutes && routeSet.has(routeKey(from, to)))) return [];
        const distance = distanceKm(from, to);
        const minutes = flightMinutes(distance);
        return distance >= 180 && minutes >= band.min && minutes <= band.max ? [{ to, country: to.country, distance, minutes }] : [];
      });
      if (targets.length) {
        const { to, distance, minutes } = drawCountryBalanced(targets, rng);
        return { from, to, distance, minutes };
      }
      possible.splice(possible.indexOf(from), 1);
    }
    return null;
  };
  return match(preferred, preferred, true) || match(airports, airports, true) || match(airports, airports, false);
}
export const flightRemaining = (flight: Flight, now: number) =>
  Math.max(0, flight.deadline === null ? flight.pausedMs ?? 0 : flight.deadline - now);
export function restoreFlight(raw: string | null): Flight | null {
  try {
    const f = JSON.parse(raw ?? 'null');
    const validAirport = (a: Airport) => a && /^[A-Z]{3}$/.test(a.code) && [a.name, a.city, a.country].every(s => typeof s === 'string')
      && Number.isFinite(a.lat) && Math.abs(a.lat) <= 90 && Number.isFinite(a.lon) && Math.abs(a.lon) <= 180;
    if (!f || !validAirport(f.from) || !validAirport(f.to) || f.from.code === f.to.code) return null;
    const distance = distanceKm(f.from, f.to), minutes = flightMinutes(distance);
    if (distance < 180 || f.minutes !== minutes) return null;
    const validDeadline = Number.isFinite(f.deadline) && f.deadline > 0 && f.pausedMs === null;
    const validPause = f.deadline === null && Number.isFinite(f.pausedMs) && f.pausedMs >= 0 && f.pausedMs <= minutes * 60_000;
    return validDeadline || validPause ? { from: f.from, to: f.to, distance, minutes, deadline: f.deadline, pausedMs: f.pausedMs, partner: restoreFlightPartner(f.partner, f.to) } : null;
  } catch { return null; }
}
export function readableDuration(minutes: number) {
  return minutes < 60 ? `${minutes} dk` : `${Math.floor(minutes / 60)} sa${minutes % 60 ? ` ${minutes % 60} dk` : ''}`;
}
