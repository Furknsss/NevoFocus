import assert from 'node:assert/strict';
import test from 'node:test';
import {
  pausePartnerSession, pickStudyPartner, remainingMs, restorePartnerSession,
  resumePartnerSession, validMinutes,
} from '../src/components/study-partner/studyPartnerModel';
test('a new partner avoids the current character', () => {
  const first = pickStudyPartner(undefined, () => 0);
  assert.notEqual(pickStudyPartner(first, () => 0).name, first.name);
});
test('custom minutes are whole and bounded', () => {
  for (const value of [0, 181, 2.5, NaN, Infinity]) assert.equal(validMinutes(value), false);
  for (const value of [1, 25, 90, 180]) assert.equal(validMinutes(value), true);
});
test('wall-clock timer survives pause, time away and recovery', () => {
  const original = { partner: pickStudyPartner(undefined, () => 0), minutes: 1, goal: '20 soru', deadline: 61_000, pausedMs: null };
  const paused = pausePartnerSession(original, 31_000);
  assert.equal(remainingMs(paused, 125_000), 30_000);
  const restored = restorePartnerSession(JSON.stringify(paused));
  assert.deepEqual(restored, paused);
  const resumed = resumePartnerSession(restored!, 125_000);
  assert.equal(remainingMs(resumed, 130_000), 25_000);
  assert.equal(remainingMs(resumed, 160_000), 0);
  assert.equal(restorePartnerSession('null'), null);
  assert.equal(restorePartnerSession(JSON.stringify({ ...resumed, minutes: 0 })), null);
});
