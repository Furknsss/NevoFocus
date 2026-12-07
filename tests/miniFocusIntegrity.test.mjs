import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readFocusClock, transitionFocusClock} from '../src/utils/focusClock.ts';
const app=readFileSync('src/App.tsx','utf8');
const mini=readFileSync('src/components/FloatingMiniFocusPill.tsx','utf8');
const miniBlock=app.slice(app.indexOf('<FloatingMiniFocusPill'),app.indexOf('{/* Modern Mobile Bottom Navigation Bar */}'));

test('mini controls share precise focus/break state machine with main screen',()=>{
 assert.match(miniBlock,/transitionFocusClock\(state, 'toggleBreak', now\)/);
 assert.match(miniBlock,/transitionFocusClock\(state, 'togglePause', now\)/);
 assert.match(miniBlock,/accumulatedBreakSeconds:next\.breakSeconds/);
 assert.match(miniBlock,/breakCount:next\.breakCount/);
});
test('mini finish credits active break even while tablet screen slept',()=>{
 const now=260_000;
 const state={focusSeconds:80,breakSeconds:20,focusAnchorMs:100_000,
  breakAnchorMs:220_000,paused:false,onBreak:true,breakCount:2};
 assert.deepEqual(readFocusClock(state,now),{focusSeconds:80,breakSeconds:60});
 assert.match(miniBlock,/let measured=readFocusClock\(clock,nowMs\)/);
 assert.match(miniBlock,/breakSeconds=Math\.max\(0,Math\.floor\(measured\.breakSeconds\)\)/);
});
test('mini finish uses authoritative Android notification state before stopping native timer',()=>{
 assert.match(miniBlock,/const state=await nativeFocus\.getState\(\)/);
 assert.match(miniBlock,/state\.sessionKey===sessionKey/);
 assert.ok(miniBlock.indexOf('await nativeFocus.getState()')<miniBlock.indexOf('void nativeFocus.stop()'));
});
test('mini completed session never invents 1 second or mislabels start date',()=>{
 assert.match(miniBlock,/completedSeconds:focusSeconds/);
 assert.match(miniBlock,/dateString:getLocalDateString\(started\)/);
 assert.match(miniBlock,/startTimeString:\x60\$\{pad\(started\.getHours\(\)\)/);
 assert.doesNotMatch(miniBlock,/Math\.max\(1, liveElapsed \|\| 1\)/);
 assert.match(miniBlock,/finishingMiniSessionRef\.current\s*===\s*sessionKey/);
});
test('minimized break count survives local storage and live cloud session',()=>{
 assert.match(mini,/breakCount\?: number/);
 assert.match(app,/breakCount: parseNumericField\(data\.breakCount, 0\)/);
 assert.match(app,/breakCount = Number\(parsed\?\.breakCount\) \|\| 0/);
});
test('mini pause while on break never charges paused interval',()=>{
 let s={focusSeconds:10,breakSeconds:2,focusAnchorMs:4000,breakAnchorMs:6000,paused:false,onBreak:true,breakCount:1};
 s=transitionFocusClock(s,'togglePause',14000);
 s=transitionFocusClock(s,'togglePause',140000);
 assert.equal(readFocusClock(s,142000).focusSeconds,10);
 assert.equal(readFocusClock(s,142000).breakSeconds,12);
});

test('mini focus reconciles notification changes on return without per-tick jitter',()=>{
 assert.match(app,/state\.sessionKey !== String\(key\)/);
 assert.match(app,/const controlsChanged = prev\.isPaused !== state\.isPaused/);
 assert.match(app,/Math\.abs\(expected\.breakSeconds-state\.elapsedBreakSeconds\)>1\.25/);
 assert.match(app,/document\.addEventListener\('visibilitychange',onVisible\)/);
 assert.match(app,/setLocalMinimizedSession\(prev => \{/);
});
