import { useState } from 'react';
import { Award, Check, Lock, X } from 'lucide-react';
import { ACHIEVEMENTS, getAchievementProgressValue } from '../lib/gamification';
import { FluumiBlob } from './FluumiBlob';
import type { AchievementRecord, UserProfile } from '../types';

interface AchievementsViewProps {
  open: boolean;
  profile: UserProfile;
  records: AchievementRecord[];
  onClose: () => void;
}

type FilterTab = 'all' | 'unlocked' | 'locked';

export function AchievementsView({
  open,
  profile,
  records,
  onClose,
}: AchievementsViewProps) {
  const [filter, setFilter] = useState<FilterTab>('all');

  if (!open) return null;

  const unlockedSet = new Set([
    ...(profile.unlockedAchievements || []),
    ...records.map((r) => r.achievementId),
  ]);

  const stats = {
    longestStreak: Math.max(profile.currentStreak || 0, profile.longestStreak || 0),
    totalReadings: profile.totalReadingsCompleted || 0,
    totalCards: profile.totalCardsReviewed || 0,
    totalConversations: profile.totalConversations || 0,
    overtakeCount: profile.overtakeCount || 0,
    podiumCount: profile.podiumCount || 0,
  };

  const items = ACHIEVEMENTS.filter((a) => {
    const unlocked = unlockedSet.has(a.id);
    if (filter === 'unlocked') return unlocked;
    if (filter === 'locked') return !unlocked;
    return true;
  });

  const unlockedCount = ACHIEVEMENTS.filter((a) => unlockedSet.has(a.id)).length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl bg-[#1A1A1D] border-t sm:border border-white/10 rounded-t-3xl sm:rounded-3xl p-6 space-y-5 max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-xl bg-[#FF8FC7] border-2 border-[#16130F] inline-flex items-end justify-center overflow-hidden shrink-0">
              <FluumiBlob variant="pink" mood="happy" className="w-9 h-9 translate-y-0.5" />
            </span>
            <div>
              <h2 className="font-display text-2xl tracking-wide text-white">Suas medalhas</h2>
              <p className="text-xs text-zinc-400 tabular-nums">
                {unlockedCount} de {ACHIEVEMENTS.length} medalhas desbloqueadas
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar conquistas"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-white/5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filter Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#0B0B0B] border border-white/10 rounded-xl">
          {(
            [
              { id: 'all', label: 'Todas' },
              { id: 'unlocked', label: 'Concluídas' },
              { id: 'locked', label: 'Bloqueadas' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                filter === t.id
                  ? 'bg-[#FF8A00] text-black'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Achievements List */}
        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
          {items.length === 0 ? (
            <div className="py-12 text-center text-sm text-zinc-400">
              Nenhuma medalha nesta categoria ainda. Uma conversinha já começa a coleção!
            </div>
          ) : (
            items.map((def) => {
              const unlocked = unlockedSet.has(def.id);
              const val = Math.min(def.target, getAchievementProgressValue(def, stats));
              const pct = Math.min(100, Math.round((val / def.target) * 100));
              const isLegendary = def.rarity === 'lendaria';

              return (
                <div
                  key={def.id}
                  className={`p-4 rounded-2xl border transition-colors flex items-center gap-3.5 ${
                    unlocked
                      ? isLegendary
                        ? 'bg-[#0B0B0B] border-[#DAAF37]/60'
                        : 'bg-[#0B0B0B] border-[#FF8A00]/45'
                      : 'bg-[#0B0B0B]/60 border-white/10 opacity-85'
                  }`}
                >
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                      unlocked
                        ? isLegendary
                          ? 'bg-[#DAAF37]/20 text-[#DAAF37]'
                          : 'bg-[#FF8A00]/20 text-[#FF8A00]'
                        : 'bg-white/5 text-zinc-500'
                    }`}
                  >
                    {unlocked ? <Award className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-bold text-white truncate">
                          {def.name}
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                            isLegendary
                              ? 'bg-[#DAAF37]/20 text-[#DAAF37]'
                              : def.rarity === 'rara'
                              ? 'bg-[#FF8A00]/15 text-[#FFC043]'
                              : 'bg-white/10 text-zinc-300'
                          }`}
                        >
                          {def.rarity}
                        </span>
                      </div>
                      <span className="text-xs font-bold text-[#FFC043] tabular-nums shrink-0">
                        +{def.xpReward} XP
                      </span>
                    </div>

                    <p className="text-xs text-zinc-400">{def.description}</p>

                    {!unlocked && (
                      <div className="flex items-center gap-2.5 pt-0.5">
                        <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full bg-[#FF8A00]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-semibold text-zinc-400 tabular-nums">
                          {val}/{def.target}
                        </span>
                      </div>
                    )}
                  </div>

                  {unlocked && (
                    <div className="w-7 h-7 rounded-full bg-[#DAAF37]/20 text-[#DAAF37] flex items-center justify-center shrink-0">
                      <Check className="w-4 h-4 stroke-[3]" />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
