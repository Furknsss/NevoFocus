import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { airportAtlasArc, airportAtlasPoint } from '../src/components/study-partner/flightMotion';

const raw = JSON.parse(readFileSync('public/study-partner/airports.json','utf-8')) as [
  code:string, name:string, city:string, country:string, lat:number, lon:number
][];
const airport = (code: string) => {
  const [,name,city,country,lat,lon] = raw.find(item => item[0] === code)!;
  return {code,name,city,country,lat,lon};
};
const close = (actual:number, wanted:number) => assert(Math.abs(actual-wanted)<.00006);
const pathPoints = (path:string) => path.split(' ').map(pair=>pair.split(',').map(Number));

test('airport pin and route endpoints use the same atlas coordinates', () => {
  const a = airport('IST'), b = airport('FCO');
  const points = pathPoints(airportAtlasArc(a,b));
  close(points[0][0]/1000, airportAtlasPoint(a).x);
  close(points[0][1]/500, airportAtlasPoint(a).y);
  close(points.at(-1)![0]/1000, airportAtlasPoint(b).x);
  close(points.at(-1)![1]/500, airportAtlasPoint(b).y);
  assert(airportAtlasPoint(a).x > airportAtlasPoint(b).x);
  assert(airportAtlasPoint(a).y > airportAtlasPoint(b).y);
});

test('dateline arcs wrap their SVG copies without dragging the marker to the ocean', () => {
  const a = airport('NRT'), b = airport('HNL');
  const points = pathPoints(airportAtlasArc(a,b));
  assert(points.at(-1)![0]>1000);
  close((points.at(-1)![0]-1000)/1000,airportAtlasPoint(b).x);
  for(let i=1; i<points.length; i++) assert(Math.abs(points[i][0]-points[i-1][0])<30);
});

test('the 4,000+ routeable airport records all project into the map', () => {
  assert(raw.length >= 4000);
  assert(new Set(raw.map(a => a[3])).size > 170);
  for(const [, , , ,lat,lon] of raw) {
    const {x,y}=airportAtlasPoint({lat,lon});
    assert(x>=0 && x<=1 && y>=0 && y<=1);
  }
});

test('island airports missing from the overview have an actual coastline inset',async()=>{
  const {default:insets}=await import('../src/components/study-partner/airportInsets.json');
  for(const key of ['RUN','RRG','MLE'] as const)assert.match(insets[key], /^M[0-9]/);
});
