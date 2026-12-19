import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, ChartNoAxesColumnIncreasing } from 'lucide-react';
import type { FocusSession } from '../types';
import { formatFocusWeek, summarizeFocusWeek } from '../utils/weekOverview';

export function WeeklyFocusCard({ sessions, onStats }: { sessions: FocusSession[]; onStats: () => void }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timeout: number;
    function refresh() {
      const current = new Date();
      setNow(current);
      const midnight = new Date(current.getFullYear(), current.getMonth(), current.getDate() + 1);
      window.clearTimeout(timeout);
      timeout = window.setTimeout(refresh, midnight.getTime() - current.getTime() + 100);
    }
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => { window.clearTimeout(timeout); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  const { seconds, count, favorite } = useMemo(() => summarizeFocusWeek(sessions, now), [sessions, now]);
  return (
    <button type="button" onClick={onStats}
      className="group flex min-h-16 w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.025] px-3.5 py-2.5 text-left transition-colors hover:border-[#ff956c]/45 hover:bg-[#ff5500]/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff956c] motion-reduce:transition-none sm:px-5">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#ff5500]/10 text-[#ff956c]">
        <ChartNoAxesColumnIncreasing className="size-[17px]" aria-hidden="true" />
      </span>
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span className="text-xs font-semibold text-neutral-300">Bu hafta</span>
        <span className="text-base font-bold tabular-nums text-white">{formatFocusWeek(seconds)}</span>
        <span className="min-w-0 truncate text-xs text-neutral-400">
          {count ? `${count} seans${favorite ? ` · En çok ${favorite}` : ''}` : 'Henüz kayıt yok'}
        </span>
      </span>
      <span className="sr-only sm:not-sr-only sm:text-xs sm:text-neutral-300">İstatistikleri aç</span>
      <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-[#ff956c]" />
    </button>
  );
}
