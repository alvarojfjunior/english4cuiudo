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
  FLUUMI_QUOTES,
  getDateKeyInTz,
  getIsoWeekKey,
  getLevelInfoForXp,
  getPlayerNickname,
  getUserTimezone,
  XP_CONFIG,
} from '../lib/gamification';
import { FluumiBlob, UserAvatar } from './FluumiBlob';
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
        avatarId: profile.avatarId || 'fluumi_pink',
        photoURL: profile.photoURL,
        score: myWeeklyXp,
      });
    }
    sourceList.sort((a, b) => b.score - a.score);
    const idx = sourceList.findIndex((s) => s.uid === profile.uid);
    const above = idx > 0 ? sourceList[idx - 1] : null;
    const diff = above ? Math.max(1, above.score - sourceList[idx].score + 1) : null;
    return {
      scopeName: primaryGroup ? primaryGroup.group.name : 'Sua comunidade',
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
    const cacheKey = `fluumi_rec_${profile.uid}_${dueCount}_${lessons.length}_${conversations.length}`;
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
      return FLUUMI_QUOTES.overtakePrompt(rankingSnapshot.aboveName, rankingSnapshot.xpAhead);
    }
    if ((profile.currentStreak || 0) >= 3) {
      return FLUUMI_QUOTES.streakAlive[
        (profile.currentStreak || 0) % FLUUMI_QUOTES.streakAlive.length
      ];
    }
    return FLUUMI_QUOTES.homeGreetings[0];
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
          reason: `${dueCount} ${dueCount === 1 ? 'palavra esperando' : 'palavras esperando'} por você — poucos minutinhos e o Fluumi guarda tudo na memória.`,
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
            headline: 'Que tal uma conversinha com o Fluumi?',
            reason: 'Falar um pouquinho em voz alta fixa o que você lê e revisa. O Fluumi se ajusta ao seu nível.',
            ctaLabel: 'Falar com o Fluumi',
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
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-[18px] border border-line shrink-0"
          />
          <div className="min-w-0">
            <div className="text-xs font-bold text-accentdeep truncate">
              Oi, {getPlayerNickname(profile)}! · Inglês {effectiveLevelLabel}
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-ink leading-tight line-clamp-2">
              {greetingPhrase}
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenNotifications}
          aria-label="Notificações"
          className="relative min-h-[44px] min-w-[44px] rounded-2xl bg-card border border-line hover:border-accentdeep/50 text-ink inline-flex items-center justify-center shrink-0 cursor-pointer"
        >
          <Bell className="w-5 h-5" />
          {unreadNotifications > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-accent text-charcoal text-[11px] font-bold flex items-center justify-center tabular-nums">
              {unreadNotifications}
            </span>
          )}
        </button>
      </section>

      {/* Rhythm + XP + Fluumi stage card */}
      <section className="bg-card border border-line rounded-3xl p-5 space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onOpenStreak}
            className="p-3 rounded-2xl hover:bg-ink/5 text-left flex items-center gap-3 transition-colors cursor-pointer"
          >
            <div className="w-11 h-11 rounded-xl bg-accent/20 text-accentdeep flex items-center justify-center shrink-0">
              <Flame className="w-6 h-6 fill-current" />
            </div>
            <div className="min-w-0">
              <div className="text-xl sm:text-2xl font-bold text-ink tabular-nums">
                {profile.currentStreak || 0}{' '}
                <span className="text-sm font-semibold text-muted">dias</span>
              </div>
              <div className="text-xs text-muted truncate">dias no seu ritmo (ver calendário)</div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenRanking}
            className="p-3 rounded-2xl hover:bg-ink/5 text-left flex items-center gap-3 transition-colors cursor-pointer"
          >
            <div className="w-11 h-11 rounded-xl bg-butterchip text-butterdeep flex items-center justify-center shrink-0">
              <Zap className="w-6 h-6 fill-current" />
            </div>
            <div className="min-w-0">
              <div className="text-xl sm:text-2xl font-bold text-ink tabular-nums">
                {(profile.totalXp || 0).toLocaleString('pt-BR')}{' '}
                <span className="text-sm font-semibold text-muted">XP</span>
              </div>
              <div className="text-xs text-muted truncate tabular-nums">
                #{rankingSnapshot.rank} em {rankingSnapshot.scopeName}
              </div>
            </div>
          </button>
        </div>

        {/* Current Title & Level Progress Bar */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-accentsoft border border-line inline-flex items-center justify-center shrink-0">
                <FluumiBlob variant="pink" className="h-[72%] w-[72%]" />
              </span>
              <span className="font-display text-2xl tracking-tight text-ink">
                {levelInfo.current.title}
              </span>
            </div>
            <span className="text-xs font-bold text-muted tabular-nums">
              Nível {levelInfo.current.level}/7
            </span>
          </div>

          <div className="h-1.5 rounded-full bg-ink/10 overflow-hidden">
            <div
              className="h-full bg-accent transition-all duration-500"
              style={{ width: `${levelInfo.progressPercent}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-muted tabular-nums">
            <span>
              {(profile.totalXp || 0).toLocaleString('pt-BR')} XP total
              {levelInfo.next
                ? ` · Faltam ${levelInfo.xpNeededForNext.toLocaleString('pt-BR')} XP para ${levelInfo.next.title}`
                : ' · Nível máximo atingido!'}
            </span>
            <span className="font-bold text-butterdeep">{levelInfo.progressPercent}%</span>
          </div>
        </div>
      </section>

      {/* Momentinhos de hoje — daily moments */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl tracking-tight text-ink">
              Momentinhos de hoje
            </h2>
            <p className="text-xs text-muted">
              Três pedacinhos de inglês por dia — e um bônus de +{XP_CONFIG.ALL_DAILY_MISSIONS_BONUS} XP quando os três estiverem completos.
            </p>
          </div>
          <span className="text-sm font-bold text-butterdeep tabular-nums">
            {completedMissionsCount}/3
          </span>
        </div>

        <div className="bg-card border border-line rounded-3xl divide-y divide-line overflow-hidden">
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
                className="w-full p-4 flex items-center justify-between gap-4 text-left hover:bg-ink/5 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      done
                        ? 'bg-accent text-charcoal'
                        : m.id === 'reading'
                          ? 'bg-lavender/40 text-ink'
                          : m.id === 'deck'
                            ? 'bg-accentsoft text-ink'
                            : 'bg-butterchip text-ink'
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
                    <div className="text-sm font-bold text-ink flex items-center gap-2">
                      <span>{m.title}</span>
                      <span className="text-xs font-bold text-butterdeep tabular-nums">
                        +{m.xp} XP
                      </span>
                    </div>
                    <p className="text-xs text-muted">
                      {m.description} ({val}/{m.target})
                    </p>
                  </div>
                </div>

                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border ${
                    done
                      ? 'bg-accent border-accentdeep text-charcoal'
                      : 'border-line text-transparent'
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
      <section className="fluumi-card-pink relative overflow-hidden p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <FluumiBlob
          variant="cream"
          className="pointer-events-none absolute -right-3 -top-9 w-24 rotate-6 sm:-right-2 sm:w-28"
        />
        <div className="relative z-10 space-y-1.5 min-w-0 pr-20 sm:pr-28">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-charcoal/70">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Fluumi sugere</span>
          </div>
          <h2 className="font-display text-2xl font-extrabold text-charcoal leading-tight">
            {recommendation ? recommendation.headline : nextStep.headline}
          </h2>
          <p className="text-sm text-charcoal/80 leading-relaxed">
            {recommendation ? recommendation.reason : nextStep.reason}
          </p>
        </div>
        <button
          type="button"
          onClick={recommendation ? handleRecommendationAction : nextStep.action}
          className="relative z-10 min-h-[48px] px-5 py-2.5 rounded-full bg-card border border-line text-ink text-sm font-bold inline-flex items-center justify-center gap-2 transition-transform hover:-translate-y-0.5 cursor-pointer shrink-0"
        >
          <Mic className="w-4 h-4" />
          {recommendation
            ? recommendation.actionType === 'vocab'
              ? 'Revisar palavrinhas'
              : recommendation.actionType === 'conversation'
                ? 'Conversar com o Fluumi'
                : 'Abrir a historinha'
            : nextStep.ctaLabel}
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>

      {/* Ranking & Achievements Preview */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-card border border-line rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Trophy className="w-5 h-5 text-butterdeep" />
              <h2 className="font-display text-2xl tracking-tight text-ink">
                {rankingSnapshot.scopeName}
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenRanking}
              className="text-xs font-bold text-accentdeep hover:underline inline-flex items-center gap-1 cursor-pointer"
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
                    ? 'bg-accent/15 border-accentdeep/50'
                    : 'bg-surface border-line'
                }`}
              >
                <span
                  className={`font-display text-2xl w-5 text-center ${
                    idx === 0 ? 'text-butterdeep' : 'text-muted'
                  }`}
                >
                  {idx + 1}
                </span>
                <UserAvatar
                  avatarId={player.avatarId}
                  photoURL={player.photoURL}
                  className="w-9 h-9 rounded-full border border-line shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-ink truncate">
                    {player.nickname}
                  </div>
                  <div className="text-[11px] font-semibold text-butterdeep tabular-nums">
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
          className="lg:col-span-4 bg-card border border-line hover:border-butterdeep/60 rounded-3xl p-5 text-left flex flex-col justify-between gap-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="w-12 h-12 rounded-2xl bg-inset border border-line inline-flex items-end justify-center overflow-hidden">
              <FluumiBlob variant="blue" mood="happy" className="w-10 h-10 translate-y-1" />
            </span>
            <Award className="w-6 h-6 text-butterdeep" />
          </div>
          <div>
            <div className="font-display text-2xl tracking-tight text-ink">Suas medalhas</div>
            <p className="text-xs text-muted mt-0.5 tabular-nums">
              {profile.unlockedAchievements?.length || 0} medalhas celebrando o seu caminho
            </p>
          </div>
        </button>
      </section>
    </div>
  );
}
