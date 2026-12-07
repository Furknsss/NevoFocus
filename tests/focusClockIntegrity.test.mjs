import test from 'node:test';
import assert from 'node:assert/strict';
import { readFocusClock, transitionFocusClock, countdownSeconds } from '../src/utils/focusClock.ts';

const initial = (now=0)=>({
  focusSeconds:0,breakSeconds:0,
  focusAnchorMs:now,breakAnchorMs:now,
  paused:false,onBreak:false,breakCount:0,
});

test('focus does not accrue during break, then resumes without counting pause',()=>{
 let s=initial(1000);
 assert.deepEqual(readFocusClock(s,11_500),{focusSeconds:10.5,breakSeconds:0});
 s=transitionFocusClock(s,'toggleBreak',11_500);
 assert.equal(s.breakCount,1);
 assert.deepEqual(readFocusClock(s,41_500),{focusSeconds:10.5,breakSeconds:30});
 s=transitionFocusClock(s,'togglePause',41_500);
 assert.equal(s.paused,true);
 assert.deepEqual(readFocusClock(s,90_500),{focusSeconds:10.5,breakSeconds:30});
 s=transitionFocusClock(s,'toggleBreak',90_500);
 assert.equal(s.onBreak,false);
 assert.equal(s.paused,false);
 assert.equal(s.breakCount,1);
 assert.deepEqual(readFocusClock(s,92_500),{focusSeconds:12.5,breakSeconds:30});
});

test('thousands of brief pause/break switches preserve precise milliseconds',()=>{
 let s=initial(1000);
 let now=1000;
 for(let i=0;i<100;i++){
   now+=350;
   s=transitionFocusClock(s,'togglePause',now);
   now+=850;
   s=transitionFocusClock(s,'togglePause',now);
   now+=650;
   s=transitionFocusClock(s,'toggleBreak',now);
   now+=475;
   s=transitionFocusClock(s,'toggleBreak',now);
 }
 const t=readFocusClock(s,now);
 assert.ok(Math.abs(t.focusSeconds - 100)<0.0001);
 assert.ok(Math.abs(t.breakSeconds - 47.5)<0.0001);
 assert.equal(s.breakCount,100);
});

test('pausing during focus and entering break never credits the paused interval',()=>{
 let s=initial(0);
 s=transitionFocusClock(s,'togglePause',3300);
 s=transitionFocusClock(s,'toggleBreak',300000);
 assert.equal(s.focusSeconds,3.3);
 assert.equal(s.breakSeconds,0);
 assert.equal(s.breakCount,1);
 assert.deepEqual(readFocusClock(s,301000),{focusSeconds:3.3,breakSeconds:1});
});

test('pause while on break freezes precisely and resume continues break only',()=>{
 let s=initial(0);
 s=transitionFocusClock(s,'toggleBreak',2000);
 s=transitionFocusClock(s,'togglePause',9300);
 assert.equal(s.breakSeconds,7.3);
 assert.deepEqual(readFocusClock(s,1e8),{focusSeconds:2,breakSeconds:7.3});
 s=transitionFocusClock(s,'togglePause',1e8);
 assert.equal(readFocusClock(s,1e8+2300).breakSeconds,9.6);
 assert.equal(readFocusClock(s,1e8+2300).focusSeconds,2);
});

test('countdown never advances on break or pause and is clamped at zero',()=>{
 let s=initial(1000);
 s=transitionFocusClock(s,'toggleBreak',30_500);
 assert.equal(countdownSeconds(s,1,100_500),31);
 s=transitionFocusClock(s,'toggleBreak',100_500);
 assert.equal(countdownSeconds(s,1,130_000),1);
 assert.equal(countdownSeconds(s,1,132_000),0);
});

test('invalid clock anchors cannot produce negative, NaN or Infinity',()=>{
 const s=initial(Number.NaN);
 assert.deepEqual(readFocusClock(s,10_000),{focusSeconds:0,breakSeconds:0});
 assert.equal(readFocusClock(initial(10_000),5_000).focusSeconds,0);
 assert.equal(countdownSeconds(initial(0),0,10_000),0);
});

test('screen hidden for hours: only currently running mode accrues time',()=>{
 let s=initial(0);
 s=transitionFocusClock(s,'toggleBreak',2000);
 assert.deepEqual(readFocusClock(s,3_600_002_000),{focusSeconds:2,breakSeconds:3600000});
});
