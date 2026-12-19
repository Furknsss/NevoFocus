import { createWorldPartner, type Partner } from './studyPartnerModel';
export const BUS_SESSION_KEY = 'nevo-bus-session-v1';
export const BUS_HISTORY_KEY = 'nevo-bus-routes-v1';
export type BusCity = { name: string; lat: number; lon: number };
export type BusCatalog = { cities: BusCity[]; km: number[][]; outline: string; provinces?: string[]; rings?: number[][][] };
export type BusRoute = { from: BusCity; to: BusCity; km: number; minutes: number };
export type BusSession = BusRoute & { deadline: number | null; pausedMs: number | null; partner: Partner };
export const busBands = [
  {label:'Kısa',hint:'30 dk–2 sa.',min:30,max:120},
  {label:'Orta',hint:'2–5 sa.',min:125,max:300},
  {label:'Uzun',hint:'5–9 sa.',min:305,max:540},
  {label:'Türkiye turu',hint:'9 sa. ve üzeri',min:545,max:1800},
] as const;
export type BusBand = typeof busBands[number];
export const busKey = ({from,to}: Pick<BusRoute,'from'|'to'>) => [from.name,to.name].sort().join(' / ');
// A conservative door-to-door estimate: 73 km/h effective road speed, terminal time and rest stops.
export const estimateBusMinutes = (km:number) => Math.max(30, Math.round((km / 73 * 60 + 15 + Math.floor(km / 325) * 20) / 5) * 5);
export function selectBusRoute(data: BusCatalog, band: BusBand, recent: readonly string[], rng = Math.random): BusRoute | null {
  const seen = new Set(recent);
  const all: BusRoute[] = [], fresh: BusRoute[] = [];
  data.cities.forEach((from, i) => data.cities.forEach((to, j) => {
    if (i === j) return;
    const km = data.km[i]?.[j];
    if (!Number.isFinite(km) || km <= 0) return;
    const minutes = estimateBusMinutes(km);
    if (minutes < band.min || minutes > band.max) return;
    const route = {from,to,km,minutes};
    all.push(route);
    if (!seen.has(busKey(route))) fresh.push(route);
  }));
  const pool = fresh.length ? fresh : all;
  return pool.length ? pool[Math.min(pool.length - 1, Math.max(0,Math.floor(rng() * pool.length)))] : null;
}
export const busPoint = ({lat,lon}: BusCity): [number, number] => [24 + (lon - 25.5) * 35, 30 + (42.2 - lat) * 45];
export function busPartner(to: BusCity, recent: readonly string[], random = Math.random) {
  return createWorldPartner([{ id: `bus-${to.name}`, name: to.name, country:'TR', lat:to.lat, lon:to.lon }], [], [], recent, random);
}
export function restoreBus(raw: string | null): BusSession | null {
  try {
    const x = JSON.parse(raw ?? 'null');
    const city = (c: BusCity) => c && typeof c.name === 'string' && c.name.trim() && c.name.length < 36
      && Number.isFinite(c.lat) && c.lat >= 35 && c.lat <= 43 && Number.isFinite(c.lon) && c.lon >= 25 && c.lon <= 45;
    if (!x || !city(x.from) || !city(x.to) || x.from.name === x.to.name
      || !Number.isInteger(x.km) || x.km < 1 || x.km > 2400 || x.minutes !== estimateBusMinutes(x.km)) return null;
    const running = Number.isFinite(x.deadline) && x.deadline > 0 && x.pausedMs === null;
    const paused = x.deadline === null && Number.isFinite(x.pausedMs) && x.pausedMs >= 0 && x.pausedMs <= x.minutes * 60_000;
    if (!running && !paused) return null;
    const p = x.partner;
    if (!p || typeof p.name !== 'string' || !p.name.trim() || p.name.length > 50
      || typeof p.color !== 'string' || !/^#[a-f0-9]{6}$/i.test(p.color)) return null;
    return {from:x.from,to:x.to,km:x.km,minutes:x.minutes,deadline:x.deadline,pausedMs:x.pausedMs,
      partner:{...busPartner(x.to,[],()=>0),name:p.name,initials:Array.from(p.name as string)[0].toLocaleUpperCase('tr'),color:p.color}};
  } catch { return null; }
}

export function pointOnBusPath(points: [number,number][], progress: number): [number,number] {
  let next=points[0];
  const lengths=points.slice(1).map(([x,y],i)=>Math.hypot(x-points[i][0],y-points[i][1]));
  let left=lengths.reduce((a,b)=>a+b,0)*Math.max(0,Math.min(1,progress));
  for(let i=0;i<lengths.length;i++){
    next=points[i+1];
    if(left <= lengths[i] && lengths[i] > 0){const f=left/lengths[i], [x,y]=points[i]; return [x+(next[0]-x)*f,y+(next[1]-y)*f];}
    left-=lengths[i];
  }
  return next;
}
