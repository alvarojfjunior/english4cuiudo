import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Bell,
  BookOpen,
  Check,
  Flame,
  Layers,
  Mic,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import { fetchRecommendation } from '../lib/api';
import { isCardDue } from '../lib/fsrs';
import {
  computeEffectiveWeeklyXp,
  DAILY_MISSIONS,
  DOUPI_QUOTES,
  getDateKeyInTz,
  getIsoWeekKey,
  getLevelInfoForXp,
  getPlayerNickname,
  getUserTimezone,
  XP_CONFIG,
} from '../lib/gamification';
import { DoupiBlob, UserAvatar } from './DoupiBlob';
import type { GroupBundle } from '../lib/gamificationService';
import {
  LEVEL_LABELS,
  type AiRecommendation,
  type ConversationSession,
  type DailyActivity,
  type LeaderboardEntry,
  type Lesson,
  type UserProfile,
  type VocabCard,
} from '../types';

interface HomeViewProps {
  profile: UserProfile;
  lessons: Lesson[];
  cards: VocabCard[];
  conversations: ConversationSession[];
  activities: DailyActivity[];
  publicLeaderboard: LeaderboardEntry[];
  groups: GroupBundle[];
  unreadNotifications: number;
  onOpenNotifications: () => void;
  onOpenStreak: () => void;
  onOpenRanking: () => void;
  onOpenAchievements: () => void;
  onOpenLesson: (lessonId: string) => void;
  onGenerateTopicReading: (topic: string) => void;
  onOpenDeck: () => void;
  onStartVoice: (mode: 'free' | 'lesson', lesson?: Lesson) => void;
}

