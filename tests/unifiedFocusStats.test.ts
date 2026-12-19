import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { focusRecordFields, minimizedFocusRecord } from '../src/utils/focusSessionRecord';
import { auxiliaryRemainingMs, beginAuxiliary, discardAuxiliary, finishAuxiliary, newAuxiliary, readAuxiliary, toggleAuxiliary } from '../src/utils/auxiliaryFocus';
import { calculateTodayMinutes, getLocalDateString } from '../src/utils/stats';
import { pickStudyPartner, PARTNER_SESSION_KEY } from '../src/components/study-partner/studyPartnerModel';
import { flightMinutes, distanceKm } from '../src/components/study-partner/randomFlightModel';
import type { FocusModeType, FocusSession } from '../src/types';

const start = new Date(2026, 11, 19, 9, 15, 0).getTime();
const subject = { id: 'sub-tyt-mat', name: 'TYT Matematik', color: '#10b981' };
function harness() {
  const data = new Map<string, string>(), records: FocusSession[] = [];
  const opts = { storage: {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k,v); },
    removeItem: (k: string) => { data.delete(k); },
  } };
  return { data, records, opts, record: (s: FocusSession) => records.push(s) };
}
const from = { code: 'IST', name: 'Istanbul Airport', city: 'İstanbul', country: 'TR', lat: 41.275, lon: 28.751 };
const to = { code: 'NRT', name: 'Narita', city: 'Tokyo', country: 'JP', lat: 35.77, lon: 140.39 };
const distance = distanceKm(from, to);
const minutes = flightMinutes(distance);

test('all five classic modes produce one matching record from fullscreen and minimized timers', () => {
  const modes: FocusModeType[] = ['clock','forest','climb','dive','flight'];
  for (const mode of modes) {
    const full = focusRecordFields({ mode, startedAt: start, endedAt: start + 603_000, plannedMinutes: 10,
      elapsedSeconds: 603, timerType: 'countdown', breakSeconds: 20, subject, taskId: 'task1', taskTitle: 'Matematik testi' });
    const mini = minimizedFocusRecord({ mode, startedAt: start, anchorTimestamp: start, accumulatedFocusSeconds: 0,
      plannedMinutes: 10, timerType: 'countdown', subject, selectedTaskId: 'task1', selectedTaskTitle: 'Matematik testi' }, start + 700_000);
    assert.equal(full.id, mini.id);
    assert.equal(full.subjectId, subject.id);
    assert.equal(mini.subjectName, 'TYT Matematik');
    assert.equal(full.mode, mode);
    assert.equal(full.completedSeconds, 600);
    assert.equal(mini.completedSeconds, 600);
    assert.equal(mini.startTimeString, '09:15');
    assert.equal(mini.endTimeString, '09:25');
    assert.equal(mini.dateString, getLocalDateString(start));
  }
});

test('minimized stopwatch preserves exact focus and break split without a countdown cap', () => {
  const record = minimizedFocusRecord({ mode: 'climb', startedAt: start, isCampActive: true,
    accumulatedFocusSeconds: 925, accumulatedBreakSeconds: 20, breakAnchorTimestamp: start + 930_000,
    plannedMinutes: 10, timerType: 'stopwatch' }, start + 960_000);
  assert.equal(record.completedSeconds, 925);
  assert.equal(record.breakSeconds, 50);
  assert.equal(record.subjectName, 'Serbest Çalışma');
});

test('partner restores across reload, excludes pauses and records once at original deadline', () => {
  const { opts, records, record } = harness();
  const t = newAuxiliary({ partner: pickStudyPartner(), minutes: 1, goal: 'private note', deadline: start + 60_000, pausedMs: null }, 'partner', 'account-a', start);
  assert(beginAuxiliary('partner', t, start, opts));
  const paused = toggleAuxiliary('partner', t, start + 15_000, opts)!;
  assert.equal(auxiliaryRemainingMs(paused, start + 100_000), 45_000);
  assert.equal(finishAuxiliary('partner', paused, start + 100_000, false, record, opts), false);
  const restored = readAuxiliary('partner', 'account-a', start + 100_000, opts)!;
  const resumed = toggleAuxiliary('partner', restored, start + 100_000, opts)!;
  assert.equal(finishAuxiliary('partner', resumed, start + 270_000, false, record, opts), true);
  assert.equal(finishAuxiliary('partner', resumed, start + 280_000, false, record, opts), false);
  assert.equal(records.length, 1);
  assert.equal(records[0].completedSeconds, 60);
  assert.equal(records[0].breakSeconds, 85);
  assert.equal(records[0].timestamp, start + 145_000);
  assert.equal(records[0].focusVariant, 'partner');
  assert(!JSON.stringify(records[0]).includes('private note'));
});

