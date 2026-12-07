import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getLocalDateString, getValidCompletedSessions, calculateTodayMinutes,
  calculateWeeklyMinutes, calculateMonthlyStatsSummary, calculateTotalFocusHours,
} from '../src/utils/stats.ts';
import { canonicalStatsFromSessions } from '../src/services/syncIntegrity.ts';

const today=getLocalDateString(new Date());
const session=(id,completedSeconds,breakSeconds=0,overrides={})=>({
  id,completed:true,mode:'clock',completedSeconds,breakSeconds,
  dateString:today,timestamp:Date.now(),...overrides,
});

test('small focus sessions no longer invent a minute of work',()=>{
 const records=[session('a',8.2,120),session('b',5.1,500)];
 assert.equal(calculateTodayMinutes(records),0);
 assert.equal(calculateWeeklyMinutes(records),0);
 assert.equal(calculateMonthlyStatsSummary(records).monthlyMinutes,0);
 assert.equal(canonicalStatsFromSessions(records).totalMinutes,0);
});
test('breaks are excluded and completed net focus time is counted once',()=>{
 const records=[session('a',120,700),session('b',59,200),session('c',3600,300)];
 assert.equal(calculateTodayMinutes(records),63);
 assert.equal(calculateMonthlyStatsSummary(records).monthlySessionsCount,3);
 assert.equal(canonicalStatsFromSessions(records).seconds,3779);
 assert.equal(canonicalStatsFromSessions(records).count,3);
});
test('invalid durations and abandoned attempts are excluded from real stats',()=>{
 const records=[
   session('a',120,Number.NaN),
   session('b',NaN,500),session('c',Infinity,500),
   session('d',3600,0,{completed:false}),
   session('e',-50,0),session('f',0,0),
 ];
 assert.deepEqual(getValidCompletedSessions(records).map(x=>x.id),['a']);
 assert.equal(getValidCompletedSessions(records)[0].breakSeconds,0);
 assert.equal(canonicalStatsFromSessions(records).seconds,120);
 assert.equal(calculateTotalFocusHours(records),0);
});
test('invalid negative break never pollutes stats or session history',()=>{
 const valid=getValidCompletedSessions([session('a',61,-99)]);
 assert.equal(valid[0].breakSeconds,0);
 assert.equal(calculateTodayMinutes(valid),1);
});
