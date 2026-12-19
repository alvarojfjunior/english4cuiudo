import { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Flame, Trophy, X } from 'lucide-react';
import { getDateKeyInTz, getUserTimezone, STREAK_MILESTONES } from '../lib/gamification';
import type { DailyActivity, UserProfile } from '../types';

interface StreakModalProps {
  open: boolean;
  profile: UserProfile;
  activities: DailyActivity[];
  onClose: () => void;
}

const WEEKDAYS_PT = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

export function StreakModal({ open, profile, activities, onClose }: StreakModalProps) {
  const tz = getUserTimezone(profile);
  const todayKey = getDateKeyInTz(new Date(), tz);
  const [monthOffset, setMonthOffset] = useState(0);

  const activitySet = useMemo(() => {
    const map = new Map<string, DailyActivity>();
    activities.forEach((a) => map.set(a.dateKey, a));
    return map;
  }, [activities]);

  const calendarData = useMemo(() => {
    const [tY, tM] = todayKey.split('-').map(Number);
    const viewDate = new Date(Date.UTC(tY, tM - 1 + monthOffset, 1));
    const year = viewDate.getUTCFullYear();
    const month = viewDate.getUTCMonth();
    const firstDow = viewDate.getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

    const monthLabel = new Intl.DateTimeFormat('pt-BR', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(viewDate);

    const cells: { day: number | null; dateKey?: string; qualified?: boolean; isToday?: boolean }[] = [];
    for (let i = 0; i < firstDow; i++) {
      cells.push({ day: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const act = activitySet.get(dateKey);
      cells.push({
        day: d,
        dateKey,
        qualified: Boolean(act?.qualifiedForStreak),
        isToday: dateKey === todayKey,
      });
    }
    return { monthLabel, cells };
  }, [todayKey, monthOffset, activitySet]);

  if (!open) return null;

  const currentStreak = profile.currentStreak || 0;
  const longestStreak = Math.max(currentStreak, profile.longestStreak || 0);
  const nextMilestone =
    STREAK_MILESTONES.find((m) => m > currentStreak) || STREAK_MILESTONES[STREAK_MILESTONES.length - 1];
  const milestonePct = Math.min(100, Math.round((currentStreak / nextMilestone) * 100));

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-[#1A1A1D] border-t sm:border border-white/10 rounded-t-3xl sm:rounded-3xl p-6 space-y-6 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl tracking-wide text-white">Seu ritmo</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-white/5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Big Flame Display */}
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-[#FF8A00]/15 border border-[#FF8A00]/40 flex items-center justify-center text-[#FF8A00] shrink-0">
            <Flame className="w-9 h-9 fill-current" />
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <span className="font-display text-5xl text-white tabular-nums">
                {currentStreak}
              </span>
              <span className="text-lg font-bold text-zinc-300">
                {currentStreak === 1 ? 'dia em sequência' : 'dias em sequência'}
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              Fuso horário ativo: {tz}
            </p>
          </div>
        </div>

        {/* Longest Streak + Next Milestone */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-4 rounded-2xl bg-[#0B0B0B] border border-white/10 flex items-center gap-3">
            <Trophy className="w-6 h-6 text-[#DAAF37] shrink-0" />
            <div>
              <div className="text-xs text-zinc-400">Maior sequência</div>
              <div className="text-lg font-bold text-white tabular-nums">
                {longestStreak} {longestStreak === 1 ? 'dia' : 'dias'}
              </div>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-[#0B0B0B] border border-white/10 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400">Próxima conquista</span>
              <span className="font-bold text-[#FFC043] tabular-nums">
                {currentStreak}/{nextMilestone} dias
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#FF8A00] transition-all duration-300"
                style={{ width: `${milestonePct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Activity Calendar */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Seu histórico</h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMonthOffset((m) => m - 1)}
                aria-label="Mês anterior"
                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-white/10 text-zinc-400 hover:text-white cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-medium text-zinc-300 capitalize min-w-[110px] text-center">
                {calendarData.monthLabel}
              </span>
              <button
                type="button"
                onClick={() => setMonthOffset((m) => Math.min(0, m + 1))}
                disabled={monthOffset >= 0}
                aria-label="Próximo mês"
                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-white/10 text-zinc-400 hover:text-white disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#0B0B0B] border border-white/10">
            <div className="grid grid-cols-7 gap-1.5 text-center mb-2">
              {WEEKDAYS_PT.map((wd, i) => (
                <div key={i} className="text-[11px] font-semibold text-zinc-500 py-1">
                  {wd}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {calendarData.cells.map((cell, idx) =>
                cell.day === null ? (
                  <div key={idx} className="h-9" />
                ) : (
                  <div
                    key={cell.dateKey}
                    className={`h-9 rounded-lg flex items-center justify-center text-xs font-semibold tabular-nums transition-colors ${
                      cell.qualified
                        ? 'bg-[#FF8A00] text-black font-bold'
                        : cell.isToday
                        ? 'border border-[#FF8A00]/60 text-white'
                        : 'bg-white/[0.04] text-zinc-400'
                    }`}
                  >
                    {cell.qualified ? <Check className="w-4 h-4 stroke-[3]" /> : cell.day}
                  </div>
                )
              )}
            </div>
          </div>
        </div>

        {/* Qualifying Rules */}
        <div className="p-4 rounded-2xl bg-[#0B0B0B] border border-white/10 space-y-1.5">
          <div className="text-xs font-semibold text-[#FFC043] uppercase tracking-wider">
            Como manter o ritmo
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Leia uma historinha, revise 5 palavrinhas ou converse com o Fluumi por 3+ min (5+ falas) no dia. Só abrir o app não conta — mas um minutinho de prática já vale muito!
          </p>
        </div>
      </div>
    </div>
  );
}
