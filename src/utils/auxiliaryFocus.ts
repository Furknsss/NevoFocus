import type { FocusSession } from '../types';
import { PARTNER_SESSION_KEY, restorePartnerSession, type PartnerSession } from '../components/study-partner/studyPartnerModel';
import { FLIGHT_SESSION_KEY, restoreFlight, type Flight } from '../components/study-partner/randomFlightModel';
import { focusRecordFields, type AuxiliaryKind } from './focusSessionRecord';

import { BUS_SESSION_KEY, restoreBus, type BusSession } from '../components/study-partner/busModel';

export const AUXILIARY_CHANGED = 'nevo-auxiliary-focus-changed';
export const auxiliaryKinds = ['partner', 'random-flight', 'bus'] as const;
const keys = { partner: PARTNER_SESSION_KEY, 'random-flight': FLIGHT_SESSION_KEY, bus: BUS_SESSION_KEY };
export const isAuxiliaryStorageKey = (key: string | null) => key === null || Object.values(keys).some(k => key === k || key.startsWith(k + ':'));
const scopedKey = (kind: AuxiliaryKind, owner: string) => `${keys[kind]}:${encodeURIComponent(owner)}`;

export type Tracked<T> = T & { tracking: { id: string; owner: string; startedAt: number; pausedAt: number | null; breakMs: number } };
type Variants = { partner: PartnerSession; 'random-flight': Flight; bus: BusSession };
type Countdown = Pick<PartnerSession, 'minutes' | 'deadline' | 'pausedMs'>;
type Options = { storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>; changed?: () => void };
const memory = new Map<string, string | null>();
const defaultOptions: Options = {
  storage: {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
    removeItem: (key) => localStorage.removeItem(key),
  },
  changed: () => window.dispatchEvent(new Event(AUXILIARY_CHANGED)),
};
export const auxiliaryRemainingMs = (timer: Countdown, now: number) => Math.max(0,
  Math.min(timer.minutes * 60_000, timer.deadline === null ? timer.pausedMs ?? 0 : timer.deadline - now));

export function newAuxiliary<T extends Countdown>(timer: T, kind: AuxiliaryKind, owner: string, now: number): Tracked<T> {
  const nonce = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
  return { ...timer, tracking: { id: `nevo-${kind}-${now}-${nonce}`, owner, startedAt: now, pausedAt: null, breakMs: 0 } };
}

function write<K extends AuxiliaryKind>(kind: K, owner: string, value: Tracked<Variants[K]> | null, options: Options, notify = true) {
  const key = scopedKey(kind, owner), raw = value ? JSON.stringify(value) : null;
  try {
    if (raw === null) options.storage?.removeItem(key);
    else options.storage?.setItem(key, raw);
    if (options === defaultOptions) memory.delete(key);
  } catch {
    if (options === defaultOptions) memory.set(key, raw);
  }
  if (notify) options.changed?.();
}

export function readAuxiliary<K extends AuxiliaryKind>(kind: K, owner: string, now = Date.now(), options = defaultOptions): Tracked<Variants[K]> | null {
  try {
    const key = scopedKey(kind, owner);
    const current = options === defaultOptions && memory.has(key) ? memory.get(key) ?? null : options.storage?.getItem(key) ?? null;
    const legacy = current === null ? options.storage?.getItem(keys[kind]) ?? null : null;
    const raw = current ?? legacy;
    const parsed = (kind === 'partner' ? restorePartnerSession(raw) : kind === 'bus' ? restoreBus(raw) : restoreFlight(raw)) as Variants[K] | null;
    if (!raw || !parsed) return null;
    const saved = JSON.parse(raw).tracking as Tracked<Countdown>['tracking'] | undefined;
    if (saved !== undefined) {
      if (!saved || saved.owner !== owner || typeof saved.id !== 'string' || !saved.id.startsWith(`nevo-${kind}-`)
        || !Number.isFinite(saved.startedAt) || saved.startedAt <= 0 || !Number.isFinite(saved.breakMs) || saved.breakMs < 0
        || (parsed.deadline === null && (!Number.isFinite(saved.pausedAt) || saved.pausedAt! < saved.startedAt))
        || (parsed.deadline !== null && saved.pausedAt !== null)) return null;
      const tracked = { ...parsed, tracking: saved };
      if (legacy !== null) {
        write(kind, owner, tracked, options, false);
        options.storage?.removeItem(keys[kind]);
      }
      return tracked;
    }
    // Migrate an existing v1 countdown without discarding the user's remaining time.
    const began = parsed.deadline === null ? now - (parsed.minutes * 60_000 - auxiliaryRemainingMs(parsed, now))
      : parsed.deadline - parsed.minutes * 60_000;
    const migrated = newAuxiliary(parsed, kind, owner, Math.max(1, Math.min(now, began)));
    if (parsed.deadline === null) migrated.tracking.pausedAt = now;
    write(kind, owner, migrated, options, false);
    if (legacy !== null) options.storage?.removeItem(keys[kind]);
    return migrated;
  } catch { return null; }
}

