import React, { useState, useEffect, useMemo, useCallback, useRef, startTransition } from 'react';
import {
  FocusModeType,
  FocusSession,
  FocusTask,
  SubjectItem,
  UserProfile,
  StudentPeer,
  FlightAirport,
  CheerNotification,
  SERBEST_CALISMA_SUBJECT,
} from './types';
import {
  getStoredSessions,
  saveSession,
  getStoredProfile,
  updateStoredProfile,
  getStoredTasks,
  saveTask,
  toggleTaskDone,
  deleteTask,
  setAllStoredSessions,
  setAllStoredTasks,
} from './utils/storage';
import {
  calculateRealStreak,
  calculateTotalFocusHours,
  calculateTodayMinutes,
  calculateWeeklyMinutes,
  calculateMonthlyStatsSummary,
  getLocalDateString,
  getCurrentWeekKey,
  getCurrentMonthKey,
} from './utils/stats';
import { getDefaultSubjectsForTrack } from './utils/subjects';
import { ALL_AIRPORTS, TURKEY_AIRPORTS, WORLD_AIRPORTS } from './utils/airports';
import { soundEngine } from './utils/audio';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  safeSetDoc,
  parseNumericField,
} from './firebase';
import {
  syncAllToFirestore,
  restoreAllFromFirestore,
  markSessionDeletedId,
  markTaskDeletedId,
  getDeletedSessionIds,
  getDeletedTaskIds,
  resolveSyncIdentity,
  safeMusicPreferences,
} from './services/syncService';
import { spotifyService } from './services/spotifyService';
import { onAuthStateChanged, type User, signOut } from 'firebase/auth';
import {
  doc,
  setDoc,
  getDoc,
  collection,
  onSnapshot,
  updateDoc,
  query,
  where,
  deleteDoc,
} from 'firebase/firestore';

import { Header } from './components/Header';
import { DedicatedModeScreen } from './components/DedicatedModeScreen';
import { ActiveFocusSession } from './components/ActiveFocusSession';
import { TasksView } from './components/TasksView';
import { StatisticsView } from './components/StatisticsView';
import { StudentsView } from './components/StudentsView';
import { AudioPlayerModal } from './components/AudioPlayerModal';
import { ProfileModal } from './components/ProfileModal';
import { SettingsModal } from './components/SettingsModal';
import { MarketModal } from './components/MarketModal';
import { AchievementsModal } from './components/AchievementsModal';
import { OnboardingModal } from './components/OnboardingModal';
import { AuthModal } from './components/AuthModal';
import { LandingPage } from './components/LandingPage';
import { useDeviceMode } from './hooks/useDeviceMode';
import { usePWAInstall } from './hooks/usePWAInstall';
import { BottomNav } from './components/BottomNav';
import { FloatingMiniFocusPill, ActiveFocusData } from './components/FloatingMiniFocusPill';
import {
  getDeviceId,
  getDeviceName,
  backgroundFocus,
  markSessionTerminated,
  isSessionTerminated,
} from './utils/backgroundFocus';
import { Flame, X, Download } from 'lucide-react';
import { isNativeFocusAvailable, nativeFocus } from './services/nativeFocus';
import { isAndroidNativeAuth, signOutNativeGoogle } from './services/nativeGoogleAuth';
import { bindAccountCache, parkAccountCache, accountCacheIsBound } from './services/accountCache';
import { mergeSyncedRecords, collectDeletedIds } from './services/syncIntegrity';
import { readFocusClock, transitionFocusClock, type FocusClockState } from './utils/focusClock';