export function HomeView({
  profile,
  lessons,
  cards,
  conversations,
  activities,
  publicLeaderboard,
  groups,
  unreadNotifications,
  onOpenNotifications,
  onOpenStreak,
  onOpenRanking,
  onOpenAchievements,
  onOpenLesson,
  onGenerateTopicReading,
  onOpenDeck,
  onStartVoice,
}: HomeViewProps) {
  const [recommendation, setRecommendation] = useState<AiRecommendation | null>(null);
  const [loadingRec, setLoadingRec] = useState(false);

  const tz = getUserTimezone(profile);
  const todayKey = getDateKeyInTz(new Date(), tz);
  const weekKey = getIsoWeekKey(new Date(), tz);

  const todayActivity = useMemo(
    () => activities.find((a) => a.dateKey === todayKey) || null,
    [activities, todayKey]
  );

  const dueCount = useMemo(() => cards.filter((c) => isCardDue(c)).length, [cards]);

  const lastLesson = useMemo(() => {
    if (profile.lastLessonId) {
      const found = lessons.find((l) => l.id === profile.lastLessonId);
      if (found) return found;
    }
    return lessons[0] || null;
  }, [lessons, profile.lastLessonId]);

  const levelInfo = useMemo(() => getLevelInfoForXp(profile.totalXp || 0), [profile.totalXp]);
  const myWeeklyXp = computeEffectiveWeeklyXp(profile, weekKey);

  // Compute user's top ranking snapshot (prefer primary group if available, else public)
  const rankingSnapshot = useMemo(() => {
    const primaryGroup = groups[0];
    const sourceList = primaryGroup
      ? primaryGroup.members.map((m) => ({
          uid: m.uid,
          nickname: m.nickname,
          avatarId: m.avatarId,
          photoURL: m.photoURL,
          score: m.weekKey === weekKey ? m.weeklyXp : 0,
        }))
      : publicLeaderboard.map((e) => ({
          uid: e.uid,
          nickname: e.nickname,
          avatarId: e.avatarId,
          photoURL: e.photoURL,
          score: e.weekKey === weekKey ? e.weeklyXp : 0,
        }));

    if (!sourceList.some((s) => s.uid === profile.uid)) {
      sourceList.push({
        uid: profile.uid,
        nickname: getPlayerNickname(profile),
        avatarId: profile.avatarId || 'doupi_pink',
        photoURL: profile.photoURL,
        score: myWeeklyXp,
      });
    }
    sourceList.sort((a, b) => b.score - a.score);
    const idx = sourceList.findIndex((s) => s.uid === profile.uid);
    const above = idx > 0 ? sourceList[idx - 1] : null;
    const diff = above ? Math.max(1, above.score - sourceList[idx].score + 1) : null;
    return {
      scopeName: primaryGroup ? primaryGroup.group.name : 'Ranking Geral',
      rank: idx >= 0 ? idx + 1 : 1,
      total: sourceList.length,
      top3: sourceList.slice(0, 3),
      aboveName: above?.nickname || null,
      xpAhead: diff,
    };
  }, [groups, publicLeaderboard, profile, weekKey, myWeeklyXp]);

  const effectiveLevelLabel = useMemo(() => {
    if (profile.level === 'unknown') {
      return profile.estimatedLevel
        ? `se ajustando: ${profile.estimatedLevel}`
        : 'no seu ritmo';
    }
    return `${profile.level} — ${LEVEL_LABELS[profile.level].title}`;
  }, [profile.level, profile.estimatedLevel]);

  useEffect(() => {
    const cacheKey = `doupi_rec_${profile.uid}_${dueCount}_${lessons.length}_${conversations.length}`;
    const cached = sessionStorage.getItem(cacheKey);
    if (cached) {
      try {
        setRecommendation(JSON.parse(cached) as AiRecommendation);
        return;
      } catch {
        // ignore invalid cache
      }
    }

    let cancelled = false;
    setLoadingRec(true);
    fetchRecommendation({
      level: profile.level,
      estimatedLevel: profile.estimatedLevel,
      interests: profile.interests,
      dueCardsCount: dueCount,
      lastLesson: lastLesson
        ? {
            title: lastLesson.title,
            readingCompleted: lastLesson.readingCompleted,
            vocabPracticed: lastLesson.vocabPracticed,
            conversationCompleted: lastLesson.conversationCompleted,
          }
        : null,
      recentSummaries: conversations.slice(0, 2).map((c) => c.summaryText),
    })
      .then((res) => {
        if (!cancelled) {
          setRecommendation(res);
          sessionStorage.setItem(cacheKey, JSON.stringify(res));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingRec(false);
      });

    return () => {
      cancelled = true;
    };
  }, [profile.uid, profile.level, profile.estimatedLevel, dueCount, lessons.length, conversations.length]);

  const greetingPhrase = useMemo(() => {
    if (rankingSnapshot.aboveName && rankingSnapshot.xpAhead) {
      return DOUPI_QUOTES.overtakePrompt(rankingSnapshot.aboveName, rankingSnapshot.xpAhead);
    }
    if ((profile.currentStreak || 0) >= 3) {
      return DOUPI_QUOTES.streakAlive[
        (profile.currentStreak || 0) % DOUPI_QUOTES.streakAlive.length
      ];
    }
    return DOUPI_QUOTES.homeGreetings[0];
  }, [rankingSnapshot.aboveName, rankingSnapshot.xpAhead, profile.currentStreak]);

  const missionProgress = {
    reading: Math.min(1, todayActivity?.readingsCompleted || 0),
    deck: Math.min(5, todayActivity?.cardsReviewed || 0),
    voice: todayActivity?.qualifyingConversationDone ? 1 : 0,
  };
  const completedMissionsCount = DAILY_MISSIONS.filter(
    (m) => missionProgress[m.id] >= m.target
  ).length;

  const nextStep =
    dueCount > 0
      ? {
          headline: 'Que tal revisitar suas palavrinhas?',
          reason: `${dueCount} ${dueCount === 1 ? 'palavra esperando' : 'palavras esperando'} por você — poucos minutinhos e o Doupi guarda tudo na memória.`,
          ctaLabel: 'Revisitar agora',
          action: onOpenDeck,
        }
      : lastLesson && !lastLesson.readingCompleted
        ? {
            headline: 'Continue sua historinha',
            reason: `"${lastLesson.title}" · nível ${lastLesson.level} — termine para guardar palavras novas e conversar sobre ela.`,
            ctaLabel: 'Continuar a leitura',
            action: () => onOpenLesson(lastLesson.id),
          }
        : {
            headline: 'Que tal uma conversinha com o Doupi?',
            reason: 'Falar um pouquinho em voz alta fixa o que você lê e revisa. O Doupi se ajusta ao seu nível.',
            ctaLabel: 'Falar com o Doupi',
            action: () => onStartVoice('free'),
          };

  function handleRecommendationAction() {
    if (!recommendation) return;
    if (recommendation.actionType === 'vocab') {
      onOpenDeck();
    } else if (recommendation.actionType === 'conversation') {
      onStartVoice('free');
    } else {
      onGenerateTopicReading(recommendation.suggestedTopic);
    }
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Greeting + notifications */}
      <section className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <UserAvatar
            avatarId={profile.avatarId}
            photoURL={profile.photoURL}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-[18px] border-2 border-[#16130F] shrink-0"
          />
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#FF8A00] truncate">
              Oi, {getPlayerNickname(profile)}! · Inglês {effectiveLevelLabel}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white leading-tight line-clamp-2">
              {greetingPhrase}
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenNotifications}
          aria-label="Notificações"
          className="relative min-h-[44px] min-w-[44px] rounded-2xl bg-[#1A1A1D] border border-white/10 hover:border-white/25 text-white inline-flex items-center justify-center shrink-0 cursor-pointer"
        >
          <Bell className="w-5 h-5" />
          {unreadNotifications > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-[#FF8A00] text-black text-[11px] font-bold flex items-center justify-center tabular-nums">
              {unreadNotifications}
            </span>
          )}
        </button>
      </section>

      {/* Rhythm + XP + Doupi stage card */}
      <section className="bg-[#1A1A1D] border border-white/10 rounded-3xl p-5 space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onOpenStreak}
            className="p-3 rounded-2xl hover:bg-white/5 text-left flex items-center gap-3 transition-colors cursor-pointer"
          >
            <div className="w-11 h-11 rounded-xl bg-[#FF8A00]/15 text-[#FF8A00] flex items-center justify-center shrink-0">
              <Flame className="w-6 h-6 fill-current" />
            </div>
            <div className="min-w-0">
              <div className="text-xl sm:text-2xl font-bold text-white tabular-nums">
                {profile.currentStreak || 0}{' '}
                <span className="text-sm font-semibold text-zinc-400">dias</span>
              </div>
              <div className="text-xs text-zinc-400 truncate">dias no seu ritmo (ver calendário)</div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenRanking}
            className="p-3 rounded-2xl hover:bg-white/5 text-left flex items-center gap-3 transition-colors cursor-pointer"
          >
            <div className="w-11 h-11 rounded-xl bg-[#FFC043]/15 text-[#FFC043] flex items-center justify-center shrink-0">
              <Zap className="w-6 h-6 fill-current" />
            </div>
            <div className="min-w-0">
              <div className="text-xl sm:text-2xl font-bold text-white tabular-nums">
                {(profile.totalXp || 0).toLocaleString('pt-BR')}{' '}
                <span className="text-sm font-semibold text-zinc-400">XP</span>
              </div>
              <div className="text-xs text-zinc-400 truncate tabular-nums">
                #{rankingSnapshot.rank} em {rankingSnapshot.scopeName}
              </div>
            </div>
          </button>
        </div>

        {/* Current Title & Level Progress Bar */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-[#FF8FC7] border-2 border-[#16130F] inline-flex items-end justify-center overflow-hidden shrink-0">
                <DoupiBlob variant="pink" className="w-7 h-7 translate-y-0.5" />
              </span>
              <span className="font-display text-2xl tracking-wide text-white">
                {levelInfo.current.title}
              </span>
            </div>
            <span className="text-xs font-bold text-zinc-400 tabular-nums">
              Nível {levelInfo.current.level}/7
            </span>
          </div>

          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-[#FF8A00] transition-all duration-500"
              style={{ width: `${levelInfo.progressPercent}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-zinc-400 tabular-nums">
            <span>
              {(profile.totalXp || 0).toLocaleString('pt-BR')} XP total
              {levelInfo.next
                ? ` · Faltam ${levelInfo.xpNeededForNext.toLocaleString('pt-BR')} XP para ${levelInfo.next.title}`
                : ' · Nível máximo atingido!'}
            </span>
            <span className="font-bold text-[#FFC043]">{levelInfo.progressPercent}%</span>
          </div>
        </div>
      </section>

      {/* Momentinhos de hoje — daily moments */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl tracking-wide text-white">
              Momentinhos de hoje
            </h2>
            <p className="text-xs text-zinc-400">
              Três pedacinhos de inglês por dia — e um bônus de +{XP_CONFIG.ALL_DAILY_MISSIONS_BONUS} XP quando os três estiverem completos.
            </p>
          </div>
          <span className="text-sm font-bold text-[#FFC043] tabular-nums">
            {completedMissionsCount}/3
          </span>
        </div>

        <div className="bg-[#1A1A1D] border border-white/10 rounded-3xl divide-y divide-white/5 overflow-hidden">
          {DAILY_MISSIONS.map((m) => {
            const val = missionProgress[m.id];
            const done = val >= m.target;
            const handleClick = () => {
              if (m.id === 'reading') onGenerateTopicReading(profile.interests[0] || '');
              else if (m.id === 'deck') onOpenDeck();
              else onStartVoice('free');
            };

            return (
              <button
                key={m.id}
                type="button"
                onClick={handleClick}
                className="w-full p-4 flex items-center justify-between gap-4 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      done
                        ? 'bg-[#FF8A00] text-black'
                        : 'bg-[#0B0B0B] border border-white/10 text-[#FF8A00]'
                    }`}
                  >
                    {m.id === 'reading' ? (
                      <BookOpen className="w-5 h-5" />
                    ) : m.id === 'deck' ? (
                      <Layers className="w-5 h-5" />
                    ) : (
                      <Mic className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white flex items-center gap-2">
                      <span>{m.title}</span>
                      <span className="text-xs font-bold text-[#FFC043] tabular-nums">
                        +{m.xp} XP
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400">
                      {m.description} ({val}/{m.target})
                    </p>
                  </div>
                </div>

                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border ${
                    done
                      ? 'bg-[#FF8A00] border-[#FF8A00] text-black'
                      : 'border-white/20 text-transparent'
                  }`}
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Next step — one clear, friendly primary action */}
      <section className="doupi-card-pink p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-black/70">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Doupi sugere</span>
          </div>
          <h2 className="font-display text-2xl font-extrabold text-black leading-tight">
            {recommendation ? recommendation.headline : nextStep.headline}
          </h2>
          <p className="text-sm text-black/75 leading-relaxed">
            {recommendation ? recommendation.reason : nextStep.reason}
          </p>
        </div>
        <button
          type="button"
          onClick={recommendation ? handleRecommendationAction : nextStep.action}
          className="min-h-[48px] px-5 py-2.5 rounded-full bg-[#FFFBF2] border-2 border-[#16130F] text-black text-sm font-black inline-flex items-center justify-center gap-2 transition-transform hover:-translate-y-0.5 cursor-pointer shrink-0"
        >
          <Mic className="w-4 h-4" />
          {recommendation
            ? recommendation.actionType === 'vocab'
              ? 'Revisar palavrinhas'
              : recommendation.actionType === 'conversation'
                ? 'Conversar com o Doupi'
                : 'Abrir a historinha'
            : nextStep.ctaLabel}
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>

      {/* Ranking & Achievements Preview */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-[#1A1A1D] border border-white/10 rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Trophy className="w-5 h-5 text-[#DAAF37]" />
              <h2 className="font-display text-2xl tracking-wide text-white">
                {rankingSnapshot.scopeName}
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenRanking}
              className="text-xs font-bold text-[#FF8A00] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              Ver a comunidade
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {rankingSnapshot.top3.map((player, idx) => (
              <div
                key={player.uid}
                className={`p-3 rounded-2xl border flex items-center gap-3 ${
                  player.uid === profile.uid
                    ? 'bg-[#FF8A00]/12 border-[#FF8A00]/50'
                    : 'bg-[#0B0B0B] border-white/10'
                }`}
              >
                <span
                  className={`font-display text-2xl w-5 text-center ${
                    idx === 0 ? 'text-[#DAAF37]' : 'text-zinc-400'
                  }`}
                >
                  {idx + 1}
                </span>
                <UserAvatar
                  avatarId={player.avatarId}
                  photoURL={player.photoURL}
                  className="w-9 h-9 rounded-full border-2 border-[#16130F] shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {player.nickname}
                  </div>
                  <div className="text-[11px] font-semibold text-[#FFC043] tabular-nums">
                    {player.score.toLocaleString('pt-BR')} XP
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenAchievements}
          className="lg:col-span-4 bg-[#1A1A1D] border border-white/10 hover:border-[#DAAF37]/60 rounded-3xl p-5 text-left flex flex-col justify-between gap-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="w-12 h-12 rounded-2xl bg-[#93A9BC] border-2 border-[#16130F] inline-flex items-end justify-center overflow-hidden">
              <DoupiBlob variant="blue" mood="happy" className="w-10 h-10 translate-y-1" />
            </span>
            <Award className="w-6 h-6 text-[#DAAF37]" />
          </div>
          <div>
            <div className="font-display text-2xl tracking-wide text-white">Suas medalhas</div>
            <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
              {profile.unlockedAchievements?.length || 0} medalhas celebrando o seu caminho
            </p>
          </div>
        </button>
      </section>
    </div>
  );
}
