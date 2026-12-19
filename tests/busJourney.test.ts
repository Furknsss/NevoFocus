import test from 'node:test';
import assert from 'node:assert/strict';
import busData from '../src/components/study-partner/busData.json';
import { busBands,busKey,busPartner,busPoint,estimateBusMinutes,pointOnBusPath,restoreBus,selectBusRoute } from '../src/components/study-partner/busModel';
import { roadTrace } from '../src/components/study-partner/busRoadTrace';
import { beginAuxiliary, finishAuxiliary, newAuxiliary, readAuxiliary, toggleAuxiliary } from '../src/utils/auxiliaryFocus';
import type { FocusSession } from '../src/types';
test('81 Turkish cities, 3240 official road pairs, 81 real province shapes',()=>{
  assert.equal(busData.cities.length,81); assert.equal(busData.provinces.length,81);
  assert.equal(new Set(busData.cities.map(c=>c.name)).size,81);
  let n=0;busData.km.forEach((row,i)=>{assert.equal(row.length,81);row.forEach((x,j)=>{assert(x>=0);assert.equal(x,busData.km[j][i]);if(i<j){assert(x>0);n++;}else if(i===j)assert.equal(x,0);});});
  assert.equal(n,3240);
  const idx=(name:string)=>busData.cities.findIndex(c=>c.name===name);
  assert.equal(busData.km[idx('İstanbul')][idx('Ankara')],453);
  assert.equal(estimateBusMinutes(453),405);
});
test('duration bands, no same-city seats, recent route is not immediately repeated',()=>{
  for(const band of busBands){const a=selectBusRoute(busData,band,[],()=>.1)!;const b=selectBusRoute(busData,band,[busKey(a)],()=>.1)!;
    assert(a);assert.notEqual(a.from.name,a.to.name);assert(a.minutes>=band.min&&a.minutes<=band.max);assert.notEqual(busKey(b),busKey(a));}
});
test('mapped road shape starts and ends in the correct cities and marker reaches arrival',()=>{
  const from=busData.cities.findIndex(a=>a.name==='İstanbul'),to=busData.cities.findIndex(a=>a.name==='Ankara');
  const p=roadTrace(from,to);assert(p.length>10);const i=busPoint(busData.cities[from]),a=busPoint(busData.cities[to]);
  assert(Math.hypot(p[0][0]-i[0],p[0][1]-i[1])<.1);
  const pos=pointOnBusPath(p,1);assert(Math.hypot(pos[0]-a[0],pos[1]-a[1])<.1);
  assert.notDeepEqual(pointOnBusPath(p,.6),pointOnBusPath(p,.5));
});
test('bus survives reload/pause and records once without leaking the partner',()=>{
  const route=selectBusRoute(busData,busBands[0],[],()=>.1)!;
  const at=1700000000000, partner=busPartner(route.to,[],()=>0);
  const trip=newAuxiliary({...route,partner,deadline:at+route.minutes*60_000,pausedMs:null},'bus','guest',at);
  const db=new Map<string,string>();const options={storage:{getItem:(key:string)=>db.get(key)??null,setItem:(key:string,val:string)=>void db.set(key,val), removeItem:(key:string)=>void db.delete(key)}};
  assert(restoreBus(JSON.stringify(trip)));assert(beginAuxiliary('bus',trip,at,options));assert(!beginAuxiliary('bus',trip,at,options));
  const paused=toggleAuxiliary('bus',trip,at+13_000,options)!;
  assert.equal(paused.deadline,null);assert.equal(readAuxiliary('bus','guest',at+20_000,options)?.partner.name,partner.name);
  const records: FocusSession[]=[];const add=(s:FocusSession)=>void records.push(s);
  assert(finishAuxiliary('bus',paused,at+20_000,true,add,options));
  assert(!finishAuxiliary('bus',paused,at+20_000,true,add,options));
  assert.equal(records.length,1);assert.equal(records[0].focusVariant,'bus');assert(!('partner' in records[0]));
});
