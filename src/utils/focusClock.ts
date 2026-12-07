/**
 * Single source of truth for study/pause/break transitions.
 *
 * Durations are accumulated with millisecond precision and rounded only when
 * displaying/saving. Paused intervals must contribute to neither counter.
 * This pure module can be tested without React or Android.
 */
export interface FocusClockState {
  focusSeconds: number;
  breakSeconds: number;
  focusAnchorMs: number;
  breakAnchorMs: number;
  paused: boolean;
  onBreak: boolean;
  breakCount: number;
}

export type FocusClockAction = 'togglePause' | 'toggleBreak';

const nonnegative = (value: number): number =>
  Number.isFinite(value) ? Math.max(0, value) : 0;

const deltaSeconds = (anchor: number, now: number): number => (
  Number.isFinite(anchor) && Number.isFinite(now) && now >= anchor
    ? (now - anchor) / 1000
    : 0
);

export function readFocusClock(state: FocusClockState, nowMs: number): {
  focusSeconds: number;
  breakSeconds: number;
} {
  const running = !state.paused;
  return {
    focusSeconds: nonnegative(state.focusSeconds)
      + (running && !state.onBreak ? deltaSeconds(state.focusAnchorMs, nowMs) : 0),
    breakSeconds: nonnegative(state.breakSeconds)
      + (running && state.onBreak ? deltaSeconds(state.breakAnchorMs, nowMs) : 0),
  };
}

/** Atomic time transition; count a break ONLY when entering it. */
export function transitionFocusClock(
  state: FocusClockState,
  action: FocusClockAction,
  nowMs: number,
): FocusClockState {
  const at = Number.isFinite(nowMs) ? nowMs : Date.now();
  const elapsed = readFocusClock(state, at);
  if (action === 'togglePause') {
    return {
      ...state,
      ...elapsed,
      focusAnchorMs: at,
      breakAnchorMs: at,
      paused: !state.paused,
    };
  }
  return {
    ...state,
    ...elapsed,
    focusAnchorMs: at,
    breakAnchorMs: at,
    // The student's "Mola / Devam" button resumes counting the chosen mode
    // even if they had paused first, without charging the paused interval.
    paused: false,
    onBreak: !state.onBreak,
    breakCount: nonnegative(state.breakCount) + (state.onBreak ? 0 : 1),
  };
}

/** Countdown never goes below zero and does not consume minutes on a break. */
export function countdownSeconds(state: FocusClockState, durationMinutes: number, nowMs: number): number {
  const planned = Math.max(0, nonnegative(durationMinutes) * 60);
  return Math.max(0, Math.ceil(planned - readFocusClock(state, nowMs).focusSeconds));
}
