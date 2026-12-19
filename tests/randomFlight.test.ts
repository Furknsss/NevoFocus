import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { distanceKm, flightBands, flightMinutes, routeKey, selectRoute, restoreFlight, flightRemaining, createFlightPartner } from '../src/components/study-partner/randomFlightModel';
import { createWorldPartner, restorePartnerSession } from '../src/components/study-partner/studyPartnerModel';
import type { Airport, WorldCity } from '../src/components/study-partner/worldCatalog';

const airports: Airport[] = JSON.parse(readFileSync('public/study-partner/airports.json','utf8'))
  .map(([code,name,city,country,lat,lon]: [string,string,string,string,number,number]) => ({code,name,city,country,lat,lon}));
const cities: WorldCity[] = JSON.parse(readFileSync('public/study-partner/cities.json','utf8'))
  .map(([id,name,country,lat,lon]: [string,string,string,number,number]) => ({id,name,country,lat,lon}));
function seeded(seed=123) {return () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);}
test('world catalogs contain thousands of unique geocoded places on many continents', () => {
  assert(airports.length > 3900 && cities.length > 7000);
  assert(new Set(airports.map(a=>a.country)).size > 170);
  assert(new Set(cities.map(c=>c.country)).size > 170);
  assert.equal(new Set(airports.map(a=>a.code)).size,airports.length);
  for(const p of [...airports,...cities]) assert(Math.abs(p.lat)<=90 && Math.abs(p.lon)<=180);
});
test('great-circle distance correctly crosses the date line and derives a rounded estimate', () => {
  assert(Math.abs(distanceKm({lat:0,lon:179},{lat:0,lon:-179})-222.39)<0.1);
  const jfk=airports.find(x=>x.code==='JFK')!, lhr=airports.find(x=>x.code==='LHR')!;
  const km=distanceKm(jfk,lhr);
  assert(km>5500 && km<5600);
  assert.equal(flightMinutes(km),435);
});
test('each time band generates real routes without repeated recent airports or reverse routes', () => {
  const ids:string[]=[], pairs:string[]=[]; const rng=seeded();
  for(let i=0;i<75;i++) {
    const band=flightBands[i%flightBands.length], route=selectRoute(airports,band,ids,pairs,rng);
    assert(route);
    assert(route.minutes>=band.min && route.minutes<=band.max);
    assert.equal(route.minutes % 5, 0);
    assert(!ids.includes(route.from.code) && !ids.includes(route.to.code));
    assert(!pairs.includes(routeKey(route.from,route.to)));
    assert.equal(routeKey(route.from,route.to),routeKey(route.to,route.from));
    ids.push(route.from.code,route.to.code); pairs.push(routeKey(route.from,route.to));
  }
});
test('pause and reload preserve the remaining flight time without stale route math', () => {
  const route=selectRoute(airports,flightBands[0],[],[],seeded())!;
  const f={...route,deadline:null,pausedMs:40000};
  const restored=restoreFlight(JSON.stringify(f));
  assert(restored);
  assert.equal(flightRemaining(restored,400000),40000);
  assert.equal(restoreFlight(JSON.stringify({...f,minutes:f.minutes+5})),null);
});
test('virtual partners rotate through genuine cities, countries and names across sessions', () => {
  const names:string[]=[], places:string[]=[], countries:string[]=[]; const rng=seeded();
  for(let i=0;i<70;i++) {
    const partner=createWorldPartner(cities,places,countries.slice(0,18),names.slice(0,14),rng);
    assert(!places.includes(partner.cityId!));
    assert(!countries.slice(0,18).includes(partner.countryCode!));
    assert(!names.slice(0,14).includes(partner.name));
    const saved={partner,minutes:25,goal:'',deadline:123456,pausedMs:null};
    assert.deepEqual(restorePartnerSession(JSON.stringify(saved)),saved);
    names.unshift(partner.name); places.unshift(partner.cityId!); countries.unshift(partner.countryCode!);
  }
});

test('a virtual traveler belongs to the destination and avoids recently used names', () => {
  const to = airports.find(a => a.code === 'FCO')!;
  const first = createFlightPartner(to, [], () => 0);
  const next = createFlightPartner(to, [first.name], () => 0);
  assert.notEqual(next.name, first.name);
  assert.equal(next.city, to.city);
  assert.equal(next.country, 'İtalya');
  assert.equal(next.cityId, 'flight-FCO');
});

test('journey storage preserves the virtual companion without changing legacy timers', () => {
  const from = airports.find(a => a.code === 'IST')!, to = airports.find(a => a.code === 'FCO')!;
  const distance = distanceKm(from, to), minutes = flightMinutes(distance);
  const deadline = 1700000000000 + minutes * 60_000;
  const base = { from, to, distance, minutes, deadline, pausedMs: null };
  const partner = createFlightPartner(to, [], () => 0.5);
  const active = restoreFlight(JSON.stringify({ ...base, partner }));
  assert.deepEqual(active?.partner, partner);
  assert.equal(active?.deadline, deadline);
  const paused = restoreFlight(JSON.stringify({ ...base, deadline: null, pausedMs: 13_000, partner }));
  assert.equal(paused?.partner?.name, partner.name);
  assert.equal(paused && flightRemaining(paused, 0), 13_000);
  assert.equal(restoreFlight(JSON.stringify(base))?.partner, undefined);
  assert.equal(restoreFlight(JSON.stringify({ ...base, partner: { ...partner, cityId: 'flight-JFK' } }))?.partner, undefined);
});

test('virtual companion display names use the destination country pool', () => {
  const get = (code: string) => airports.find(a => a.code === code)!;
  assert.equal(createFlightPartner(get('FCO'), [], () => 0).name, 'Luca');
  assert.equal(createFlightPartner(get('ICN'), [], () => 0).name, 'Mina');
  assert.equal(createFlightPartner(get('IST'), [], () => 0).name, 'Deniz');
});
