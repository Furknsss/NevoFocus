import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const active=readFileSync('src/components/ActiveFocusSession.tsx','utf8');
const app=readFileSync('src/App.tsx','utf8');
const rules=readFileSync('firestore.rules','utf8');

test('every completed focus is stored before showing results and starts verified cloud backup immediately',()=>{
 const save=active.indexOf('saveSession(session);');
 const remote=active.indexOf('void syncAllToFirestore(',save);
 const modal=active.indexOf('setShowCompletionModal(true);',save);
 assert.ok(save>0 && remote>save && modal>remote);
 assert.match(active,/getStoredSessions\(\)\.some\(item => item\.id === session\.id\)/);
 assert.match(active,/setCloudSaveState\('verified'\)/);
 assert.match(active,/setCloudSaveState\('pending'\)/);
 assert.match(active,/setCloudSaveState\('local-only'\)/);
});

test('focused account must be Firebase Auth currentUser plus bound cache, not a stale localStorage UID',()=>{
 const part=active.slice(active.indexOf('const getEffectiveUid ='),active.indexOf('// Persist state immediately'));
 assert.match(part,/auth\.currentUser\?\.uid/);
 assert.match(part,/accountCacheIsBound\(uid\)/);
 assert.doesNotMatch(part,/localStorage\.getItem\('fokus_user_uid'\)/);
});

test('Firestore snapshot cache and pending writes cannot overwrite live local records',()=>{
 assert.match(app,/snapshot\.metadata\.fromCache \|\| snapshot\.metadata\.hasPendingWrites/);
 assert.match(app,/includeMetadataChanges: true/);
 assert.match(app,/updatedAt: \(changed as FocusTask/);
});

test('a running timer never writes uncommitted focus minutes into permanent totals',()=>{
 const live=active.slice(active.indexOf('const persistSessionState ='),active.indexOf('// Foreground-service chronometer'));
 assert.match(live,/currentSeconds: currentFocusSecs/);
 assert.match(live,/currentBreakSeconds: currentBreakSecs/);
 assert.doesNotMatch(live,/totalFocusMinutes: baseTotalMins/);
 assert.doesNotMatch(live,/todayTotalMinutes: baseToday/);
});

test('Firestore rules do not permit reviving deleted sessions or tasks',()=>{
 assert.match(rules,/resource\.data\.get\('deleted', false\) != true/);
 assert.match(rules,/request\.resource\.data\.get\('deleted', false\) == true/);
 assert.match(rules,/match \/sessions\/\{sessionId\}/);
 assert.match(rules,/match \/tasks\/\{taskId\}/);
});

test('auto cloud backup is immediate for changes but does not exhaust Firestore read quota while idle',()=>{
 assert.match(app,/previous\.fingerprint === fingerprint/);
 assert.match(app,/Date\.now\(\) - previous\.at < 20 \* 60 \* 1000/);
 assert.match(app,/lastVerifiedSyncRef\.current =/);
 assert.match(app,/window\.addEventListener\('online', onOnline\)/);
 assert.match(app,/const retry = window\.setInterval/);
});

test('new Firebase sync preserves legacy snapshots and historic deletion IDs',()=>{
 const sync=readFileSync('src/services/syncService.ts','utf8');
 assert.match(sync,/getDocFromServer\(userRef\)/);
 assert.match(sync,/oldArray\(oldUser,\['sessions','cloudSessionsSnapshot'\]\)/);
 assert.match(sync,/oldArray\(legacy,\['tasks','cloudTasksSnapshot'\]\)/);
 assert.match(sync,/deletedSessions\.add\(item\.id\)/);
 assert.match(sync,/const localSessions = \[\.\.\.legacySessions, \.\.\.getStoredSessions\(\)/);
});
