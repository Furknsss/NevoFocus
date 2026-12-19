import { SERBEST_CALISMA_SUBJECT, type FocusSession } from '../types';
import { getCurrentWeekKey, getLocalDateString } from './stats';

export function summarizeFocusWeek(sessions: FocusSession[], now = new Date()) {
  const monday = getCurrentWeekKey(now);
  const today = getLocalDateString(now);
  const subjects = new Map<string, number>();
  const seen = new Set<string>();
  let seconds = 0;
  for (const s of sessions) {
    if (!s?.id || seen.has(s.id) || s.completed === false) continue;
    const duration = Number(s.completedSeconds);
    if (!Number.isFinite(duration) || duration < 1) continue;
    const day = s.dateString || (Number.isFinite(s.timestamp) ? getLocalDateString(s.timestamp) : '');
    if (day < monday || day > today) continue;
    seen.add(s.id);
    seconds += Math.floor(duration);
    if (s.subjectId && s.subjectId !== SERBEST_CALISMA_SUBJECT.id &&
        s.subjectName?.trim() && s.subjectName.trim() !== 'Serbest Çalışma') {
      const key = s.subjectName.trim();
      subjects.set(key, (subjects.get(key) || 0) + duration);
    }
  }
  const favorite = [...subjects].sort(([a, t], [b, u]) => u - t || a.localeCompare(b, 'tr'))[0]?.[0];
  return { seconds, count: seen.size, favorite, monday };
}

export function formatFocusWeek(seconds: number): string {
  if (seconds < 60) return `${seconds} sn`;
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return [hours ? `${hours} sa` : '', minutes % 60 ? `${minutes % 60} dk` : ''].filter(Boolean).join(' ');
}
