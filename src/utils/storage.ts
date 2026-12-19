import { FocusModeConfig, FocusSession, FocusTask, StudentPeer, StudyRoom, SubjectItem, UserProfile } from '../types';

export const FOCUS_MODES: FocusModeConfig[] = [
  {
    id: 'forest',
    title: 'Orman',
    subtitle: 'Ağacını büyüt',
    accentColor: '#10b981',
    glowColor: 'rgba(16, 185, 129, 0.4)',
    description: 'Bonsai ve mistik orman ağacını odaklandıkça filizlendir, yapraklarını açtır.',
    iconName: 'Trees',
  },
  {
    id: 'climb',
    title: 'Tırmanış',
    subtitle: 'Zirveye ulaş',
    accentColor: '#f97316',
    glowColor: 'rgba(249, 115, 22, 0.4)',
    description: 'Karlı dağ zirvelerine tırman, kamp kur ve rakım rekorlarını kır.',
    iconName: 'Mountain',
  },
  {
    id: 'flight',
    title: 'Uçuş',
    subtitle: 'Destinasyona var',
    accentColor: '#38bdf8',
    glowColor: 'rgba(56, 189, 248, 0.4)',
    description: 'Dünya haritasında şehirler arası kesintili rota çizgisi, telemetri ve iniş simülasyonu.',
    iconName: 'Plane',
  },
  {
    id: 'dive',
    title: 'Dalış',
    subtitle: 'Derine in',
    accentColor: '#2dd4bf',
    glowColor: 'rgba(45, 212, 191, 0.4)',
    description: 'Balıkçı teknesinden kaçan balıkla derin denizdeki Balık Şehri\'ne dal.',
    iconName: 'Waves',
  },
  {
    id: 'clock',
    title: 'Dijital Saat',
    subtitle: 'Kronometre & Flip Clock',
    accentColor: '#ffffff',
    glowColor: 'rgba(255, 255, 255, 0.4)',
    description: 'Sade siyah arka planda kronometre ve flip clock ile sıfır dikkat dağınıklığı.',
    iconName: 'Clock',
  },
];

export const DEFAULT_SUBJECTS: SubjectItem[] = [
  { id: 'sub-tyt-mat', name: 'TYT Matematik', color: '#10b981' },
  { id: 'sub-tyt-geo', name: 'TYT Geometri', color: '#059669' },
  { id: 'sub-tyt-turk', name: 'TYT Türkçe', color: '#f59e0b' },
  { id: 'sub-tyt-sos', name: 'TYT Sosyal', color: '#8b5cf6' },
  { id: 'sub-tyt-fen', name: 'TYT Fen Bilimleri', color: '#06b6d4' },
  { id: 'sub-tyt-fiz', name: 'TYT Fizik', color: '#3b82f6' },
  { id: 'sub-tyt-kim', name: 'TYT Kimya', color: '#ec4899' },
  { id: 'sub-tyt-biyo', name: 'TYT Biyoloji', color: '#84cc16' },
  { id: 'sub-ayt-mat', name: 'AYT Matematik', color: '#0d9488' },
  { id: 'sub-ayt-geo', name: 'AYT Geometri', color: '#14b8a6' },
  { id: 'sub-ayt-fen', name: 'AYT Fen Bilimleri', color: '#0284c7' },
  { id: 'sub-ayt-fiz', name: 'AYT Fizik', color: '#2563eb' },
  { id: 'sub-ayt-kim', name: 'AYT Kimya', color: '#db2777' },
  { id: 'sub-ayt-biyo', name: 'AYT Biyoloji', color: '#65a30d' },
];

export const DEFAULT_ROOMS: StudyRoom[] = [];

const STORAGE_KEYS = {
  SESSIONS: 'fokus_sessions_v4',
  SUBJECTS: 'fokus_subjects_v4',
  PROFILE: 'fokus_profile_v4',
  TASKS: 'fokus_tasks_v4',
  ROOMS: 'fokus_rooms_v4',
  PEERS: 'fokus_peers_v4',
};

type HistoryKey = 'SESSIONS' | 'TASKS';
type HistoryRecord = FocusSession | FocusTask;
let historyOwner: string | null = null;
export const getHistoryOwner = () => historyOwner;

export function historyStorageKey(base: string, owner = historyOwner): string {
  return `${base}:${owner ? `account:${encodeURIComponent(owner)}` : 'guest'}`;
}

function readRows(key: string): HistoryRecord[] {
  try {
    const rows = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(rows) ? rows.filter(row => row && typeof row.id === 'string') : [];
  } catch { return []; }
}

