import { countryLabel, draw, drawCountryBalanced, preferFresh, type WorldCity } from './worldCatalog';

const people = [
  { name: 'Léa', city: 'Lyon', country: 'Fransa', lat: 45.76, lon: 4.84, initials: 'L', color: '#9279f5' },
  { name: 'Sora', city: 'Kyoto', country: 'Japonya', lat: 35.01, lon: 135.77, initials: 'S', color: '#f28e9c' },
  { name: 'Inês', city: 'Porto', country: 'Portekiz', lat: 41.15, lon: -8.61, initials: 'I', color: '#63cbb7' },
  { name: 'Mateo', city: 'Buenos Aires', country: 'Arjantin', lat: -34.60, lon: -58.38, initials: 'M', color: '#78a8f4' },
  { name: 'Nour', city: 'Tunis', country: 'Tunus', lat: 36.81, lon: 10.18, initials: 'N', color: '#e0ad67' },
  { name: 'Freja', city: 'Kopenhag', country: 'Danimarka', lat: 55.68, lon: 12.57, initials: 'F', color: '#77bccd' },
  { name: 'Mina', city: 'Seul', country: 'Güney Kore', lat: 37.57, lon: 126.98, initials: 'M', color: '#df8bb9' },
  { name: 'Amir', city: 'Kuala Lumpur', country: 'Malezya', lat: 3.14, lon: 101.69, initials: 'A', color: '#8bca8b' },
] as const;
export type Partner = {
  name: string; city: string; country: string; lat: number; lon: number; initials: string; color: string;
  cityId?: string; countryCode?: string;
};
export const CITY_HISTORY_KEY = 'nevo-partner-cities-v2';
export const COUNTRY_HISTORY_KEY = 'nevo-partner-countries-v2';
export const NAME_HISTORY_KEY = 'nevo-partner-names-v2';
const namePools: [string[], string[]][] = [
  [['TR', 'AZ'], ['Deniz', 'Elif', 'Ege', 'Asya', 'Ada', 'Ekin', 'Defne', 'Arda', 'Aylin', 'Eylül', 'Duru', 'Kaan']],
  [['FR', 'BE', 'LU', 'MC'], ['Léa', 'Camille', 'Jules', 'Inès', 'Sacha', 'Lina', 'Émile', 'Clara', 'Noé', 'Lou', 'Hugo', 'Nina']],
  [['ES', 'AR', 'MX', 'CO', 'CL', 'PE', 'UY', 'EC', 'BO', 'VE', 'CR', 'PA', 'DO', 'CU', 'GT'], ['Mateo', 'Lucía', 'Sofía', 'Álex', 'Irene', 'Nico', 'Vera', 'Gael', 'Alma', 'Daniela', 'Hugo', 'Valeria']],
  [['PT', 'BR'], ['Inês', 'Rafael', 'Lara', 'Tiago', 'Eva', 'Caio', 'Luísa', 'Davi', 'Maria', 'Tomás', 'Lia', 'Luna']],
  [['JP'], ['Sora', 'Hana', 'Yuki', 'Ren', 'Mio', 'Nagi', 'Akari', 'Haru', 'Rin', 'Aoi', 'Mei', 'Riko']],
  [['KR'], ['Mina', 'Jisoo', 'Hana', 'Jun', 'Yuna', 'Jin', 'Soo', 'Doyun', 'Minseo', 'Haeun', 'Yejin', 'Jiwon']],
  [['DK', 'NO', 'SE', 'FI', 'IS'], ['Freja', 'Alva', 'Signe', 'Linnea', 'Iben', 'Elias', 'Liv', 'Viggo', 'Eira', 'Ida', 'Siv', 'Maja']],
  [['TN', 'EG', 'MA', 'JO', 'LB', 'AE', 'SA', 'QA', 'OM', 'KW', 'DZ', 'IQ'], ['Nour', 'Amir', 'Mariam', 'Zein', 'Lina', 'Hadi', 'Malak', 'Yara', 'Farah', 'Rami', 'Aya', 'Salma']],
  [['IN', 'NP', 'LK', 'BD', 'PK'], ['Mira', 'Diya', 'Ishan', 'Aarav', 'Anya', 'Nila', 'Riya', 'Adi', 'Tara', 'Neel', 'Zara', 'Sara']],
  [['MY', 'ID', 'BN'], ['Amir', 'Ayu', 'Nadia', 'Rani', 'Dian', 'Amin', 'Lina', 'Riz', 'Farah', 'Rina', 'Nisa', 'Dara']],
  [['DE', 'AT', 'CH'], ['Leni', 'Emil', 'Mila', 'Finn', 'Frida', 'Theo', 'Lea', 'Mats', 'Nora', 'Lina', 'Lotta', 'Noah']],
];
const globalNames = ['Ari','Sam','Mika','Eli','Nina','Kai','Nora','Maya','Milo','Alex','Luna','Robin','Rio','Lea','Kim','Mira','Rae','Noa','Mia','Zoe','Lio','Sky','Remy','Ava','Ira','Eden','June','Nia','Jules','Sol','Nova','Aya'];
export function createWorldPartner(cities: readonly WorldCity[], recentCities: readonly string[],
  recentCountries: readonly string[], recentNames: readonly string[], random = Math.random): Partner {
  const differentCities = preferFresh(cities, (c) => c.id, recentCities);
  const city = drawCountryBalanced(preferFresh(differentCities, (c) => c.country, recentCountries), random);
  const localNames = namePools.find(([countries]) => countries.includes(city.country))?.[1];
  const pool = localNames?.some((name) => !recentNames.includes(name)) ? localNames : [...(localNames ?? []), ...globalNames];
  const name = draw(preferFresh(pool, (x) => x, recentNames), random);
  return {
    name, city: city.name, country: countryLabel(city.country), lat: city.lat, lon: city.lon,
    initials: Array.from(name)[0].toLocaleUpperCase('tr'), color: draw(people, random).color, cityId: city.id, countryCode: city.country,
  };
}
export type PartnerSession = { partner: Partner; minutes: number; goal: string; deadline: number | null; pausedMs: number | null };
export const PARTNER_SESSION_KEY = 'nevo-study-partner-v1';

