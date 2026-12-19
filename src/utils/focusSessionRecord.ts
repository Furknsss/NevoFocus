import { SERBEST_CALISMA_SUBJECT, type FocusModeType, type FocusSession, type SubjectItem } from '../types';
import { getLocalDateString } from './stats';

export type AuxiliaryKind = 'partner' | 'random-flight' | 'bus';

export function focusRecordId(mode: FocusModeType, startedAt: number) {
  return `focus-${mode}-${startedAt}`;
}

export function focusClockTime(timestamp: number) {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function focusRecordFields(input: {
  id?: string; mode: FocusModeType; startedAt: number; endedAt: number;
  plannedMinutes: number; elapsedSeconds: number; breakSeconds?: number;
  timerType: 'countdown' | 'stopwatch'; subject?: SubjectItem; taskId?: string; taskTitle?: string;
}): FocusSession {
  const subject = input.taskId && input.subject ? input.subject : SERBEST_CALISMA_SUBJECT;
  const cap = input.timerType === 'countdown' ? input.plannedMinutes * 60 : Infinity;
  const elapsed = Math.max(0, Math.min(cap, Math.floor(input.elapsedSeconds)));
  return {
    id: input.id ?? focusRecordId(input.mode, input.startedAt),
    mode: input.mode, subjectId: subject.id, subjectName: subject.name, subjectColor: subject.color,
    plannedMinutes: input.plannedMinutes, completedSeconds: elapsed,
    breakSeconds: Math.max(0, Math.floor(input.breakSeconds ?? 0)), completed: true,
    timestamp: input.endedAt, dateString: getLocalDateString(input.startedAt),
    startTimeString: focusClockTime(input.startedAt), endTimeString: focusClockTime(input.endedAt),
    note: input.taskTitle || `${subject.name} seansı`, taskId: input.taskId, taskTitle: input.taskTitle,
  };
}

export function minimizedFocusRecord(input: {
  mode: FocusModeType; startedAt: number; anchorTimestamp?: number | null; breakAnchorTimestamp?: number | null;
  elapsedSeconds?: number; accumulatedFocusSeconds?: number; breakSeconds?: number; accumulatedBreakSeconds?: number;
  isPaused?: boolean; isCampActive?: boolean; timerType?: 'countdown' | 'stopwatch';
  plannedMinutes?: number; subject?: SubjectItem; selectedTaskId?: string; selectedTaskTitle?: string;
}, now: number) {
  const liveFocus = !input.isPaused && !input.isCampActive && input.anchorTimestamp != null;
  const liveBreak = !input.isPaused && input.isCampActive && input.breakAnchorTimestamp != null;
  const plannedMinutes = input.plannedMinutes ?? 45;
  const timerType = input.timerType ?? 'countdown';
  const accumulated = input.accumulatedFocusSeconds ?? input.elapsedSeconds ?? 0;
  const deadline = liveFocus && timerType === 'countdown'
    ? input.anchorTimestamp! + Math.max(0, plannedMinutes * 60 - accumulated) * 1000 : now;
  return focusRecordFields({
    mode: input.mode, startedAt: input.startedAt, endedAt: Math.min(deadline, now), plannedMinutes,
    timerType, subject: input.subject,
    taskId: input.selectedTaskId, taskTitle: input.selectedTaskTitle,
    elapsedSeconds: accumulated +
      (liveFocus ? Math.max(0, Math.floor((now - input.anchorTimestamp!) / 1000)) : 0),
    breakSeconds: (input.accumulatedBreakSeconds ?? input.breakSeconds ?? 0) +
      (liveBreak ? Math.max(0, Math.floor((now - input.breakAnchorTimestamp!) / 1000)) : 0),
  });
}