test('flight early finish counts actual elapsed time in stats, but discard does not', () => {
  const { opts, records, record } = harness();
  const today = new Date(); today.setHours(9, 15, 0, 0);
  const began = today.getTime();
  const flight = newAuxiliary({ from, to, minutes, distance, deadline: began + minutes * 60_000, pausedMs: null }, 'random-flight', 'account-a', began);
  assert(beginAuxiliary('random-flight', flight, began, opts));
  assert(finishAuxiliary('random-flight', flight, began + 76_000, true, record, opts));
  assert.equal(records[0].completedSeconds, 76);
  assert.equal(records[0].endedEarly, true);
  assert.equal(records[0].mode, 'flight');
  assert.equal(records[0].focusVariant, 'random-flight');
  assert.equal(calculateTodayMinutes(records), 1);
  const next = newAuxiliary({ from, to, minutes, distance, deadline: began + 80_000 + minutes * 60_000, pausedMs: null }, 'random-flight', 'account-a', began + 80_000);
  assert(beginAuxiliary('random-flight', next, began + 80_000, opts));
  discardAuxiliary('random-flight', next, opts);
  assert.equal(records.length, 1);
  assert.equal(readAuxiliary('random-flight', 'account-a', began + 83_000, opts), null);
});

test('running timers are scoped to their account and block a second mode for that account', () => {
  const { opts } = harness();
  const timer = { partner: pickStudyPartner(), minutes: 1, goal: '', deadline: start + 60_000, pausedMs: null };
  const partner = newAuxiliary(timer, 'partner', 'account-a', start);
  const flight = newAuxiliary({ from, to, minutes, distance, deadline: start + minutes * 60_000, pausedMs: null }, 'random-flight', 'account-a', start);
  assert(beginAuxiliary('partner', partner, start, opts));
  assert.equal(beginAuxiliary('random-flight', flight, start, opts), false);
  assert.equal(readAuxiliary('partner', 'account-b', start, opts), null);
  assert(beginAuxiliary('partner', newAuxiliary(timer, 'partner', 'account-b', start), start, opts));
  assert.equal(readAuxiliary('partner', 'account-a', start, opts)?.tracking.id, partner.tracking.id);
});

test('pre-upgrade countdown keeps its remaining time without leaking into another account', () => {
  const { data, opts } = harness();
  data.set(PARTNER_SESSION_KEY, JSON.stringify({ partner: pickStudyPartner(), minutes: 1, goal: '', deadline: start + 60_000, pausedMs: null }));
  const original = readAuxiliary('partner', 'guest', start + 20_000, opts)!;
  assert.equal(auxiliaryRemainingMs(original, start + 20_000), 40_000);
  assert.equal(readAuxiliary('partner', 'guest', start + 32_000, opts)?.tracking.id, original.tracking.id);
  assert.equal(readAuxiliary('partner', 'new-account', start + 32_000, opts), null);
});

test('mode completion uses the common store and never pulls an unrelated shared backup', () => {
  const source = (path: string) => readFileSync(path, 'utf8');
  const app = source('src/App.tsx'), active = source('src/components/ActiveFocusSession.tsx'), sync = source('src/services/syncService.ts');
  assert.match(app, /onSessionRecorded=\{recordFocusSession\}/);
  assert.match(active, /onSessionRecorded\(session\)/);
  assert.doesNotMatch(active, /saveSession\(session\)|onToggleTaskDone\(selectedTaskId\)/);
  assert.match(app, /minimizedFocusRecord\(minimized, now\)/);
  assert.match(app, /finishAuxiliary\(kind, timer, now, false, recordFocusSession\)/);
  assert.doesNotMatch(app + sync, /backup_latest_shared/);
  assert.match(sync, /const account = auth\.currentUser/);
});
