import assert from 'node:assert/strict';
import test from 'node:test';
import { cameraSweep, flightProgress, frameFlightProgress, globePixelRatio, greatCirclePoint } from '../src/components/study-partner/flightMotion';
import { distanceKm } from '../src/components/study-partner/randomFlightModel';

test('route follows a great circle, including across the date line', () => {
  const start = { lat: 28.5, lon: 179 }, end = { lat: 28.5, lon: -179 };
  assert.deepEqual(greatCirclePoint(start, end, 0), start);
  assert.deepEqual(greatCirclePoint(start, end, 1), end);
  const mid=greatCirclePoint(start,end,.5);
  assert(Math.abs(mid.lon)>179.99);
  assert(Math.abs(distanceKm(start,mid)-distanceKm(mid,end))<.01);
});
test('long and antipodal routes have stable, finite intermediate positions', () => {
  for(const to of [{lat:0,lon:180},{lat:.0003,lon:179.9999},{lat:30,lon:115}]) {
    const from={lat:0,lon:0};const total=distanceKm(from,to);
    for(const step of [.1,.3,.5,.9]) {
      const point=greatCirclePoint(from,to,step);
      assert(Number.isFinite(point.lat)&&Number.isFinite(point.lon));
      assert(Math.abs(distanceKm(from,point)-step*total)<.03);
    }
  }
});
test('position is bounded by the same remaining time as the clock', () => {
  assert.equal(flightProgress(90_000,90_000),0);
  assert.equal(flightProgress(45_000,90_000),.5);
  assert.equal(flightProgress(44_999,90_000)>.5,true);
  assert.equal(flightProgress(0,90_000),1);
  assert.equal(flightProgress(-50,90_000),1);
});
test('camera eases from the current longitude into the selected pin', () => {
  const start=58,end=-72,len=3900;
  assert.equal(cameraSweep(start,end,0,len),start);
  assert(Math.abs((cameraSweep(start,end,len,len)-end)%360)<.00001);
  const nearStart=Math.abs(cameraSweep(start,end,60,len)-start);
  const middle=Math.abs(cameraSweep(start,end,2010,len)-cameraSweep(start,end,1950,len));
  assert(middle > nearStart * 5);
});

test('large touch displays stay inside the globe drawing-buffer budget', () => {
  const w = 680, h = 340;
  const ratio = globePixelRatio(w, h, 3, true);
  assert(w * h * ratio ** 2 <= 320_001);
  assert.equal(globePixelRatio(w, h, 3, true, .8), ratio * .8);
  assert.equal(globePixelRatio(w, h, 1, false), 1);
  assert.equal(globePixelRatio(320, 210, 2, true), 1.45);
});

test('the plane moves between clock updates and does not creep when paused', () => {
  const airframe = { state: 'airborne' as const, progress: .2, deadline: 8000, totalMs: 10000 };
  assert(Math.abs(frameFlightProgress(airframe, 1000) - .3) < 1e-9);
  assert(frameFlightProgress(airframe, 1016) > frameFlightProgress(airframe, 1000));
  assert.equal(frameFlightProgress({ ...airframe, state: 'paused' }, 5000), .2);
  assert.equal(frameFlightProgress(airframe, 9000), 1);
});