export function pickStudyPartner(previous?: Partner, random = Math.random): Partner {
  const choices = people.filter((person) => person !== previous);
  return choices[Math.min(choices.length - 1, Math.max(0, Math.floor(random() * choices.length)))];
}
export const validMinutes = (value: number) => Number.isInteger(value) && value >= 1 && value <= 180;
export const remainingMs = (session: PartnerSession, now: number) =>
  Math.max(0, session.deadline === null ? session.pausedMs ?? 0 : session.deadline - now);
export const pausePartnerSession = (session: PartnerSession, now: number): PartnerSession =>
  ({ ...session, deadline: null, pausedMs: remainingMs(session, now) });
export const resumePartnerSession = (session: PartnerSession, now: number): PartnerSession =>
  ({ ...session, deadline: now + remainingMs(session, now), pausedMs: null });
export function restorePartnerSession(raw: string | null): PartnerSession | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    const fields = data.partner;
    const validCity = fields && typeof fields.cityId === 'string' && /^[A-Z]{2}$/.test(fields.countryCode)
      && [fields.name, fields.city, fields.country, fields.initials].every((x) => typeof x === 'string' && x.length > 0 && x.length <= 100)
      && Number.isFinite(fields.lat) && Math.abs(fields.lat) <= 90 && Number.isFinite(fields.lon) && Math.abs(fields.lon) <= 180
      && /^#[a-f0-9]{6}$/i.test(fields.color);
    const partner = validCity ? fields as Partner
      : people.find((item) => item.name === fields?.name && item.city === fields?.city);
    const validActive = Number.isFinite(data.deadline) && data.deadline > 0 && data.pausedMs === null;
    const validPaused = data.deadline === null && Number.isFinite(data.pausedMs) &&
      data.pausedMs >= 0 && data.pausedMs <= data.minutes * 60_000;
    if (!partner || !validMinutes(data.minutes) || typeof data.goal !== 'string' || (!validActive && !validPaused)) return null;
    return { partner, goal: data.goal.slice(0, 100), minutes: data.minutes, deadline: data.deadline, pausedMs: data.pausedMs };
  } catch { return null; }
}