export function beginAuxiliary<K extends AuxiliaryKind>(kind: K, timer: Tracked<Variants[K]>, now = Date.now(), options = defaultOptions) {
  if (auxiliaryKinds.some(mode => readAuxiliary(mode, timer.tracking.owner, now, options))) return false;
  write(kind, timer.tracking.owner, timer, options);
  return true;
}

export function toggleAuxiliary<K extends AuxiliaryKind>(kind: K, timer: Tracked<Variants[K]>, now: number, options = defaultOptions): Tracked<Variants[K]> | null {
  const current = readAuxiliary(kind, timer.tracking.owner, now, options);
  if (!current || current.tracking.id !== timer.tracking.id || current.deadline !== timer.deadline) return null;
  const left = auxiliaryRemainingMs(current, now);
  if (!left) return null;
  const t = current.tracking;
  const next = current.deadline === null
    ? { ...current, deadline: now + left, pausedMs: null, tracking: { ...t, pausedAt: null, breakMs: t.breakMs + Math.max(0, now - (t.pausedAt ?? now)) } }
    : { ...current, deadline: null, pausedMs: left, tracking: { ...t, pausedAt: now } };
  write(kind, timer.tracking.owner, next, options);
  return next;
}

export function finishAuxiliary<K extends AuxiliaryKind>(kind: K, timer: Tracked<Variants[K]>, now: number,
  early: boolean, record: (session: FocusSession) => void, options = defaultOptions) {
  const current = readAuxiliary(kind, timer.tracking.owner, now, options);
  if (!current || current.tracking.id !== timer.tracking.id) return false;
  const left = auxiliaryRemainingMs(current, now);
  if (!early && (current.deadline === null || left > 0)) return false;
  const endedAt = left ? now : current.deadline ?? now;
  const elapsed = Math.floor((current.minutes * 60_000 - left) / 1000);
  const t = current.tracking;
  if (elapsed >= 5) {
    const session = focusRecordFields({
      id: t.id, mode: kind === 'partner' ? 'clock' : 'flight', startedAt: t.startedAt,
      endedAt, plannedMinutes: current.minutes, elapsedSeconds: elapsed, timerType: 'countdown',
      breakSeconds: (t.breakMs + (t.pausedAt === null ? 0 : Math.max(0, endedAt - t.pausedAt))) / 1000,
    });
    // Notes and the virtual character do not get copied to the cloud record.
    record({ ...session, focusVariant: kind, endedEarly: left > 0, note: kind === 'partner' ? 'Ortak Masa' : kind === 'bus' ? 'Türkiye Otobüs Yolculuğu' : 'Rastgele Uçuş' });
  }
  write(kind, timer.tracking.owner, null, options);
  return true;
}

export function discardAuxiliary(kind: AuxiliaryKind, timer: Tracked<Countdown>, options = defaultOptions) {
  const current = readAuxiliary(kind, timer.tracking.owner, Date.now(), options);
  if (current?.tracking.id === timer.tracking.id) write(kind, timer.tracking.owner, null, options);
}