export default function App() {
  const [currentTab, setCurrentTab] = useState<'focus' | 'tasks' | 'stats' | 'rooms' | 'students'>('focus');

  // Dedicated Mode Architecture
  const [currentActiveMode, setCurrentActiveMode] = useState<FocusModeType>(() => getStoredProfile().preferredFocusMode || 'clock');

  // Firebase auth state
  const [currentUser, setCurrentUser] = useState<User | null>(() => auth.currentUser);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');

  // Cloud active focus sync across devices (e.g. tablet <-> phone)
  const [cloudActiveSession, setCloudActiveSession] = useState<ActiveFocusData | null>(null);
  const finishingMiniSessionRef = useRef<string | null>(null);
  const [localMinimizedSession, setLocalMinimizedSession] = useState<ActiveFocusData | null>(null);
  // Reconcile Android foreground-service controls even when the immersive
  // screen is minimized. The notification's Pause/Mola button may be pressed
  // while the browser/WebView is asleep; the mini pill must not lag or drift.
  useEffect(() => {
    const key = localMinimizedSession?.startedAt;
    if (!key || isSessionActive) return;
    let disposed = false;
    let inFlight = false;
    const refresh = async () => {
      if (disposed || inFlight || !isNativeFocusAvailable || document.hidden) return;
      inFlight = true;
      try {
        const state = await nativeFocus.getState();
        if (disposed || !state.active || state.sessionKey !== String(key)) return;
        const now = Date.now();
        setLocalMinimizedSession(prev => {
          if (!prev || prev.startedAt !== key) return prev;
          const expected = readFocusClock({
            focusSeconds:prev.accumulatedFocusSeconds ?? prev.elapsedSeconds ?? 0,
            breakSeconds:prev.accumulatedBreakSeconds ?? prev.breakSeconds ?? 0,
            focusAnchorMs:prev.anchorTimestamp ?? now,
            breakAnchorMs:prev.breakAnchorTimestamp ?? now,
            paused:prev.isPaused, onBreak:Boolean(prev.isCampActive),
            breakCount:prev.breakCount ?? 0,
          },now);
          const controlsChanged = prev.isPaused !== state.isPaused
            || Boolean(prev.isCampActive) !== state.isBreakActive;
          const drifted = Math.abs(expected.focusSeconds-state.elapsedFocusSeconds)>1.25
            || Math.abs(expected.breakSeconds-state.elapsedBreakSeconds)>1.25;
          if (!controlsChanged && !drifted) return prev;
          const nextBreakCount=(prev.breakCount ?? 0)
            + (controlsChanged && !prev.isCampActive && state.isBreakActive ? 1 : 0);
          const patch={
            isPaused:state.isPaused,isCampActive:state.isBreakActive,
            accumulatedFocusSeconds:Math.max(0,state.elapsedFocusSeconds),
            accumulatedBreakSeconds:Math.max(0,state.elapsedBreakSeconds),
            anchorTimestamp:now,breakAnchorTimestamp:now,
            elapsedSeconds:Math.max(0,state.elapsedFocusSeconds),
            breakSeconds:Math.max(0,state.elapsedBreakSeconds),
            breakCount:nextBreakCount,
          };
          try {
            const raw=localStorage.getItem('fokus_active_session_running');
            if (raw) {
              const cached=JSON.parse(raw);
              if(Number(cached?.startTime)===key)
                localStorage.setItem('fokus_active_session_running',JSON.stringify({
                  ...cached,...patch,elapsedCountUp:patch.elapsedSeconds,updatedAt:now,
                }));
            }
          } catch (error) {console.warn('Mini native state cache update skipped:',error);}
          return {...prev,...patch};
        });
      } catch (error) {console.warn('Mini native timer reconcile unavailable:',error);}
      finally {inFlight=false;}
    };
    void refresh();
    const onVisible=()=>{if(!document.hidden)void refresh();};
    const poll=window.setInterval(()=>{void refresh();},1000);
    document.addEventListener('visibilitychange',onVisible);
    window.addEventListener('pageshow',onVisible);
    return ()=>{
      disposed=true;
      window.clearInterval(poll);
      document.removeEventListener('visibilitychange',onVisible);
      window.removeEventListener('pageshow',onVisible);
    };
  }, [localMinimizedSession?.startedAt, isSessionActive]);


  // Tablet & Phone authentication persistence: never flash or dump user to landing screen
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(() => {
    // Native WebView must wait for Firebase Auth initialization, not trust stale
    // localStorage user IDs left by a previous account or an interrupted login.
    if (isAndroidNativeAuth) return true;
    if (typeof window !== 'undefined') {
      const hadAuth = localStorage.getItem('fokus_user_authenticated') === 'true';
      const stored = getStoredProfile();
      return hadAuth || Boolean(stored.userId);
    }
    return false;
  });
  const [isGuestMode, setIsGuestMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('fokus_guest_mode') === 'true';
    }
    return false;
  });

  // Persistence data
  const [sessions, setSessions] = useState<FocusSession[]>([]);
  const [tasks, setTasks] = useState<FocusTask[]>([]);
  const [profile, setProfile] = useState<UserProfile>(getStoredProfile());
  const [peers, setPeers] = useState<StudentPeer[]>([]);

  // Adaptive Device Mode (Auto-detection + manual override in settings)
  const {
    deviceMode,
    detectedDevice,
    activeDevice,
    setDeviceMode,
    isMobile,
    isTablet,
    isDesktop,
  } = useDeviceMode(profile.deviceModePreference || 'auto');

  // Live Toast for Incoming Alev / Cheer Notifications & Cloud Auto-Backup
  const [incomingCheer, setIncomingCheer] = useState<CheerNotification | null>(null);
  const [cloudBackupToast, setCloudBackupToast] = useState<string | null>(null);

  // Branch-specific subjects automatically aligned to profile's study track
  const subjects = getDefaultSubjectsForTrack(profile.studyTrack || 'Sayısal');

  // Setup form state
  const [durationMinutes, setDurationMinutes] = useState<number>(45);
  const [selectedSubject, setSelectedSubject] = useState<SubjectItem>(subjects[0]);
  const [selectedTask, setSelectedTask] = useState<FocusTask | null>(null);

  // Flight Airports
  const [originAirport, setOriginAirport] = useState<FlightAirport>(TURKEY_AIRPORTS[0]);
  const [destAirport, setDestAirport] = useState<FlightAirport>(WORLD_AIRPORTS[2]); // Tokyo HND

  // Timer mode state (countdown vs stopwatch)
  const [timerType, setTimerType] = useState<'countdown' | 'stopwatch'>('stopwatch');

  // Forest selected tree species
  const [selectedTreeSpecies, setSelectedTreeSpecies] = useState<string>('Meşe Ağacı');

  // Active focus session state
  const [isSessionActive, setIsSessionActive] = useState<boolean>(false);

  // Modals state
  const [isAudioModalOpen, setIsAudioModalOpen] = useState<boolean>(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState<boolean>(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState<boolean>(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState<'modes' | 'breaks' | 'notifications' | 'connections' | 'theme' | 'security' | 'backup'>('modes');
  const [isMarketModalOpen, setIsMarketModalOpen] = useState<boolean>(false);
  const [isAchievementsModalOpen, setIsAchievementsModalOpen] = useState<boolean>(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState<boolean>(false);

  // PWA (Progressive Web App) Install Hook
  const { isInstallable, installApp, showWelcomeBanner, dismissBanner } = usePWAInstall();

  const [currentAmbientTrack, setCurrentAmbientTrack] = useState<string | null>(null);
  const [audioVolume, setAudioVolume] = useState<number>(0.5);

  // Load initial local storage data
  useEffect(() => {
    // Check Spotify OAuth redirect code (?code=...) on app load
    spotifyService.checkRedirectCode();

    const loadedSessions = getStoredSessions();
    const loadedTasks = getStoredTasks();
    const loadedProfile = getStoredProfile();

    setSessions(loadedSessions);
    setTasks(loadedTasks);
    setProfile(loadedProfile);

    const initialSubjects = getDefaultSubjectsForTrack(loadedProfile.studyTrack || 'Sayısal');
    if (initialSubjects.length > 0) {
      setSelectedSubject(initialSubjects[0]);
    }

    // Aynı cihazda devam eden bir odak seansı varsa (kullanıcı uygulamadan çıkıp geri girdiyse)
    // direkt aynı focus ekranını aç ve duvar saati (wall-clock) üzerinden süreyi kaldığı saniyeden sürdür!
    try {
      const runningRaw = localStorage.getItem('fokus_active_session_running');
      if (runningRaw) {
        const saved = JSON.parse(runningRaw);
        const startT = saved?.startTime || saved?.anchorTimestamp || 0;
        const isExpired = Date.now() - startT > 24 * 3600 * 1000;
        if (
          isExpired ||
          saved?.isFinished ||
          saved?.isActive === false ||
          isSessionTerminated(startT)
        ) {
          localStorage.removeItem('fokus_active_session_running');
        } else if (saved && saved.mode) {
          setCurrentActiveMode(saved.mode);
          setSelectedSubject(saved.subject || SERBEST_CALISMA_SUBJECT);
          setDurationMinutes(saved.plannedMinutes || 45);
          setTimerType(saved.timerType || 'countdown');
          if (saved.selectedTaskId) {
            setSelectedTask(loadedTasks.find((t) => t.id === saved.selectedTaskId) || null);
          }
          if (saved.originAirport) setOriginAirport(saved.originAirport);
          if (saved.destAirport) setDestAirport(saved.destAirport);
          if (saved.selectedTreeSpecies) setSelectedTreeSpecies(saved.selectedTreeSpecies);
          setIsSessionActive(true);
        }
      }
    } catch {
      localStorage.removeItem('fokus_active_session_running');
    }

    // Listen for global cloud restore events so any modal/button updates React state immediately
    const handleCloudRestoredEvent = (e: Event) => {
      const custom = e as CustomEvent<{
        sessions?: FocusSession[];
        tasks?: FocusTask[];
        profile?: UserProfile;
      }>;
      if (custom.detail) {
        if (Array.isArray(custom.detail.sessions)) setSessions(custom.detail.sessions);
        if (Array.isArray(custom.detail.tasks)) setTasks(custom.detail.tasks);
        if (custom.detail.profile) setProfile(custom.detail.profile);
      } else {
        setSessions(getStoredSessions());
        setTasks(getStoredTasks());
        setProfile(getStoredProfile());
      }
    };

    window.addEventListener('fokus-cloud-restored', handleCloudRestoredEvent);
    return () => {
      window.removeEventListener('fokus-cloud-restored', handleCloudRestoredEvent);
    };
  }, []);

  // A tap on the Android foreground notification always returns to the
  // running Focus screen, even if the user previously minimized the session
  // and navigated to Tasks or Statistics. Do not start a new timer.
  useEffect(() => {
    const openFocusFromNotification = (fromServiceWorker = false) => {
      const url = new URL(window.location.href);
      const hasDeepLink = url.searchParams.get('nevofocus_focus') === '1';
      if (!hasDeepLink && !fromServiceWorker) return;
      // Consume only this one-shot intent; keep the TWA bridge marker intact.
      if (hasDeepLink) {
        url.searchParams.delete('nevofocus_focus');
        window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
      }
      setCurrentTab('focus');
      try {
        const raw = localStorage.getItem('fokus_active_session_running');
        if (!raw) return;
        const saved = JSON.parse(raw);
        const startedAt = saved?.startTime || saved?.anchorTimestamp || 0;
        if (!startedAt || saved?.isFinished || saved?.isActive === false ||
            Date.now() - startedAt > 24 * 3600 * 1000 || isSessionTerminated(startedAt) ||
            !['clock', 'exam', 'forest', 'climb', 'flight', 'dive'].includes(saved?.mode)) return;

        setCurrentActiveMode(saved.mode);
        setSelectedSubject(saved.subject || SERBEST_CALISMA_SUBJECT);
        setDurationMinutes(saved.plannedMinutes || 45);
        setTimerType(saved.timerType === 'stopwatch' ? 'stopwatch' : 'countdown');
        const storedTasks = getStoredTasks();
        setSelectedTask(saved.selectedTaskId
          ? storedTasks.find((task) => task.id === saved.selectedTaskId) || null
          : null);
        if (saved.originAirport) setOriginAirport(saved.originAirport);
        if (saved.destAirport) setDestAirport(saved.destAirport);
        if (saved.selectedTreeSpecies) setSelectedTreeSpecies(saved.selectedTreeSpecies);
        // Mounting ActiveFocusSession reconciles the notification button state
        // from Android's authoritative service before resuming display.
        setLocalMinimizedSession(null);
        setIsSessionActive(true);
      } catch (error) {
        console.warn('[NevoFocus] Notification Focus restore:', error);
      }
    };

    const handleServiceWorkerOpen = () => openFocusFromNotification(true);
    openFocusFromNotification();
    // pageshow/popstate callbacks pass Event, not a boolean request.
    const handleUrlOpen = () => openFocusFromNotification();
    window.addEventListener('pageshow', handleUrlOpen);
    window.addEventListener('popstate', handleUrlOpen);
    window.addEventListener('nevofocus:notification-open', handleServiceWorkerOpen);
    // Capacitor delivers cold-start notification intents only once the React
    // listener exists; Android retries until this explicit readiness flag.
    const focusWindow = window as Window & { __nevofocusFocusListenerReady?: boolean };
    focusWindow.__nevofocusFocusListenerReady = true;
    return () => {
      focusWindow.__nevofocusFocusListenerReady = false;
      window.removeEventListener('pageshow', handleUrlOpen);
      window.removeEventListener('popstate', handleUrlOpen);
      window.removeEventListener('nevofocus:notification-open', handleServiceWorkerOpen);
    };
  }, []);

  // Primary real-time streams below subscribe to ALL authenticated session
  // and task documents. Never listen to truncated backup envelopes (400
  // records) as a source of truth: they can overwrite fresher cloud edits.

  // Update selected subject when profile's track changes (NEVER overwrite active session or Serbest Çalışma)
  useEffect(() => {
    if (isSessionActive) return;
    if (selectedSubject?.name === 'Serbest Çalışma') return;
    const trackSubjects = getDefaultSubjectsForTrack(profile.studyTrack || 'Sayısal');
    if (trackSubjects.length > 0) {
      const isStillValid = trackSubjects.some((s) => s.name === selectedSubject?.name);
      if (!isStillValid) {
        setSelectedSubject(trackSubjects[0]);
      }
    }
  }, [profile.studyTrack, isSessionActive, selectedSubject?.name]);

  // Fast loading safety timeout: unlock within max 1500ms so auth has time to hydrate without showing wrong state
  useEffect(() => {
    if (isAndroidNativeAuth) return;
    const timer = setTimeout(() => {
      setIsAuthChecking(false);
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

  // Firebase Auth listener and Firestore sync
  useEffect(() => {
    let alive = true;
    let authEpoch = 0;
    let listenerCleanups: Array<() => void> = [];
    const clearListeners = () => {
      for (const cleanup of listenerCleanups) cleanup();
      listenerCleanups = [];
    };
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const myEpoch = ++authEpoch;
      clearListeners();
      if (user) {
        // Bind and isolate the cache BEFORE writing new user profile fields.
        // A different Google account must never inherit the previous account's records.
        try {
          bindAccountCache(user.uid);
        } catch (error) {
          console.error('Account cache isolation blocked unsafe sync:', error);
          setCloudBackupToast('Hesap önbelleği korunamadı. Senkronizasyon durduruldu; depolama alanını kontrol et.');
          setIsAuthChecking(false);
          return;
        }
        setSessions(getStoredSessions());
        setTasks(getStoredTasks());
        setProfile(getStoredProfile());
      } else {
        // Park owner-only records before showing a guest or another sign-in.
        try { parkAccountCache(); }
        catch (error) { console.warn('Could not park signed-out account cache:', error); }
      }
      setCurrentUser(user);

      if (user) {
        // Immediately sync local profile with Google auth data so name and PP appear instantly without waiting or page refresh
        const userPhoto = user.photoURL || '';
        const userDisplayName = user.displayName || user.email?.split('@')[0] || 'Öğrenci';
        const immediateProfile = updateStoredProfile({
          userId: user.uid,
          email: user.email || '',
          name: userDisplayName,
          avatarUrl: userPhoto,
          hasCompletedOnboarding: true,
        });
        setProfile(immediateProfile);

        // INSTANT UNLOCK: Immediately display the app panel without waiting for cloud fetch!
        setIsAuthChecking(false);

        // Fetch user document from Firestore in the background to sync profile
        try {
          const userDocRef = doc(db, 'users', user.uid);
          const snap = await getDoc(userDocRef);
          if (!alive || myEpoch !== authEpoch || auth.currentUser?.uid !== user.uid) return;

          if (snap.exists()) {
            const data = snap.data();
            const userPhoto = user.photoURL || '';
            const resolvedAvatar = (typeof data.avatarUrl === 'string' && data.avatarUrl) ? data.avatarUrl : userPhoto;
            const resolvedName = (typeof data.name === 'string' && data.name) ? data.name : ((typeof data.displayName === 'string' && data.displayName) ? data.displayName : (user.displayName || 'Öğrenci'));

            const mergedProfile = updateStoredProfile({
              userId: user.uid,
              email: user.email || '',
              name: resolvedName,
              avatarUrl: resolvedAvatar,
              avatarColor: typeof data.avatarColor === 'string' ? data.avatarColor : '#ff5500',
              targetUniversity: typeof data.targetUniversity === 'string' ? data.targetUniversity : '',
              targetDepartment: typeof data.targetDepartment === 'string' ? data.targetDepartment : '',
              targetExam: typeof data.targetExam === 'string' ? data.targetExam : 'YKS 2026 Sayısal',
              preferredFocusMode: ['clock', 'exam', 'forest', 'climb', 'flight', 'dive'].includes(data.preferredFocusMode) ? data.preferredFocusMode : (immediateProfile.preferredFocusMode || 'clock'),
              studyTrack: typeof data.studyTrack === 'string' ? data.studyTrack : 'Sayısal',
              dailyGoalHours: parseNumericField(data.dailyGoalHours, 6),
              currentStreakDays: parseNumericField(data.streakDays ?? data.currentStreakDays, 0),
              totalFocusHours: parseNumericField(data.totalFocusHours, 0),
              cheersReceived: parseNumericField(data.cheersReceived, 0),
              restDaySelectionMode: data.restDaySelectionMode === 'weekly' ? 'weekly' : 'dates',
              excludedRestDates: Array.isArray(data.excludedRestDates) ? data.excludedRestDates : (immediateProfile.excludedRestDates || []),
              weeklyRestDays: Array.isArray(data.weeklyRestDays) ? data.weeklyRestDays : (immediateProfile.weeklyRestDays || []),
              customRestDates: Array.isArray(data.customRestDates) ? data.customRestDates : (immediateProfile.customRestDates || []),
              musicConnections: data.musicConnections || immediateProfile.musicConnections,
              hasCompletedOnboarding: true,
            });
            setProfile(mergedProfile);
            if (mergedProfile.musicConnections) {
              spotifyService.syncFromProfile(mergedProfile.musicConnections);
            }

            // Check if an active focus is running locally or on another device before marking idle
            let hasActiveFocusAnywhere = Boolean(localStorage.getItem('fokus_active_session_running'));
            if (!hasActiveFocusAnywhere) {
              try {
                const activeSnap = await getDoc(doc(db, 'users', user.uid, 'active_focus', 'current'));
                if (activeSnap.exists() && !activeSnap.data()?.isFinished) {
                  hasActiveFocusAnywhere = true;
                }
              } catch {}
            }

            if (!hasActiveFocusAnywhere) {
              safeSetDoc(
                userDocRef,
                {
                  status: 'idle',
                  currentSubject: '',
                  currentSeconds: 0,
                  lastActiveAt: Date.now(),
                },
                { merge: true }
              ).catch(() => {});
            }
          } else {
            // Document doesn't exist yet for this logged in user, create default safely with Google data
            const userPhoto = user.photoURL || '';
            const userDisplayName = user.displayName || user.email?.split('@')[0] || 'Öğrenci';
            const defaultUserData = {
              userId: user.uid,
              email: user.email || '',
              displayName: userDisplayName,
              name: userDisplayName,
              avatarUrl: userPhoto,
              targetExam: 'YKS 2026 Sayısal',
              studyTrack: 'Sayısal',
              dailyGoalHours: 6,
              streakDays: 1,
              totalFocusMinutes: 0,
              hasCompletedOnboarding: true,
              createdAt: Date.now(),
              updatedAt: Date.now(),
            };
            await safeSetDoc(userDocRef, defaultUserData, { merge: true });
            const mergedProfile = updateStoredProfile(defaultUserData);
            setProfile(mergedProfile);
          }

          // 2. Bidirectional sync: Pull cloud sessions & tasks first, merge with local data
          const restoreResult = await restoreAllFromFirestore(user);
          if (!alive || myEpoch !== authEpoch || auth.currentUser?.uid !== user.uid) return;
          if (restoreResult.success) {
            setSessions(restoreResult.sessions);
            setTasks(restoreResult.tasks);
            if (restoreResult.profile) {
              setProfile(restoreResult.profile);
            }
          }

          // 3. Upload merged sessions and tasks to Firestore
          if (restoreResult.success) {
            const result = await syncAllToFirestore(
              user,
              restoreResult.sessions,
              restoreResult.tasks,
              restoreResult.profile || getStoredProfile()
            );
            if (!result.success) console.warn('Initial cloud upload queued for retry:', result.message);
          } else {
            console.warn('Cloud restore incomplete; blocking upload to protect data:', restoreResult.message);
          }
        } catch (err) {
          console.warn('User profile sync notice:', err);
        }

        if (!alive || myEpoch !== authEpoch || auth.currentUser?.uid !== user.uid) return;

        // Attach Firestore listener for user's private sessions
        const sessionsCol = collection(db, 'users', user.uid, 'sessions');
        const unsubSessions = onSnapshot(
          sessionsCol,
          { includeMetadataChanges: true },
          (snapshot) => {
            if (!alive || myEpoch !== authEpoch || auth.currentUser?.uid !== user.uid) return;
            // Cache snapshots may contain older device history, and pending
            // local writes are NOT verified cloud copies. Wait for server.
            if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
            const cloud: (FocusSession & {deleted?: boolean;updatedAt?:number})[] = [];
            snapshot.forEach(d => {
              const data = {...d.data(), id:d.id} as FocusSession & {deleted?:boolean;updatedAt?:number};
              cloud.push(data);
              if (data.deleted) markSessionDeletedId(data.id);
            });
            const deleted = collectDeletedIds(cloud, new Set(getDeletedSessionIds()));
            const local = getStoredSessions();
            const merged = mergeSyncedRecords(local, cloud, deleted, 'session');
            if (JSON.stringify(merged) !== JSON.stringify(local)) {
              setAllStoredSessions(merged);
              setSessions(merged);
            }
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/sessions`)
        );

        // Attach Firestore listener for user's private tasks
        const tasksCol = collection(db, 'users', user.uid, 'tasks');
        const unsubTasks = onSnapshot(
          tasksCol,
          { includeMetadataChanges: true },
          (snapshot) => {
            if (!alive || myEpoch !== authEpoch || auth.currentUser?.uid !== user.uid) return;
            if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
            const cloud: (FocusTask & {deleted?:boolean;updatedAt?:number})[] = [];
            snapshot.forEach(d => {
              const data = {...d.data(), id:d.id} as FocusTask & {deleted?:boolean;updatedAt?:number};
              cloud.push(data);
              if (data.deleted) markTaskDeletedId(data.id);
            });
            const deleted = collectDeletedIds(cloud,new Set(getDeletedTaskIds()));
            const local = getStoredTasks();
            const merged = mergeSyncedRecords(local,cloud,deleted,'task');
            if (JSON.stringify(merged) !== JSON.stringify(local)) {
              setAllStoredTasks(merged);
              setTasks(merged);
            }
          },
          (err) => handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/tasks`)
        );

        // Attach Firestore listener for incoming cheer/flame notifications
        const cheersCol = collection(db, 'users', user.uid, 'cheers');
        const unsubCheers = onSnapshot(
          cheersCol,
          (snapshot) => {
            snapshot.docChanges().forEach((change) => {
              if (change.type === 'added') {
                const raw = change.doc.data();
                const createdAtNum = parseNumericField(raw.createdAt, 0);
                // Only alert if within last 60 seconds
                if (Date.now() - createdAtNum < 60000) {
                  soundEngine.playCompletionBell();
                  const sanitizedCheer: CheerNotification = {
                    id: change.doc.id,
                    fromUserId: typeof raw.fromUserId === 'string' ? raw.fromUserId : 'guest',
                    fromUserName: typeof raw.fromUserName === 'string' ? raw.fromUserName : 'Öğrenci',
                    fromUserAvatarUrl: typeof raw.fromUserAvatarUrl === 'string' ? raw.fromUserAvatarUrl : '',
                    toUserId: user.uid,
                    createdAt: createdAtNum,
                    read: false,
                  };
                  setIncomingCheer(sanitizedCheer);
                  setTimeout(() => {
                    setIncomingCheer((curr) => (curr?.id === change.doc.id ? null : curr));
                  }, 6000);
                }
              }
            });
          },
          () => {
            // ignore
          }
        );

        // Attach Firestore listener for cross-device active focus session sync (tablet <-> phone <-> PC)
        const activeFocusDoc = doc(db, 'users', user.uid, 'active_focus', 'current');
        const unsubActiveFocus = onSnapshot(
          activeFocusDoc,
          (snapshot) => {
            if (snapshot.exists()) {
              const data = snapshot.data();
              if (data && data.mode && data.subject && !data.isFinished && data.isActive !== false) {
                const startedAt = parseNumericField(data.startedAt, Date.now());
                const isStale = Date.now() - startedAt > 24 * 60 * 60 * 1000;
                if (isStale || isSessionTerminated(startedAt)) {
                  setCloudActiveSession(null);
                  try {
                    deleteDoc(activeFocusDoc).catch(() => {});
                  } catch {}
                  return;
                }
                const isPaused = Boolean(data.isPaused);
                const isCampActive = Boolean(data.isCampActive);
                const elapsedSeconds = parseNumericField(data.elapsedSeconds, 0);
                const accumulatedFocusSeconds =
                  typeof data.accumulatedFocusSeconds === 'number'
                    ? data.accumulatedFocusSeconds
                    : elapsedSeconds;
                const anchorTimestamp =
                  data.anchorTimestamp === null
                    ? null
                    : typeof data.anchorTimestamp === 'number'
                    ? data.anchorTimestamp
                    : !isPaused && !isCampActive
                    ? parseNumericField(data.updatedAt, startedAt)
                    : null;

                const remoteDeviceId = typeof data.deviceId === 'string' ? data.deviceId : undefined;
                const myDeviceId = getDeviceId();
                const isRemoteDevice = Boolean(remoteDeviceId && remoteDeviceId !== myDeviceId);

                setCloudActiveSession({
                  mode: data.mode,
                  subject: data.subject,
                  plannedMinutes: parseNumericField(data.plannedMinutes, 45),
                  startedAt,
                  elapsedSeconds,
                  anchorTimestamp,
                  accumulatedFocusSeconds,
                  breakAnchorTimestamp:
                    typeof data.breakAnchorTimestamp === 'number' ? data.breakAnchorTimestamp : null,
                  accumulatedBreakSeconds: parseNumericField(data.accumulatedBreakSeconds, 0),
                  isPaused,
                  isCampActive,
                  breakSeconds: parseNumericField(data.breakSeconds, 0),
                  breakCount: parseNumericField(data.breakCount, 0),
                  timerType: data.timerType === 'stopwatch' ? 'stopwatch' : 'countdown',
                  selectedTreeSpecies: data.selectedTreeSpecies,
                  originAirport: data.originAirport,
                  destAirport: data.destAirport,
                  selectedTaskId: data.selectedTaskId,
                  selectedTaskTitle: data.selectedTaskTitle,
                  deviceId: remoteDeviceId,
                  deviceName: typeof data.deviceName === 'string' ? data.deviceName : undefined,
                  isRemoteDevice,
                });
              } else {
                setCloudActiveSession(null);
              }
            } else {
              setCloudActiveSession(null);
            }
          },
          () => {
            // ignore
          }
        );

        try {
          localStorage.setItem('fokus_user_authenticated', 'true');
          localStorage.setItem('fokus_user_uid', user.uid);
          localStorage.removeItem('fokus_guest_mode');
          setIsGuestMode(false);
        } catch {}

        listenerCleanups = [unsubSessions, unsubTasks, unsubCheers, unsubActiveFocus];
        if (!alive || myEpoch !== authEpoch || auth.currentUser?.uid !== user.uid) {
          clearListeners();
        }
      } else {
        // Visitor is not logged in via Firebase Auth popup (e.g. tablet browser or guest mode):
        // Pull cloud sessions & tasks automatically in background if user had an account or empty local storage!
        setIsOnboardingOpen(false);
        setSessions(getStoredSessions());
        setTasks(getStoredTasks());
        setProfile(getStoredProfile());
        setCloudActiveSession(null);

        // Never restore an account without a real Firebase Auth principal.
        // Guests can work locally; their data stays separate from owner cloud data.
      }
      setIsAuthChecking(false);
    });

    return () => {
      alive = false;
      authEpoch++;
      clearListeners();
      unsubscribe();
    };
  }, []);

  // Compute 100% Real Stats & Real Streak (Rest days preserve streak)
  const realStreak = useMemo(() => calculateRealStreak(sessions, profile), [sessions, profile]);
  const realTotalHours = useMemo(() => calculateTotalFocusHours(sessions), [sessions]);
  const todayMinutes = useMemo(() => calculateTodayMinutes(sessions), [sessions]);

  // Sync computed stats into dynamic profile representation (memoized to avoid re-render cascades)
  const dynamicProfile: UserProfile = useMemo(() => ({
    ...profile,
    currentStreakDays: realStreak,
    totalFocusHours: realTotalHours,
    todayTotalMinutes: todayMinutes,
  }), [profile, realStreak, realTotalHours, todayMinutes]);

  // Automatic cloud backup: fast on edits and reconnect, but do not reread
  // thousands of Firestore documents every 3 minutes when NOTHING changed.
  // A failed sync is always retried. A clean account is reverified periodically.
  const lastVerifiedSyncRef = useRef<{uid: string; fingerprint: string; at: number}>({
    uid: '', fingerprint: '', at: 0,
  });
  useEffect(() => {
    const uid = currentUser?.uid;
    if (!uid || isAuthChecking || !accountCacheIsBound(uid)) return;
    let running = false;
    let cancelled = false;
    const attempt = async () => {
      if (cancelled || running || !navigator.onLine ||
        auth.currentUser?.uid !== uid || !accountCacheIsBound(uid)) return;
      const localSessions = getStoredSessions();
      const localTasks = getStoredTasks();
      const localProfile = getStoredProfile();
      const fingerprint = JSON.stringify({sessions:localSessions, tasks:localTasks, profile:localProfile});
      const previous = lastVerifiedSyncRef.current;
      if (previous.uid === uid && previous.fingerprint === fingerprint &&
          Date.now() - previous.at < 20 * 60 * 1000) return;
      running = true;
      try {
        const result = await syncAllToFirestore(
          auth.currentUser, localSessions, localTasks, localProfile
        );
        if (result.success && !cancelled && auth.currentUser?.uid === uid) {
          lastVerifiedSyncRef.current = {
            uid, at: Date.now(),
            fingerprint: JSON.stringify({
              sessions: getStoredSessions(), tasks: getStoredTasks(), profile: getStoredProfile()
            }),
          };
        } else if (!result.success && !cancelled) {
          console.warn('Automatic Firebase backup will retry:', result.message);
        }
      } catch (error) {
        console.warn('Automatic Firebase backup retry:', error);
      } finally { running = false; }
    };
    const onOnline = () => { void attempt(); };
    const onVisible = () => {
      if (document.visibilityState === 'visible') void attempt();
    };
    const debounce = window.setTimeout(() => { void attempt(); }, 6000);
    // Check for unsaved edits every 2 min; clean accounts only hit Firebase
    // every 20 min. Reconnect and visibility events still try immediately.
    const retry = window.setInterval(() => { void attempt(); }, 2 * 60 * 1000);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearTimeout(debounce);
      window.clearInterval(retry);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [currentUser?.uid, isAuthChecking, sessions, tasks, profile]);

  // Tab switches never return the focus page to the old mode-selection hub.
  const handleSelectTab = useCallback((tab: 'focus' | 'tasks' | 'stats' | 'rooms' | 'students') => {
    setTimeout(() => soundEngine.playClick(), 0);
    setCurrentTab(tab);
  }, []);

  // Read live running session telemetry from localStorage / minimized state
  const getLiveRunningTelemetry = useCallback(() => {
    try {
      const raw = localStorage.getItem('fokus_active_session_running');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && !parsed.isFinished && parsed.isActive !== false) {
          const isPaused = Boolean(parsed.isPaused);
          const isCampActive = Boolean(parsed.isCampActive);
          const accFocus = typeof parsed.accumulatedFocusSeconds === 'number'
            ? parsed.accumulatedFocusSeconds
            : (parsed.elapsedCountUp || parsed.elapsedSeconds || 0);
          const anchor = typeof parsed.anchorTimestamp === 'number' ? parsed.anchorTimestamp : null;
          const liveSecs = (!isPaused && !isCampActive && anchor)
            ? accFocus + Math.max(0, Math.floor((Date.now() - anchor) / 1000))
            : accFocus;
          const subjName = parsed.selectedTaskTitle
            ? `${parsed.subject?.name || 'Odak'} · ${parsed.selectedTaskTitle}`
            : (parsed.subject?.name || 'Serbest Çalışma');
          return {
            isRunning: true,
            status: (isPaused || isCampActive ? 'break' : 'studying') as 'studying' | 'break',
            currentSeconds: liveSecs,
            currentSubject: subjName,
            currentMode: (parsed.mode || currentActiveMode || 'forest') as FocusModeType,
          };
        }
      }
    } catch {}
    return {
      isRunning: false,
      status: 'idle' as const,
      currentSeconds: 0,
      currentSubject: '',
      currentMode: (currentActiveMode || 'forest') as FocusModeType,
    };
  }, [currentActiveMode]);

  // Sync user status & study hours to Firestore for real community & room visibility
  const updateCloudStatus = useCallback(async (status: 'studying' | 'idle' | 'break', subjectName?: string, isOnlineOverride = true) => {
    const effectiveUid = resolveSyncIdentity(currentUser || auth.currentUser, profile).uid;
    if (!effectiveUid) return;
    try {
      const liveInfo = getLiveRunningTelemetry();
      const resolvedStatus = status === 'idle' && !liveInfo.isRunning ? 'idle' : (liveInfo.isRunning ? liveInfo.status : status);
      const resolvedSecs = resolvedStatus === 'idle' ? 0 : liveInfo.currentSeconds;

      const todayStr = getLocalDateString(new Date());
      let savedRoomId = '';
      try {
        savedRoomId = localStorage.getItem('fokus_active_joined_room_id_v3') || '';
      } catch {}

      const userDocRef = doc(db, 'users', effectiveUid);
      await safeSetDoc(
        userDocRef,
        {
          name: profile.name || 'Öğrenci',
          displayName: profile.name || 'Öğrenci',
          initials: profile.initials || 'Ö',
          avatarUrl: profile.avatarUrl || '',
          avatarColor: profile.avatarColor || '#ff5500',
          targetUniversity: profile.targetUniversity || '',
          targetDepartment: profile.targetDepartment || '',
          targetExam: profile.targetExam || 'YKS 2026',
          studyTrack: profile.studyTrack || 'Sayısal',
          status: resolvedStatus,
          currentSubject: resolvedStatus === 'idle' ? '' : (subjectName || liveInfo.currentSubject || 'Serbest Çalışma'),
          currentMode: liveInfo.currentMode || currentActiveMode || 'forest',
          currentSeconds: resolvedSecs,
          todayDateString: todayStr,
          // Presence is not an achievement. Never overwrite completed
          // study statistics with uncommitted live minutes every 20 seconds.
          activeFocusSeconds: resolvedSecs,
          activeRoomId: savedRoomId,
          isOnline: isOnlineOverride,
          lastActiveAt: Date.now(),
        },
        { merge: true }
      );
    } catch {
      // ignore
    }
  }, [currentUser?.uid, profile, getLiveRunningTelemetry, currentActiveMode, todayMinutes, realTotalHours, realStreak]);

  // Continuous 20-second presence & study-hours heartbeat + offline detection on tab close
  useEffect(() => {
    const effectiveUid = resolveSyncIdentity(currentUser || auth.currentUser, profile).uid;
    if (!effectiveUid) return;

    const sendHeartbeat = () => {
      const live = getLiveRunningTelemetry();
      if (isSessionActive || localMinimizedSession || live.isRunning) {
        updateCloudStatus(live.status, live.currentSubject, true);
      } else {
        updateCloudStatus('idle', '', !document.hidden);
      }
    };

    sendHeartbeat();
    const interval = window.setInterval(sendHeartbeat, 20000);

    const handleVisibility = () => {
      if (!document.hidden) {
        sendHeartbeat();
      }
    };

    const handleBeforeUnload = () => {
      const live = getLiveRunningTelemetry();
      if (!isSessionActive && !localMinimizedSession && !live.isRunning) {
        const userDocRef = doc(db, 'users', effectiveUid);
        safeSetDoc(
          userDocRef,
          {
            status: 'idle',
            currentSeconds: 0,
            currentSubject: '',
            isOnline: false,
            lastActiveAt: Date.now(),
          },
          { merge: true }
        ).catch(() => {});
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handleBeforeUnload);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handleBeforeUnload);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [currentUser?.uid, profile.userId, isSessionActive, localMinimizedSession, getLiveRunningTelemetry, updateCloudStatus]);

  // Cloud preferences should update the setup screen without interrupting any live timer.
  useEffect(() => {
    const runningOnThisDevice = typeof window !== 'undefined' &&
      Boolean(localStorage.getItem('fokus_active_session_running'));
    if (isSessionActive || localMinimizedSession || cloudActiveSession || runningOnThisDevice) return;
    setCurrentActiveMode(profile.preferredFocusMode || 'clock');
  }, [profile.preferredFocusMode, isSessionActive, localMinimizedSession, cloudActiveSession]);

  const handleStartSession = () => {
    let subToUse = selectedSubject;
    if (!selectedTask) {
      subToUse = SERBEST_CALISMA_SUBJECT;
      setSelectedSubject(SERBEST_CALISMA_SUBJECT);
    } else if (!subToUse) {
      subToUse = subjects.find((s) => s.name === selectedTask.subjectName) || SERBEST_CALISMA_SUBJECT;
      setSelectedSubject(subToUse);
    }
    const now = Date.now();
    try {
      localStorage.setItem(
        'fokus_active_session_running',
        JSON.stringify({
          startTime: now,
          anchorTimestamp: now,
          accumulatedFocusSeconds: 0,
          breakAnchorTimestamp: null,
          accumulatedBreakSeconds: 0,
          mode: currentActiveMode || 'clock',
          subject: subToUse || SERBEST_CALISMA_SUBJECT,
          plannedMinutes: durationMinutes,
          timerType,
          elapsedSeconds: 0,
          elapsedCountUp: 0,
          breakSeconds: 0,
          isPaused: false,
          isCampActive: false,
          selectedTaskId: selectedTask?.id,
          selectedTaskTitle: selectedTask?.title,
          selectedTreeSpecies,
          originAirport,
          destAirport,
          deviceId: getDeviceId(),
          deviceName: getDeviceName(),
          updatedAt: now,
        })
      );
    } catch {}
    setLocalMinimizedSession(null);
    setCloudActiveSession(null);
    setIsSessionActive(true);
    updateCloudStatus('studying', subToUse?.name || 'Serbest Çalışma');
  };

  const handleSessionComplete = async (newSession: FocusSession) => {
    markSessionTerminated();
    backgroundFocus.stopAll();
    if (isNativeFocusAvailable) void nativeFocus.stop();

    const finalSession: FocusSession = {
      ...newSession,
      subjectName: newSession.taskId ? newSession.subjectName : 'Serbest Çalışma',
    };
    const updated = saveSession(finalSession);
    setSessions(updated);
    setIsSessionActive(false);
    setLocalMinimizedSession(null);
    setCloudActiveSession(null);

    try {
      localStorage.removeItem('fokus_active_session_running');
    } catch {
      // ignore
    }

    // Complete linked task first so task completion is included in the automatic cloud backup
    let latestTasks = tasks;
    if (newSession.taskId) {
      soundEngine.playClick();
      latestTasks = toggleTaskDone(newSession.taskId);
      setTasks(latestTasks);
    }

    const updatedProfile = updateStoredProfile({
      totalFocusHours: calculateTotalFocusHours(updated),
      currentStreakDays: calculateRealStreak(updated, profile),
      todayTotalMinutes: calculateTodayMinutes(updated),
    });
    setProfile(updatedProfile);

    // HER FOCUS SEANSI TAMAMLANDIKTAN SONRA OTOMATİK BULUTA YEDEKLEME:
    const effectiveUser = currentUser || auth.currentUser;
    const { uid: effectiveUid } = resolveSyncIdentity(effectiveUser, updatedProfile);

    if (effectiveUid) {
      try {
        // Wipe running session in Firestore so no phantom floating pill renders
        const activeRef = doc(db, 'users', effectiveUid, 'active_focus', 'current');
        safeSetDoc(activeRef, { isFinished: true, isActive: false, updatedAt: Date.now() }, { merge: true }).catch(() => {});
        deleteDoc(activeRef).catch(() => {});
      } catch {}

      try {
        const sessionDocRef = doc(db, 'users', effectiveUid, 'sessions', finalSession.id);
        await safeSetDoc(sessionDocRef, {
          ...updated.find(s => s.id === finalSession.id),
          note: finalSession.note || '',
          taskId: finalSession.taskId || null,
          userId: effectiveUid,
          deleted: false,
          syncedAt: Date.now(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${effectiveUid}/sessions/${finalSession.id}`);
      }
    }

    // Tüm seansları, görevleri ve profili otomatik buluta yedekle (cihazlar arası tam senkronizasyon)
    syncAllToFirestore(effectiveUser, updated, latestTasks, updatedProfile)
      .then((res) => {
        if (res.success) {
          setCloudBackupToast('Odak tamamlandı ve buluta otomatik yedeklendi ☁️');
          setTimeout(() => {
            setCloudBackupToast(null);
          }, 4000);
        }
      })
      .catch(() => {});

    setCurrentTab('stats');
  };

  const handleAbandonSession = async (partialSession?: FocusSession) => {
    markSessionTerminated();
    backgroundFocus.stopAll();
    if (isNativeFocusAvailable) void nativeFocus.stop();
    setIsSessionActive(false);
    setLocalMinimizedSession(null);
    setCloudActiveSession(null);
    try {
      localStorage.removeItem('fokus_active_session_running');
    } catch {
      // ignore
    }

    const effectiveUser = currentUser || auth.currentUser;
    const effectiveUid = resolveSyncIdentity(effectiveUser, profile).uid;
    if (effectiveUid) {
      try {
        const activeRef = doc(db, 'users', effectiveUid, 'active_focus', 'current');
        safeSetDoc(activeRef, { isFinished: true, isActive: false, updatedAt: Date.now() }, { merge: true }).catch(() => {});
        await deleteDoc(activeRef).catch(() => {});
      } catch {}
    }

    if (partialSession && partialSession.completedSeconds >= 5) {
      const updated = saveSession(partialSession);
      setSessions(updated);

      if (currentUser) {
        try {
          const sessionDocRef = doc(db, 'users', currentUser.uid, 'sessions', partialSession.id);
          await safeSetDoc(sessionDocRef, {
            ...partialSession,
            note: partialSession.note || '',
            taskId: partialSession.taskId || null,
            userId: currentUser.uid,
          });

        } catch (err) {
          console.warn('Abandon save session notice:', err);
        }
      }

      const updatedProfile = updateStoredProfile({
        totalFocusHours: calculateTotalFocusHours([partialSession, ...sessions]),
      });
      setProfile(updatedProfile);
    }

    updateCloudStatus('idle');
  };

  const handleDeleteSession = async (sessionId: string) => {
    markSessionDeletedId(sessionId);
    const updated = sessions.filter((s) => s.id !== sessionId);
    setSessions(updated);
    setAllStoredSessions(updated);

    const updatedProfile = updateStoredProfile({
      totalFocusHours: calculateTotalFocusHours(updated),
      currentStreakDays: calculateRealStreak(updated, profile),
      todayTotalMinutes: calculateTodayMinutes(updated),
    });
    setProfile(updatedProfile);

    const effectiveUser = currentUser || auth.currentUser;
    const { uid: effectiveUid } = resolveSyncIdentity(effectiveUser, updatedProfile);
    if (effectiveUid) {
      try {
        const sessRef = doc(db, 'users', effectiveUid, 'sessions', sessionId);
        await safeSetDoc(sessRef, { id: sessionId, userId: effectiveUid, deleted: true, updatedAt: Date.now() }, { merge: true });
        // Do not physically delete. The tombstone must reach offline devices.
      } catch (err) {
        console.warn('Error deleting session from Firestore:', err);
      }
    }

    syncAllToFirestore(effectiveUser, updated, tasks, updatedProfile, {
      allowEmptyOverwrite: true,
    }).catch(() => {});
  };

  const handleAddTask = async (taskData: Omit<FocusTask, 'id' | 'createdAt'>) => {
    const newTask: FocusTask = {
      ...taskData,
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
      createdAt: Date.now(),
      userId: currentUser?.uid,
    };
    const updated = saveTask(newTask);
    setTasks(updated);

    if (currentUser) {
      try {
        const taskDocRef = doc(db, 'users', currentUser.uid, 'tasks', newTask.id);
        await safeSetDoc(taskDocRef, { ...updated.find(t => t.id === newTask.id), userId: currentUser.uid, deleted: false });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${currentUser.uid}/tasks/${newTask.id}`);
      }
    }
  };

  const handleToggleTask = async (taskId: string, manualDurationMinutes?: number) => {
    soundEngine.playClick();
    const updated = toggleTaskDone(taskId);
    setTasks(updated);

    const changed = updated.find((t) => t.id === taskId);
    if (currentUser && changed) {
      try {
        const taskDocRef = doc(db, 'users', currentUser.uid, 'tasks', taskId);
        await safeSetDoc(
          taskDocRef,
          {
            ...changed,
            id: taskId,
            userId: currentUser.uid,
            deleted: false,
            updatedAt: (changed as FocusTask & {updatedAt?:number}).updatedAt || Date.now(),
          },
          { merge: true }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.uid}/tasks/${taskId}`);
      }
    }

    // IF completed manually with explicit duration:
    if (changed && changed.isCompleted && manualDurationMinutes && manualDurationMinutes > 0) {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      const dateStr = changed.dateString || `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

      const manualSession: FocusSession = {
        id: `manual-task-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
        userId: currentUser?.uid,
        mode: 'forest',
        subjectId: `subj-${changed.subjectName}`,
        subjectName: changed.subjectName,
        subjectColor: changed.subjectColor || '#10b981',
        plannedMinutes: manualDurationMinutes,
        completedSeconds: manualDurationMinutes * 60,
        breakSeconds: 0,
        completed: true,
        timestamp: Date.now(),
        dateString: dateStr,
        startTimeString: timeStr,
        endTimeString: timeStr,
        note: `${changed.title} (${manualDurationMinutes} dk tamamlandı)`,
        taskId: changed.id,
        taskTitle: changed.title,
        forestInfo: {
          treeSpecies: 'Meşe Ağacı',
          treeLevel: Math.min(5, Math.floor(manualDurationMinutes / 20) + 1),
        },
      };

      const updatedSessions = saveSession(manualSession);
      setSessions(updatedSessions);

      if (currentUser) {
        try {
          const sessionDocRef = doc(db, 'users', currentUser.uid, 'sessions', manualSession.id);
          await safeSetDoc(sessionDocRef, { ...updatedSessions.find(s => s.id === manualSession.id), userId: currentUser.uid, deleted: false });

        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `users/${currentUser.uid}/sessions/${manualSession.id}`);
        }
      }

      const updatedProfile = updateStoredProfile({
        totalFocusHours: calculateTotalFocusHours([manualSession, ...sessions]),
        currentStreakDays: calculateRealStreak([manualSession, ...sessions], profile),
      });
      setProfile(updatedProfile);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    soundEngine.playClick();
    markTaskDeletedId(taskId);
    const updated = deleteTask(taskId);
    setTasks(updated);

    const effectiveUser = currentUser || auth.currentUser;
    const { uid: effectiveUid } = resolveSyncIdentity(effectiveUser, profile);
    if (effectiveUid) {
      try {
        const taskDocRef = doc(db, 'users', effectiveUid, 'tasks', taskId);
        await safeSetDoc(taskDocRef, { id: taskId, userId: effectiveUid, deleted: true, updatedAt: Date.now() }, { merge: true });
        // A deletion marker stays in Firestore to stop stale-device resurrection.
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${effectiveUid}/tasks/${taskId}`);
      }
    }

    syncAllToFirestore(effectiveUser, sessions, updated, profile, {
      allowEmptyOverwrite: true,
    }).catch(() => {});
  };

  const handleStartTaskWithMode = (task: FocusTask) => {
    soundEngine.playClick();
    setSelectedTask(task);
    setDurationMinutes(task.plannedMinutes);

    const matchedSubject = subjects.find((s) => s.name === task.subjectName) || {
      id: `sub-${task.subjectName}`,
      name: task.subjectName,
      color: task.subjectColor || '#10b981',
    };
    setSelectedSubject(matchedSubject);

    setCurrentTab('focus');
  };

  const handleCheerPeer = async (peerId: string) => {
    soundEngine.playCompletionBell();
  };

  const handleUpdateProfile = async (updatedData: Partial<UserProfile>) => {
    const updated = updateStoredProfile(updatedData);
    setProfile(updated);

    if (currentUser) {
      try {
        const userDocRef = doc(db, 'users', currentUser.uid);
        await safeSetDoc(
          userDocRef,
          {
            ...updatedData,
            ...(updatedData.musicConnections ? { musicConnections: safeMusicPreferences(updatedData.musicConnections) } : {}),
            updatedAt: Date.now(),
          },
          { merge: true }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${currentUser.uid}`);
      }
    }
  };

  const handleCompleteOnboarding = async (onboardingData: Partial<UserProfile>) => {
    const completeProfileData: Partial<UserProfile> = {
      ...onboardingData,
      hasCompletedOnboarding: true,
    };
    const updated = updateStoredProfile(completeProfileData);
    setProfile(updated);
    setIsOnboardingOpen(false);

    if (currentUser) {
      try {
        const userDocRef = doc(db, 'users', currentUser.uid);
        await safeSetDoc(
          userDocRef,
          {
            ...completeProfileData,
            email: currentUser.email || '',
            userId: currentUser.uid,
            createdAt: Date.now(),
            status: 'idle',
            todayTotalMinutes: 0,
            streakDays: 1,
            updatedAt: Date.now(),
          },
          { merge: true }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${currentUser.uid}`);
      }
    }
  };

  const handleSignOut = async () => {
    soundEngine.playClick();
    try {
      localStorage.removeItem('fokus_user_authenticated');
      localStorage.removeItem('fokus_user_uid');
      localStorage.removeItem('fokus_user_email');
      localStorage.removeItem('fokus_guest_mode');
      setIsGuestMode(false);
      await updateCloudStatus('idle');
      await signOut(auth);
      await signOutNativeGoogle();
      setCurrentUser(null);
      const fresh = getStoredProfile();
      fresh.userId = '';
      fresh.email = '';
      setProfile(fresh);
    } catch {
      // ignore
    }
  };

  const handleAccountDeleted = () => {
    setCurrentUser(null);
    try {
      localStorage.removeItem('fokus_user_authenticated');
      localStorage.removeItem('fokus_user_uid');
      localStorage.removeItem('fokus_user_email');
      localStorage.removeItem('fokus_guest_mode');
    } catch {}
    setIsGuestMode(false);
    const fresh = getStoredProfile();
    fresh.userId = '';
    fresh.email = '';
    setProfile(fresh);
    setSessions([]);
    setTasks([]);
  };

  // Theme styling
  const themeBackground =
    dynamicProfile.theme === 'ocean'
      ? 'bg-[#05131f]'
      : dynamicProfile.theme === 'emerald'
      ? 'bg-[#06170e]'
      : dynamicProfile.theme === 'midnight'
      ? 'bg-[#0d081f]'
      : 'bg-black';

  // 1. Tablet & Telefondan her giriş-çıkışta oturum durumunu doğrula (Kalıcı Giriş):
  // Kullanıcı zaten kayıtlıysa veya misafir modundaysa ASLA bekleme ekranında takılı kalmaz, 0ms anında açılır!
  // A stale localStorage UID is never proof of authentication.
  const isExistingUser = Boolean(currentUser || isGuestMode);

  if (isAndroidNativeAuth && isAuthChecking) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center font-sans">
        <span className="text-sm text-neutral-400 tracking-wide">NevoFocus · Hesap doğrulanıyor…</span>
      </div>
    );
  }

  // 2. YENİ TARAYICIDA / İLK KEZ SİTEYE GİRİLDİĞİNDE:
  // Onboarding ASLA açılmaz; sağ üstte Giriş Yap ve Kaydol butonları olan Tanıtım Sayfası (LandingPage) gösterilir!
  if (!isExistingUser) {
    return (
      <div className="min-h-screen bg-black text-[#f1f5f9] flex flex-col font-sans">
        <LandingPage
          onOpenLogin={() => {
            soundEngine.playClick();
            setAuthInitialMode('login');
            setIsAuthModalOpen(true);
          }}
          onOpenRegister={() => {
            soundEngine.playClick();
            setAuthInitialMode('register');
            setIsAuthModalOpen(true);
          }}
          onContinueAsGuest={() => {
            try {
              localStorage.setItem('fokus_guest_mode', 'true');
            } catch {}
            setIsGuestMode(true);
          }}
        />

        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          currentUser={currentUser}
          initialMode={authInitialMode}
          onRegistrationSuccess={() => {
            const current = getStoredProfile();
            if (!current.hasCompletedOnboarding) {
              setIsOnboardingOpen(true);
            }
          }}
          onProfileUpdate={(p) => setProfile(p)}
          onSyncComplete={() => {
            setSessions(getStoredSessions());
            setTasks(getStoredTasks());
            setProfile(getStoredProfile());
          }}
        />

        {isOnboardingOpen && (
          <OnboardingModal
            isOpen={isOnboardingOpen}
            initialProfile={dynamicProfile}
            userEmail={undefined}
            onComplete={handleCompleteOnboarding}
          />
        )}
      </div>
    );
  }

  return (
    <div className={`min-h-[100dvh] ${themeBackground} text-[#f1f5f9] flex flex-col font-sans selection:bg-[#ff5500]/30 selection:text-white transition-colors duration-300`}>
      {/* Top Header */}
      {!isSessionActive && (
        <Header
          currentTab={currentTab}
          onSelectTab={handleSelectTab}
          profile={dynamicProfile}
          currentUser={currentUser}
          onOpenProfile={() => setIsProfileModalOpen(true)}
          onOpenSettings={() => {
            setSettingsInitialTab('modes');
            setIsSettingsModalOpen(true);
          }}
          onOpenBackup={() => {
            setSettingsInitialTab('backup');
            setIsSettingsModalOpen(true);
          }}
          onOpenMarket={() => setIsMarketModalOpen(true)}
          onOpenAchievements={() => setIsAchievementsModalOpen(true)}
          onOpenAuth={() => setIsAuthModalOpen(true)}
          onSignOut={handleSignOut}
          isAudioPlaying={Boolean(currentAmbientTrack)}
          onToggleAudioModal={() => setIsAudioModalOpen(true)}
          isMobile={isMobile}
          activeDevice={activeDevice}
          isInstallable={isInstallable}
          onInstallPWA={installApp}
        />
      )}

      {/* Automatic Cloud Backup Confirmation Banner */}
      {cloudBackupToast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-[80] animate-in fade-in slide-in-from-top-3 duration-300">
          <div className="px-4 py-2.5 rounded-full bg-neutral-950/95 border border-emerald-500/50 text-emerald-300 text-xs font-bold shadow-2xl shadow-emerald-950/50 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>{cloudBackupToast}</span>
          </div>
        </div>
      )}

      {/* Incoming Alev / Cheer Floating Notification Banner */}
      {incomingCheer && (
        <div className="fixed top-20 right-5 z-[80] animate-in slide-in-from-top-4 duration-300">
          <div className="flex items-center gap-3 p-4 rounded-2xl bg-black/95 border-2 border-[#ff5500] shadow-2xl shadow-[#ff5500]/40 max-w-sm">
            <div className="w-10 h-10 rounded-full bg-[#ff5500]/20 flex items-center justify-center text-[#ff5500] shrink-0 animate-bounce">
              <Flame className="w-6 h-6 fill-current" />
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="text-xs font-black text-white flex items-center gap-1.5">
                <span>Moral Alevi Geldi! 🔥</span>
              </h4>
              <p className="text-[11px] text-neutral-300 truncate mt-0.5">
                <strong className="text-white">{incomingCheer.fromUserName}</strong> sana alev gönderdi!
              </p>
            </div>
            <button
              onClick={() => setIncomingCheer(null)}
              className="p-1 rounded-lg text-neutral-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Viewport Content - Adaptive bottom padding for mobile bottom nav */}
      <main className={`flex-1 flex flex-col ${isMobile && !isSessionActive ? 'pb-24' : ''}`}>
        {isSessionActive && selectedSubject && currentActiveMode ? (
          <ActiveFocusSession
            mode={currentActiveMode}
            subject={selectedSubject}
            plannedMinutes={durationMinutes}
            originAirport={originAirport}
            destAirport={destAirport}
            selectedTaskId={selectedTask?.id}
            selectedTaskTitle={selectedTask?.title}
            timerType={timerType}
            tasksList={tasks}
            onToggleTaskDone={handleToggleTask}
            onSessionComplete={handleSessionComplete}
            onAbandonSession={handleAbandonSession}
            onToggleAudioModal={() => setIsAudioModalOpen(true)}
            isAudioPlaying={Boolean(currentAmbientTrack)}
            onMinimize={() => {
              let elapsed = 0;
              let anchorTs: number | null = Date.now();
              let accFocus = 0;
              let breakAnchorTs: number | null = null;
              let accBreak = 0;
              let isPausedVal = false;
              let isCampVal = false;
              let breakCount = 0;
              let startTs = Date.now();
              try {
                const raw = localStorage.getItem('fokus_active_session_running');
                if (raw) {
                  const parsed = JSON.parse(raw);
                  if (parsed?.elapsedCountUp) elapsed = parsed.elapsedCountUp;
                  else if (parsed?.elapsedSeconds) elapsed = parsed.elapsedSeconds;
                  if (typeof parsed?.accumulatedFocusSeconds === 'number') accFocus = parsed.accumulatedFocusSeconds;
                  else accFocus = elapsed;
                  anchorTs = parsed?.anchorTimestamp !== undefined ? parsed.anchorTimestamp : Date.now();
                  breakAnchorTs = parsed?.breakAnchorTimestamp ?? null;
                  accBreak = parsed?.accumulatedBreakSeconds ?? parsed?.breakSeconds ?? 0;
                  isPausedVal = Boolean(parsed?.isPaused);
                  isCampVal = Boolean(parsed?.isCampActive);
                  breakCount = Number(parsed?.breakCount) || 0;
                  startTs = parsed?.startTime || Date.now() - elapsed * 1000;
                }
              } catch {}

              const data: ActiveFocusData = {
                mode: currentActiveMode,
                subject: selectedTask ? selectedSubject : SERBEST_CALISMA_SUBJECT,
                plannedMinutes: durationMinutes,
                startedAt: startTs,
                elapsedSeconds: elapsed,
                anchorTimestamp: anchorTs,
                accumulatedFocusSeconds: accFocus,
                breakAnchorTimestamp: breakAnchorTs,
                accumulatedBreakSeconds: accBreak,
                isPaused: isPausedVal,
                isCampActive: isCampVal,
                breakCount,
                timerType: timerType,
                selectedTaskId: selectedTask?.id,
                selectedTaskTitle: selectedTask?.title,
                selectedTreeSpecies,
                originAirport,
                destAirport,
                deviceId: getDeviceId(),
                deviceName: getDeviceName(),
                isRemoteDevice: false,
              };

              setLocalMinimizedSession(data);
              setIsSessionActive(false);
            }}
            desktopNotificationsEnabled={Boolean(dynamicProfile.desktopNotifications)}
            liveNotificationsEnabled={Boolean(dynamicProfile.liveNotifications)}
            selectedTreeSpecies={selectedTreeSpecies}
            onOpenSettingsConnections={() => {
              setSettingsInitialTab('connections');
              setIsSettingsModalOpen(true);
            }}
          />
        ) : (
          <>
            {currentTab === 'focus' && (
              <DedicatedModeScreen
                mode={currentActiveMode}
                subjects={subjects}
                selectedSubject={selectedSubject || subjects[0]}
                onSelectSubject={setSelectedSubject}
                durationMinutes={durationMinutes}
                onChangeDuration={setDurationMinutes}
                tasks={tasks}
                selectedTask={selectedTask}
                onSelectTask={setSelectedTask}
                originAirport={originAirport}
                destAirport={destAirport}
                onChangeAirports={(orig, dest) => {
                  setOriginAirport(orig);
                  setDestAirport(dest);
                }}
                profile={dynamicProfile}
                timerType={timerType}
                onChangeTimerType={setTimerType}
                onAddNewTask={handleAddTask}
                onStartActiveSession={handleStartSession}
                selectedTreeSpecies={selectedTreeSpecies}
                onSelectTreeSpecies={setSelectedTreeSpecies}
              />
            )}

            {currentTab === 'tasks' && (
              <TasksView
                tasks={tasks}
                subjects={subjects}
                studentTrack={dynamicProfile.studyTrack || 'Sayısal'}
                sessions={sessions}
                dailyGoalHours={dynamicProfile.dailyGoalHours || 6}
                onAddTask={handleAddTask}
                onToggleTask={handleToggleTask}
                onDeleteTask={handleDeleteTask}
                onStartTaskWithMode={handleStartTaskWithMode}
              />
            )}

            {currentTab === 'stats' && (
              <StatisticsView
                sessions={sessions}
                profile={dynamicProfile}
                tasks={tasks}
                onOpenSettings={() => {
                  setSettingsInitialTab('breaks');
                  setIsSettingsModalOpen(true);
                }}
                onUpdateProfile={handleUpdateProfile}
                onDeleteSession={handleDeleteSession}
              />
            )}

            {(currentTab === 'rooms' || currentTab === 'students') && (
              <StudentsView
                peers={peers}
                profile={dynamicProfile}
                currentUser={currentUser}
                onCheerPeer={handleCheerPeer}
                isCurrentUserStudying={Boolean(isSessionActive || localMinimizedSession || cloudActiveSession)}
                activeViewTab={currentTab === 'rooms' ? 'rooms' : 'students'}
                onSwitchTab={handleSelectTab}
              />
            )}
          </>
        )}
      </main>

      {/* Global Modals */}
      <AudioPlayerModal
        isOpen={isAudioModalOpen}
        examMode={currentActiveMode === 'exam' || localMinimizedSession?.mode === 'exam' || cloudActiveSession?.mode === 'exam'}
        onClose={() => setIsAudioModalOpen(false)}
        currentTrack={currentAmbientTrack}
        onSelectTrack={(track: 'rain' | 'forest' | 'white_noise' | 'airplane' | 'ocean' | 'campfire' | 'off') => {
          setCurrentAmbientTrack(track);
          soundEngine.playAmbient(track);
        }}
        volume={audioVolume}
        onVolumeChange={(vol: number) => {
          setAudioVolume(vol);
          soundEngine.setVolume(vol);
        }}
      />

      <ProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        profile={dynamicProfile}
        currentUser={currentUser}
        onSaveProfile={handleUpdateProfile}
      />

      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        initialTab={settingsInitialTab}
        profile={dynamicProfile}
        currentUser={currentUser}
        sessions={sessions}
        tasks={tasks}
        deviceMode={deviceMode}
        detectedDevice={detectedDevice}
        onSelectDeviceMode={(mode) => {
          setDeviceMode(mode);
          handleUpdateProfile({ deviceModePreference: mode });
        }}
        onUpdateProfile={handleUpdateProfile}
        selectedFocusMode={dynamicProfile.preferredFocusMode || 'clock'}
        focusModeChangeDisabled={Boolean(isSessionActive || localMinimizedSession || cloudActiveSession)}
        onSelectFocusMode={(mode) => {
          if (isSessionActive || localMinimizedSession || cloudActiveSession) return;
          setCurrentActiveMode(mode);
          if (mode === 'exam') {
            // Do not mix the old Zen ambience into a realistic exam environment.
            soundEngine.stopAmbient();
            setCurrentAmbientTrack(null);
          }
          if (mode === 'clock' || mode === 'exam') setTimerType('stopwatch');
          void handleUpdateProfile({ preferredFocusMode: mode });
          // Keep ÖSYM settings open so the student can import personal photo
          // and 165-minute recording immediately after selecting this mode.
          if (mode !== 'exam') {
            setIsSettingsModalOpen(false);
            setCurrentTab('focus');
          }
        }}
        onAccountDeleted={handleAccountDeleted}
        onSyncComplete={(newSessions, newTasks, newProfile) => {
          setSessions(newSessions);
          setTasks(newTasks);
          if (newProfile) setProfile(newProfile);
        }}
        onOpenAuth={() => {
          setAuthInitialMode('login');
          setIsAuthModalOpen(true);
        }}
      />

      <MarketModal
        isOpen={isMarketModalOpen}
        onClose={() => setIsMarketModalOpen(false)}
      />

      <AchievementsModal
        isOpen={isAchievementsModalOpen}
        onClose={() => setIsAchievementsModalOpen(false)}
        profile={dynamicProfile}
        sessions={sessions}
      />

      <OnboardingModal
        isOpen={isOnboardingOpen}
        initialProfile={dynamicProfile}
        userEmail={currentUser?.email || undefined}
        onComplete={handleCompleteOnboarding}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        currentUser={currentUser}
        initialMode={authInitialMode}
        onRegistrationSuccess={() => {
          const current = getStoredProfile();
          if (!current.hasCompletedOnboarding) {
            setIsOnboardingOpen(true);
          }
        }}
        onProfileUpdate={(p) => setProfile(p)}
        onSyncComplete={() => {
          setSessions(getStoredSessions());
          setTasks(getStoredTasks());
          setProfile(getStoredProfile());
        }}
      />

      {/* PWA Hoş Geldin & Uygulama Yükleme Bildirim Çubuğu */}
      {showWelcomeBanner && !isSessionActive && (
        <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 max-w-md w-[calc(100%-2rem)] p-3 sm:p-3.5 rounded-2xl bg-neutral-900/95 border border-[#ff5500]/40 backdrop-blur-xl shadow-2xl shadow-black/80 flex items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#ff5500] to-amber-500 flex items-center justify-center text-white shrink-0 shadow-md shadow-[#ff5500]/25">
              <Download className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-bold text-white tracking-tight">Fokus'u Masaüstü/Mobil Uygulama Olarak Yükle</h4>
              <p className="text-[11px] text-neutral-400 truncate">Hızlı açılış, tam ekran deneyimi ve kalıcı oturum</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={installApp}
              className="px-3 py-1.5 rounded-xl bg-[#ff5500] hover:bg-[#ff6600] text-white text-xs font-bold shadow-md shadow-[#ff5500]/20 transition-all cursor-pointer"
            >
              Yükle
            </button>
            <button
              onClick={dismissBanner}
              className="p-1.5 rounded-lg text-neutral-400 hover:text-white cursor-pointer"
              aria-label="Kapat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Multi-Device & Minimized Floating Mini Focus Pill (Matches User Photo) */}
      {(localMinimizedSession || cloudActiveSession) && !isSessionActive && (
        <FloatingMiniFocusPill
          session={(localMinimizedSession || cloudActiveSession)!}
          isMobile={isMobile}
          isAudioPlaying={Boolean(currentAmbientTrack)}
          onToggleAudio={() => {
            if (currentAmbientTrack) {
              soundEngine.stopAmbient();
              setCurrentAmbientTrack(null);
            } else {
              soundEngine.playAmbient('forest');
              setCurrentAmbientTrack('forest');
            }
          }}
          onToggleBreak={async () => {
            const target = localMinimizedSession || cloudActiveSession;
            if (!target) return;
            const now = Date.now();
            const state: FocusClockState = {
              focusSeconds: target.accumulatedFocusSeconds ?? target.elapsedSeconds ?? 0,
              breakSeconds: target.accumulatedBreakSeconds ?? target.breakSeconds ?? 0,
              focusAnchorMs: target.anchorTimestamp ?? now,
              breakAnchorMs: target.breakAnchorTimestamp ?? now,
              paused: target.isPaused,
              onBreak: Boolean(target.isCampActive),
              breakCount: target.breakCount ?? 0,
            };
            const next = transitionFocusClock(state, 'toggleBreak', now);
            const patch = {
              isPaused: next.paused,
              isCampActive: next.onBreak,
              accumulatedFocusSeconds: next.focusSeconds,
              accumulatedBreakSeconds: next.breakSeconds,
              anchorTimestamp: next.focusAnchorMs,
              breakAnchorTimestamp: next.breakAnchorMs,
              elapsedSeconds: next.focusSeconds,
              breakSeconds: next.breakSeconds,
              breakCount: next.breakCount,
            };
            if (localMinimizedSession) {
              setLocalMinimizedSession(prev => prev ? {...prev,...patch} : null);
            }
            if (cloudActiveSession) {
              setCloudActiveSession(prev => prev ? {...prev,...patch} : null);
            }
            try {
              const raw = localStorage.getItem('fokus_active_session_running');
              if (raw) {
                const current = JSON.parse(raw);
                localStorage.setItem('fokus_active_session_running', JSON.stringify({
                  ...current, ...patch, elapsedCountUp: next.focusSeconds, updatedAt: now,
                }));
              }
            } catch (err) { console.warn('Mini break cache unavailable:',err); }
            if (isNativeFocusAvailable) {
              try { await nativeFocus.sync({
                sessionKey:String(target.startedAt),isPaused:next.paused,
                isBreakActive:next.onBreak,elapsedFocusSeconds:next.focusSeconds,
                elapsedBreakSeconds:next.breakSeconds,timerType:target.timerType,
                plannedMinutes:target.plannedMinutes,
              }); } catch (err) {console.warn('Mini native break sync unavailable:',err);}
            }
            const uid = resolveSyncIdentity(currentUser || auth.currentUser, profile).uid;
            if (uid) {
              try {
                await safeSetDoc(doc(db,'users',uid,'active_focus','current'),{
                  ...patch,startedAt:target.startedAt,
                  lastUpdatedByDeviceId:getDeviceId(),updatedAt:now,
                },{merge:true});
              } catch (err) {console.warn('Mini break cloud retry later:',err);}
            }
          }}
          onTogglePause={async () => {
            const target = localMinimizedSession || cloudActiveSession;
            if (!target) return;
            const now = Date.now();
            const state: FocusClockState = {
              focusSeconds: target.accumulatedFocusSeconds ?? target.elapsedSeconds ?? 0,
              breakSeconds: target.accumulatedBreakSeconds ?? target.breakSeconds ?? 0,
              focusAnchorMs: target.anchorTimestamp ?? now,
              breakAnchorMs: target.breakAnchorTimestamp ?? now,
              paused: target.isPaused,
              onBreak: Boolean(target.isCampActive),
              breakCount: target.breakCount ?? 0,
            };
            const next = transitionFocusClock(state, 'togglePause', now);
            const patch = {
              isPaused:next.paused,
              accumulatedFocusSeconds:next.focusSeconds,
              accumulatedBreakSeconds:next.breakSeconds,
              anchorTimestamp:next.focusAnchorMs,
              breakAnchorTimestamp:next.breakAnchorMs,
              elapsedSeconds:next.focusSeconds,
              breakSeconds:next.breakSeconds,
              breakCount:next.breakCount,
            };
            if (localMinimizedSession) setLocalMinimizedSession(prev=>prev?{...prev,...patch}:null);
            if (cloudActiveSession) setCloudActiveSession(prev=>prev?{...prev,...patch}:null);
            try {
              const raw=localStorage.getItem('fokus_active_session_running');
              if(raw){
                const current=JSON.parse(raw);
                localStorage.setItem('fokus_active_session_running',JSON.stringify({
                  ...current,...patch,elapsedCountUp:next.focusSeconds,updatedAt:now,
                }));
              }
            } catch (err) {console.warn('Mini pause cache unavailable:',err);}
            if (isNativeFocusAvailable) {
              try {await nativeFocus.sync({
                sessionKey:String(target.startedAt),isPaused:next.paused,
                isBreakActive:next.onBreak,elapsedFocusSeconds:next.focusSeconds,
                elapsedBreakSeconds:next.breakSeconds,timerType:target.timerType,
                plannedMinutes:target.plannedMinutes,
              });}catch(err){console.warn('Mini native pause sync unavailable:',err);}
            }
            const uid=resolveSyncIdentity(currentUser || auth.currentUser,profile).uid;
            if(uid){
              try {
                await safeSetDoc(doc(db,'users',uid,'active_focus','current'),{
                  ...patch,startedAt:target.startedAt,lastUpdatedByDeviceId:getDeviceId(),
                  updatedAt:now,
                },{merge:true});
              } catch(err) {console.warn('Mini pause cloud retry later:',err);}
            }
          }}
          onComplete={async () => {
            const activeSession = localMinimizedSession || cloudActiveSession;
            if (!activeSession) return;
            const sessionKey=String(activeSession.startedAt);
            if (finishingMiniSessionRef.current === sessionKey) return;
            finishingMiniSessionRef.current=sessionKey;
            const nowMs = Date.now();
            const clock: FocusClockState = {
              focusSeconds:activeSession.accumulatedFocusSeconds ?? activeSession.elapsedSeconds ?? 0,
              breakSeconds:activeSession.accumulatedBreakSeconds ?? activeSession.breakSeconds ?? 0,
              focusAnchorMs:activeSession.anchorTimestamp ?? nowMs,
              breakAnchorMs:activeSession.breakAnchorTimestamp ?? nowMs,
              paused:activeSession.isPaused,
              onBreak:Boolean(activeSession.isCampActive),
              breakCount:activeSession.breakCount ?? 0,
            };
            let measured=readFocusClock(clock,nowMs);
            // Android notification controls can change even while the page
            // is suspended. Read native owner state BEFORE stopping service.
            if(isNativeFocusAvailable){
              try {
                const state=await nativeFocus.getState();
                if(state.active && state.sessionKey===sessionKey){
                  measured={
                    focusSeconds:Math.max(0,state.elapsedFocusSeconds),
                    breakSeconds:Math.max(0,state.elapsedBreakSeconds),
                  };
                }
              } catch(err) {console.warn('Mini final native read unavailable:',err);}
            }
            const focusSeconds=Math.max(0,Math.floor(
              activeSession.timerType==='countdown'
                ? Math.min(activeSession.plannedMinutes*60,measured.focusSeconds)
                : measured.focusSeconds
            ));
            const breakSeconds=Math.max(0,Math.floor(measured.breakSeconds));
            const now=new Date();
            const started=new Date(activeSession.startedAt);
            const pad=(n:number)=>String(n).padStart(2,'0');
            const finalSubjectName=activeSession.selectedTaskId
              ? activeSession.subject?.name || 'Serbest Çalışma'
              : 'Serbest Çalışma';
            const newSession:FocusSession={
              id:`sess-${Date.now()}-${Math.random().toString(36).slice(2,11)}`,
              userId:currentUser?.uid,
              mode:activeSession.mode,
              subjectId:activeSession.selectedTaskId
                ? activeSession.subject?.id || 'sub-serbest-calisma'
                : 'sub-serbest-calisma',
              subjectName:finalSubjectName,
              subjectColor:activeSession.selectedTaskId
                ? activeSession.subject?.color || '#6366f1' : '#6366f1',
              plannedMinutes:activeSession.plannedMinutes || 45,
              completedSeconds:focusSeconds,
              breakSeconds,
              breakCount:activeSession.breakCount ?? 0,
              updatedAt:Date.now(),
              completed:true,
              dateString:getLocalDateString(started),
              startTimeString:`${pad(started.getHours())}:${pad(started.getMinutes())}`,
              endTimeString:`${pad(now.getHours())}:${pad(now.getMinutes())}`,
              timestamp:Date.now(),
              note:activeSession.selectedTaskTitle || `${finalSubjectName} seansı`,
              taskId:activeSession.selectedTaskId,
              taskTitle:activeSession.selectedTaskTitle,
            };
            // Never lose the completed record while an awaited network
            // operation is pending. Save first, then end the live service.
            const updated=saveSession(newSession);
            setSessions(updated);
            markSessionTerminated(activeSession.startedAt);
            soundEngine.playCompletionBell();
            backgroundFocus.stopAll();
            if(isNativeFocusAvailable) void nativeFocus.stop();
            const uid=resolveSyncIdentity(currentUser || auth.currentUser,profile).uid;
            if(uid){
              try{
                const activeRef=doc(db,'users',uid,'active_focus','current');
                void safeSetDoc(activeRef,{
                  isFinished:true,isActive:false,startedAt:activeSession.startedAt,
                  updatedAt:Date.now(),
                },{merge:true}).catch(()=>{});
                void syncAllToFirestore(
                  auth.currentUser,updated,getStoredTasks(),getStoredProfile()
                ).then(result => {
                  if(!result.success)console.warn('Mini focus Firebase save queued for retry:',result.message);
                }).catch(error => console.warn('Mini focus Firebase retry pending:',error));
              }catch(err){console.warn('Mini focus Firebase sync pending:',err);}
            }
            try{localStorage.removeItem('fokus_active_session_running');}catch{}
            setLocalMinimizedSession(null);
            setCloudActiveSession(null);
          }}
          onMaximize={() => {
            const sess = localMinimizedSession || cloudActiveSession;
            if (!sess) return;
            // Write exact wall-clock anchor state to localStorage BEFORE mounting ActiveFocusSession
            // so cross-device "Göster" or local maximize opens at the exact same second!
            try {
              localStorage.setItem(
                'fokus_active_session_running',
                JSON.stringify({
                  startTime: sess.startedAt,
                  anchorTimestamp: sess.anchorTimestamp,
                  accumulatedFocusSeconds: sess.accumulatedFocusSeconds ?? sess.elapsedSeconds ?? 0,
                  breakAnchorTimestamp: sess.breakAnchorTimestamp ?? null,
                  accumulatedBreakSeconds: sess.accumulatedBreakSeconds ?? sess.breakSeconds ?? 0,
                  mode: sess.mode,
                  subject: sess.subject || SERBEST_CALISMA_SUBJECT,
                  plannedMinutes: sess.plannedMinutes,
                  timerType: sess.timerType,
                  elapsedSeconds: sess.elapsedSeconds,
                  elapsedCountUp: sess.elapsedSeconds,
                  breakSeconds: sess.breakSeconds || 0,
                  isPaused: sess.isPaused,
                  isCampActive: Boolean(sess.isCampActive),
                  selectedTaskId: sess.selectedTaskId,
                  selectedTaskTitle: sess.selectedTaskTitle,
                  selectedTreeSpecies: sess.selectedTreeSpecies,
                  originAirport: sess.originAirport,
                  destAirport: sess.destAirport,
                  deviceId: sess.deviceId || getDeviceId(),
                  deviceName: sess.deviceName || getDeviceName(),
                  updatedAt: Date.now(),
                })
              );
            } catch {}

            setCurrentActiveMode(sess.mode);
            setSelectedSubject(sess.subject || SERBEST_CALISMA_SUBJECT);
            setDurationMinutes(sess.plannedMinutes);
            setTimerType(sess.timerType);
            if (sess.selectedTaskId) {
              setSelectedTask(tasks.find((t) => t.id === sess.selectedTaskId) || null);
            }
            if (sess.originAirport) setOriginAirport(sess.originAirport);
            if (sess.destAirport) setDestAirport(sess.destAirport);
            if (sess.selectedTreeSpecies) setSelectedTreeSpecies(sess.selectedTreeSpecies);
            setLocalMinimizedSession(null);
            setIsSessionActive(true);
          }}
          onDismiss={async () => {
            const target = localMinimizedSession || cloudActiveSession;
            markSessionTerminated(target?.startedAt);
            backgroundFocus.stopAll();
    if (isNativeFocusAvailable) void nativeFocus.stop();
            setLocalMinimizedSession(null);
            setCloudActiveSession(null);
            try {
              localStorage.removeItem('fokus_active_session_running');
            } catch {}
            const effectiveUid = resolveSyncIdentity(currentUser || auth.currentUser, profile).uid;
            if (effectiveUid) {
              try {
                const activeRef = doc(db, 'users', effectiveUid, 'active_focus', 'current');
                safeSetDoc(activeRef, { isFinished: true, isActive: false, updatedAt: Date.now() }, { merge: true }).catch(() => {});
                await deleteDoc(activeRef).catch(() => {});
              } catch {}
            }
          }}
        />
      )}

      {/* Modern Mobile Bottom Navigation Bar */}
      {isMobile && !isSessionActive && (
        <BottomNav
          currentTab={currentTab}
          onSelectTab={handleSelectTab}
          onOpenSettings={() => {
            setSettingsInitialTab('modes');
            setIsSettingsModalOpen(true);
          }}
          onOpenProfile={() => setIsProfileModalOpen(true)}
          activeModeTitle="Odaklan"
        />
      )}
    </div>
  );
}
