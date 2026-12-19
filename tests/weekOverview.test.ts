import assert from 'node:assert/strict';
import test from 'node:test';
import type { FocusSession } from '../src/types';
import { summarizeFocusWeek, formatFocusWeek } from '../src/utils/weekOverview';
import { mergeHistory } from '../src/utils/historyMerge';
import { setHistoryOwner, getStoredSessions, getStoredTasks, saveSession } from '../src/utils/storage';

const sample = (id: string, dateString: string, completedSeconds: number, options?: Partial<FocusSession>): FocusSession => ({
  id, dateString, completedSeconds, mode: 'clock', completed: true, subjectId: 'math',
  subjectName: 'AYT Matematik', subjectColor: '#fff', plannedMinutes: 30,
  timestamp: new Date(dateString + 'T12:00:00').getTime(), startTimeString: '11:00', endTimeString: '12:00',
  ...options,
});
const now = new Date(2026, 11, 19, 13, 30);
test('weekly card includes all recorded modes, with Monday boundary, seconds, and no future or duplicate sessions', () => {
  const first = sample('a', '2026-12-14', 3640);
  const result = summarizeFocusWeek([
    first, first,
    sample('b', '2026-12-19', 20, { focusVariant: 'partner', endedEarly: true, subjectName: 'Serbest Çalışma' }),
    sample('c', '2026-12-18', 63, { mode: 'flight', focusVariant: 'random-flight', subjectName: 'Serbest Çalışma' }),
    sample('d', '2026-12-13', 9999), sample('e', '2026-12-20', 9999),
    sample('f', '2026-12-18', 9999, { completed: false }), sample('g', '2026-12-18', Infinity),
  ], now);
  assert.deepEqual(result, { seconds: 3723, count: 3, favorite: 'AYT Matematik', monday: '2026-12-14' });
  assert.equal(formatFocusWeek(result.seconds), '1 sa 2 dk');
  assert.equal(formatFocusWeek(20), '20 sn');
  assert.equal(formatFocusWeek(0), '0 sn');
});
test('weekly card resets next Monday and does not treat free work as a favorite subject', () => {
  const row = sample('a', '2026-12-19', 9, { subjectName: 'Serbest Çalışma' });
  assert.equal(summarizeFocusWeek([row], now).favorite, undefined);
  assert.equal(summarizeFocusWeek([row], new Date(2026, 11, 21)).seconds, 0);
});
test('remote history wins and a deletion survives stale copies from either device', () => {
  const a = { id: 'a', time: 4 }, b = { id: 'b', time: 8 }, remoteB = { ...b, time: 9 };
  assert.deepEqual(mergeHistory([a, b], [a, remoteB, { id: 'c', time: 2 }], new Set(['a']), r => r.time), [remoteB, { id: 'c', time: 2 }]);
});
test('legacy caches split by recorded account, and guest and later logins remain isolated', () => {
  const storage = new Map<string, string>([
    ['fokus_user_uid', 'old-account'],
    ['fokus_sessions_v4', JSON.stringify([
      sample('old', '2026-12-18', 25), sample('guest1', '2026-12-18', 12, { userId: 'guest' }),
      sample('other', '2026-12-18', 60, { userId: 'new-account' }),
    ])],
    ['fokus_tasks_v4', JSON.stringify([{ id: 'old-task' }])],
  ]);
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  } });
  try {
    setHistoryOwner('new-account');
    assert.deepEqual(getStoredSessions().map(s => s.id), ['other']);
    assert.deepEqual(getStoredTasks(), []);
    saveSession(sample('new', '2026-12-19', 6));
    setHistoryOwner(null);
    assert.deepEqual(getStoredSessions().map(s => s.id), ['guest1']);
    setHistoryOwner('old-account');
    assert.deepEqual(getStoredSessions().map(s => s.id), ['old']);
    assert.deepEqual(getStoredTasks().map(t => t.id), ['old-task']);
    setHistoryOwner('new-account');
    assert.deepEqual(getStoredSessions().map(s => s.id), ['new', 'other']);
  } finally {
    setHistoryOwner(null);
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
