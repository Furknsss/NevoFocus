export type Point = { lat: number; lon: number };
export type Airport = Point & { code: string; name: string; city: string; country: string };
export type WorldCity = Point & { id: string; name: string; country: string };
type AirportRow = [string, string, string, string, number, number];
type CityRow = [string, string, string, number, number];
const TurkishRegions = new Intl.DisplayNames(['tr'], { type: 'region' });
export function countryLabel(code: string): string {
  try { return TurkishRegions.of(code) || code; } catch { return code; }
}
function catalog<T>(name: string, floor: number, parse: (rows: unknown[]) => T[]) {
  let pending: Promise<T[]> | undefined;
  return () => pending ??= fetch(`/study-partner/${name}.json`)
    .then(async (response) => {
      if (!response.ok) throw Error('Catalog unavailable');
      const data: unknown = await response.json();
      if (!Array.isArray(data) || data.length < floor) throw Error('Incomplete catalog');
      return parse(data);
    }).catch((error) => { pending = undefined; throw error; });
}
export const loadAirports = catalog<Airport>('airports', 3000, (rows) =>
  (rows as AirportRow[]).map(([code, name, city, country, lat, lon]) => ({ code, name, city, country, lat, lon })));
export const loadCities = catalog<WorldCity>('cities', 6000, (rows) =>
  (rows as CityRow[]).map(([id, name, country, lat, lon]) => ({ id, name, country, lat, lon })));

export function draw<T>(items: readonly T[], random = Math.random): T {
  return items[Math.min(items.length - 1, Math.max(0, Math.floor(random() * items.length)))];
}
export function preferFresh<T>(items: readonly T[], key: (item: T) => string, seen: readonly string[]): readonly T[] {
  const exclusions = new Set(seen);
  const fresh = items.filter((item) => !exclusions.has(key(item)));
  return fresh.length ? fresh : items;
}
export function drawCountryBalanced<T extends { country: string }>(items: readonly T[], random = Math.random): T {
  const countries = new Map<string, T[]>();
  for (const item of items) {
    const values = countries.get(item.country);
    if (values) values.push(item);
    else countries.set(item.country, [item]);
  }
  return draw(draw(Array.from(countries.values()), random), random);
}
export function readRecent(key: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(saved) ? saved.filter((x) => typeof x === 'string') : [];
  } catch { return []; }
}
export function rememberRecent(key: string, items: readonly string[], limit: number): void {
  try {
    localStorage.setItem(key, JSON.stringify([...new Set([...items, ...readRecent(key)])].slice(0, limit)));
  } catch { /* Optional storage */ }
}