/** Migrate the old shared device cache without assigning history to the next login. */
export function setHistoryOwner(owner: string | null) {
  historyOwner = owner;
  try {
    const legacyUid = localStorage.getItem('fokus_user_uid') ||
      JSON.parse(localStorage.getItem(STORAGE_KEYS.PROFILE) || '{}')?.userId || null;
    for (const kind of ['SESSIONS', 'TASKS'] as const satisfies readonly HistoryKey[]) {
      const legacyKey = STORAGE_KEYS[kind];
      if (localStorage.getItem(legacyKey) === null) continue;
      const groups = new Map<string, HistoryRecord[]>();
      for (const row of readRows(legacyKey)) {
        const uid = row.userId === 'guest' ? null : row.userId || legacyUid;
        const key = historyStorageKey(legacyKey, uid);
        const saved = groups.get(key) || [];
        saved.push(row);
        groups.set(key, saved);
      }
      for (const [key, rows] of groups) {
        const merged = new Map([...rows, ...readRows(key)].map(row => [row.id, row]));
        localStorage.setItem(key, JSON.stringify([...merged.values()]));
      }
      localStorage.removeItem(legacyKey);
    }
    for (const base of ['fokus_deleted_session_ids_v4', 'fokus_deleted_task_ids_v4']) {
      const raw = localStorage.getItem(base);
      if (raw === null) continue;
      const key = historyStorageKey(base, legacyUid);
      const oldIds = JSON.parse(raw);
      const newIds = JSON.parse(localStorage.getItem(key) || '[]');
      const ids = [...(Array.isArray(oldIds) ? oldIds : []), ...(Array.isArray(newIds) ? newIds : [])];
      localStorage.setItem(key, JSON.stringify([...new Set(ids.filter(id => typeof id === 'string'))]));
      localStorage.removeItem(base);
    }
  } catch {
    // Leave any uncommitted legacy cache intact if storage is full or unavailable.
  }
}

// Purged: No fake seed sessions exist! Clean production state.
export function getStoredSessions(): FocusSession[] {
  return readRows(historyStorageKey(STORAGE_KEYS.SESSIONS)) as FocusSession[];
}

export function saveSession(session: FocusSession): FocusSession[] {
  const current = getStoredSessions();
  const updated = [session, ...current.filter((s) => s.id !== session.id)];
  try {
    localStorage.setItem(historyStorageKey(STORAGE_KEYS.SESSIONS), JSON.stringify(updated));
  } catch (err) {
    console.error('Failed to save session to storage', err);
  }
  return updated;
}

export function setAllStoredSessions(sessions: FocusSession[]): void {
  try {
    localStorage.setItem(historyStorageKey(STORAGE_KEYS.SESSIONS), JSON.stringify(sessions));
  } catch (err) {
    console.error('Failed to save all sessions', err);
  }
}

// Purged: Clean default tasks (empty)
export function getStoredTasks(): FocusTask[] {
  return readRows(historyStorageKey(STORAGE_KEYS.TASKS)) as FocusTask[];
}

