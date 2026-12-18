const people = [
  { name: 'Léa', city: 'Lyon', country: 'Fransa', lat: 45.76, lon: 4.84, initials: 'L', color: '#9279f5' },
  { name: 'Sora', city: 'Kyoto', country: 'Japonya', lat: 35.01, lon: 135.77, initials: 'S', color: '#f28e9c' },
  { name: 'Inês', city: 'Porto', country: 'Portekiz', lat: 41.15, lon: -8.61, initials: 'I', color: '#63cbb7' },
  { name: 'Mateo', city: 'Buenos Aires', country: 'Arjantin', lat: -34.60, lon: -58.38, initials: 'M', color: '#78a8f4' },
  { name: 'Nour', city: 'Tunis', country: 'Tunus', lat: 36.81, lon: 10.18, initials: 'N', color: '#e0ad67' },
  { name: 'Freja', city: 'Kopenhag', country: 'Danimarka', lat: 55.68, lon: 12.57, initials: 'F', color: '#77bccd' },
  { name: 'Mina', city: 'Seul', country: 'Güney Kore', lat: 37.57, lon: 126.98, initials: 'M', color: '#df8bb9' },
  { name: 'Amir', city: 'Kuala Lumpur', country: 'Malezya', lat: 3.14, lon: 101.69, initials: 'A', color: '#8bca8b' },
] as const;
export type Partner = (typeof people)[number];
export type PartnerSession = { partner: Partner; minutes: number; goal: string; deadline: number | null; pausedMs: number | null };
export const PARTNER_SESSION_KEY = 'nevo-study-partner-v1';

export function pickStudyPartner(previous?: Partner, random = Math.random): Partner {
  const choices = people.filter((person) => person !== previous);
  return choices[Math.min(choices.length - 1, Math.max(0, Math.floor(random() * choices.length)))];
}
export const validMinutes = (value: number) => Number.isInteger(value) && value >= 1 && value <= 180;
export const remainingMs = (session: PartnerSession, now: number) =>
  Math.max(0, session.deadline === null ? session.pausedMs ?? 0 : session.deadline - now);
export const pausePartnerSession = (session: PartnerSession, now: number): PartnerSession =>
  ({ ...session, deadline: null, pausedMs: remainingMs(session, now) });
export const resumePartnerSession = (session: PartnerSession, now: number): PartnerSession =>
  ({ ...session, deadline: now + remainingMs(session, now), pausedMs: null });
export function restorePartnerSession(raw: string | null): PartnerSession | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    const partner = people.find((item) => item.name === data.partner?.name && item.city === data.partner?.city);
    const validActive = Number.isFinite(data.deadline) && data.deadline > 0 && data.pausedMs === null;
    const validPaused = data.deadline === null && Number.isFinite(data.pausedMs) &&
      data.pausedMs >= 0 && data.pausedMs <= data.minutes * 60_000;
    if (!partner || !validMinutes(data.minutes) || typeof data.goal !== 'string' || (!validActive && !validPaused)) return null;
    return { partner, goal: data.goal.slice(0, 100), minutes: data.minutes, deadline: data.deadline, pausedMs: data.pausedMs };
  } catch { return null; }
}