export function saveTask(task: FocusTask): FocusTask[] {
  const current = getStoredTasks();
  const updated = [task, ...current];
  try {
    localStorage.setItem(historyStorageKey(STORAGE_KEYS.TASKS), JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

export function setAllStoredTasks(tasks: FocusTask[]): void {
  try {
    localStorage.setItem(historyStorageKey(STORAGE_KEYS.TASKS), JSON.stringify(tasks));
  } catch {
    // ignore
  }
}

export function toggleTaskDone(taskId: string): FocusTask[] {
  const current = getStoredTasks();
  const updated = current.map((t) => (t.id === taskId ? { ...t, isCompleted: !t.isCompleted } : t));
  try {
    localStorage.setItem(historyStorageKey(STORAGE_KEYS.TASKS), JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

export function deleteTask(taskId: string): FocusTask[] {
  const current = getStoredTasks();
  const updated = current.filter((t) => t.id !== taskId);
  try {
    localStorage.setItem(historyStorageKey(STORAGE_KEYS.TASKS), JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

export function getStoredSubjects(): SubjectItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SUBJECTS);
    if (!raw) {
      localStorage.setItem(STORAGE_KEYS.SUBJECTS, JSON.stringify(DEFAULT_SUBJECTS));
      return DEFAULT_SUBJECTS;
    }
    const parsed: SubjectItem[] = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_SUBJECTS;
    const existingNames = new Set(parsed.map((s) => s.name));
    const missingDefaults = DEFAULT_SUBJECTS.filter((d) => !existingNames.has(d.name));
    if (missingDefaults.length > 0) {
      const merged = [...parsed, ...missingDefaults];
      localStorage.setItem(STORAGE_KEYS.SUBJECTS, JSON.stringify(merged));
      return merged;
    }
    return parsed;
  } catch {
    return DEFAULT_SUBJECTS;
  }
}

export function addStoredSubject(subject: SubjectItem): SubjectItem[] {
  const current = getStoredSubjects();
  const updated = [...current, subject];
  try {
    localStorage.setItem(STORAGE_KEYS.SUBJECTS, JSON.stringify(updated));
  } catch (err) {
    console.error('Failed to save subject', err);
  }
  return updated;
}

function safeNum(val: any, fallback = 0): number {
  if (typeof val === 'number' && !isNaN(val)) return val;
  if (typeof val === 'string') {
    const n = Number(val);
    if (!isNaN(n)) return n;
  }
  if (val && typeof val === 'object') {
    if (typeof val.Vi === 'number' && !isNaN(val.Vi)) return val.Vi;
    if (typeof val.value === 'number' && !isNaN(val.value)) return val.value;
  }
  return fallback;
}

export function getStoredProfile(): UserProfile {
  const defaultProfile: UserProfile = {
    userId: typeof window !== 'undefined' ? localStorage.getItem('fokus_user_uid') || '' : '',
    email: typeof window !== 'undefined' ? localStorage.getItem('fokus_user_email') || '' : '',
    name: 'Öğrenci',
    initials: 'Ö',
    avatarColor: '#ff5500',
    avatarUrl: '',
    targetUniversity: '',
    targetDepartment: '',
    targetExam: 'YKS 2026 Sayısal',
    studyTrack: 'Sayısal',
    dailyGoalHours: 6,
    currentStreakDays: 0,
    totalFocusHours: 0,
    hasCompletedOnboarding: false,
    soundNotifications: true,
    breakReminders: true,
    desktopNotifications: false,
    liveNotifications: false,
    theme: 'dark',
    preferredFocusMode: 'clock',
    restDaySelectionMode: 'dates',
    weeklyRestDays: [], // Default: Mola günü seçilmedikçe takvimde mola günü gösterilmez
    customRestDates: [],
    excludedRestDates: [],
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PROFILE);
    if (!raw) {
      localStorage.setItem(STORAGE_KEYS.PROFILE, JSON.stringify(defaultProfile));
      return defaultProfile;
    }
    const parsed = JSON.parse(raw);
    const resolvedUserId = (typeof parsed.userId === 'string' && parsed.userId) 
      ? parsed.userId 
      : (typeof window !== 'undefined' ? localStorage.getItem('fokus_user_uid') || '' : '');
    const resolvedEmail = (typeof parsed.email === 'string' && parsed.email) 
      ? parsed.email 
      : (typeof window !== 'undefined' ? localStorage.getItem('fokus_user_email') || '' : '');

    const merged: UserProfile = {
      ...defaultProfile,
      ...parsed,
      userId: resolvedUserId,
      email: resolvedEmail,
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name : defaultProfile.name,
      targetExam: typeof parsed.targetExam === 'string' ? parsed.targetExam : defaultProfile.targetExam,
      studyTrack: typeof parsed.studyTrack === 'string' ? parsed.studyTrack : defaultProfile.studyTrack,
      dailyGoalHours: safeNum(parsed.dailyGoalHours, 6),
      currentStreakDays: safeNum(parsed.currentStreakDays, 0),
      totalFocusHours: safeNum(parsed.totalFocusHours, 0),
      cheersReceived: safeNum(parsed.cheersReceived, 0),
      preferredFocusMode: FOCUS_MODES.some((mode) => mode.id === parsed.preferredFocusMode) ? parsed.preferredFocusMode : 'clock',
      restDaySelectionMode: parsed.restDaySelectionMode === 'weekly' ? 'weekly' : 'dates',
      weeklyRestDays: Array.isArray(parsed.weeklyRestDays) ? parsed.weeklyRestDays : [],
      customRestDates: Array.isArray(parsed.customRestDates) ? parsed.customRestDates : [],
      excludedRestDates: Array.isArray(parsed.excludedRestDates) ? parsed.excludedRestDates : [],
    };
    return merged;
  } catch {
    return defaultProfile;
  }
}

export function updateStoredProfile(profile: Partial<UserProfile>): UserProfile {
  const current = getStoredProfile();
  const sanitizedProfile: Partial<UserProfile> = { ...profile };
  if ('dailyGoalHours' in sanitizedProfile) {
    sanitizedProfile.dailyGoalHours = safeNum(sanitizedProfile.dailyGoalHours, 6);
  }
  if ('currentStreakDays' in sanitizedProfile) {
    sanitizedProfile.currentStreakDays = safeNum(sanitizedProfile.currentStreakDays, 0);
  }
  if ('totalFocusHours' in sanitizedProfile) {
    sanitizedProfile.totalFocusHours = safeNum(sanitizedProfile.totalFocusHours, 0);
  }
  if ('cheersReceived' in sanitizedProfile) {
    sanitizedProfile.cheersReceived = safeNum(sanitizedProfile.cheersReceived, 0);
  }
  const updated = { ...current, ...sanitizedProfile };
  try {
    localStorage.setItem(STORAGE_KEYS.PROFILE, JSON.stringify(updated));
  } catch (err) {
    console.error('Failed to update profile', err);
  }
  return updated;
}
