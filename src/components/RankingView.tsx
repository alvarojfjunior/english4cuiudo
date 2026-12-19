import { useMemo, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  Crown,
  Flame,
  LogOut,
  Plus,
  Swords,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  computeEffectiveWeeklyXp,
  FLUUMI_QUOTES,
  getIsoWeekKey,
  getPlayerNickname,
  getUserTimezone,
  getWeekDateKeys,
  WEEKLY_CHALLENGES,
} from '../lib/gamification';
import { FluumiBlob, UserAvatar } from './FluumiBlob';
import type { GroupBundle } from '../lib/gamificationService';
import type {
  CompetitionGroup,
  DailyActivity,
  GroupDuel,
  LeaderboardEntry,
  UserProfile,
} from '../types';

interface RankingViewProps {
  profile: UserProfile;
  activities: DailyActivity[];
  publicLeaderboard: LeaderboardEntry[];
  groups: GroupBundle[];
  onCreateGroup: (name: string, description: string) => Promise<void>;
  onJoinGroup: (inviteCode: string) => Promise<void>;
  onLeaveGroup: (group: CompetitionGroup) => Promise<void>;
  onCreateDuel: (
    groupId: string,
    goalType: GroupDuel['goalType'],
    goalTarget: number,
    rewardXp: number
  ) => Promise<void>;
  onAcceptDuel: (groupId: string, duelId: string) => Promise<void>;
  onOpenAchievements: () => void;
}

type RankingTab = 'group' | 'global' | 'challenges';
type ScoreMode = 'weekly' | 'total';

interface RankedPlayer {
  uid: string;
  nickname: string;
  avatarId: string;
  photoURL?: string;
  fluumiTitle: string;
  fluumiLevel: number;
  score: number;
  currentStreak: number;
}

const DUEL_TYPE_LABELS: Record<GroupDuel['goalType'], string> = {
  readings: 'Historinhas',
  cards: 'Palavras revisadas',
  conversations: 'Conversas',
  xp: 'XP na semana',
};

function PodiumStage({
  players,
  currentUid,
  scoreLabel,
}: {
  players: RankedPlayer[];
  currentUid: string;
  scoreLabel: string;
}) {
  if (players.length === 0) return null;
  const first = players[0];
  const second = players[1];
  const third = players[2];

  const slots = [
    { player: second, place: 2, height: 'h-24', accent: 'border-lavender', pedestalBg: 'border-lavender/50 bg-lavender/25' },
    { player: first, place: 1, height: 'h-32', accent: 'border-butterdeep', pedestalBg: 'border-butterdeep/60 bg-butterchip' },
    { player: third, place: 3, height: 'h-20', accent: 'border-mint', pedestalBg: 'border-mint/50 bg-mint/25' },
  ];

  return (
    <div className="pt-4 pb-2 px-2">
      <div className="grid grid-cols-3 gap-2 sm:gap-4 items-end max-w-xl mx-auto">
        {slots.map(({ player, place, height, accent, pedestalBg }) => {
          if (!player) {
            return <div key={place} className="h-20" />;
          }
          const isMe = player.uid === currentUid;
          return (
            <div key={player.uid} className="flex flex-col items-center text-center">
              <div className="relative mb-2">
                {place === 1 && (
                  <Crown className="mx-auto mb-1 h-6 w-6 fill-butter text-butterdeep" />
                )}
                <UserAvatar
                  avatarId={player.avatarId}
                  photoURL={player.photoURL}
                  className={`rounded-full border ${accent} ${
                    place === 1 ? 'w-16 h-16 sm:w-20 sm:h-20' : 'w-12 h-12 sm:w-14 sm:h-14'
                  }`}
                />
                <span
                  className={`absolute -bottom-1.5 left-1/2 flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full text-xs font-black ${
                    place === 1
                      ? 'border border-line bg-accent text-charcoal'
                      : 'border border-line bg-card text-ink'
                  }`}
                >
                  {place}
                </span>
              </div>

              <div className="text-xs sm:text-sm font-bold text-ink truncate max-w-full px-1 mt-1">
                {player.nickname}
                {isMe ? ' (Você)' : ''}
              </div>
              <div className="text-[11px] text-muted truncate max-w-full">
                {player.fluumiTitle}
              </div>
              <div className="text-xs font-bold text-butterdeep tabular-nums mt-0.5 mb-2">
                {player.score.toLocaleString('pt-BR')} {scoreLabel}
              </div>

              <div
                className={`w-full ${height} rounded-t-2xl border border-b-0 border-line ${pedestalBg} flex items-center justify-center`}
              >
                <span className="font-display text-2xl sm:text-3xl opacity-70">
                  #{place}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function RankingView({
  profile,
  activities,
  publicLeaderboard,
  groups,
  onCreateGroup,
  onJoinGroup,
  onLeaveGroup,
  onCreateDuel,
  onAcceptDuel,
  onOpenAchievements,
}: RankingViewProps) {
  const [subTab, setSubTab] = useState<RankingTab>(groups.length > 0 ? 'group' : 'global');
  const [scoreMode, setScoreMode] = useState<ScoreMode>('weekly');
  const [selectedGroupId, setSelectedGroupId] = useState<string>(groups[0]?.group.id || '');
  const [copiedCode, setCopiedCode] = useState(false);

  // Modals
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [showJoinGroup, setShowJoinGroup] = useState(false);
  const [inviteInput, setInviteInput] = useState('');
  const [modalLoading, setModalLoading] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Duel modal
  const [showCreateDuel, setShowCreateDuel] = useState(false);
  const [duelGoalType, setDuelGoalType] = useState<GroupDuel['goalType']>('readings');
  const [duelTarget, setDuelTarget] = useState(3);

  const tz = getUserTimezone(profile);
  const currentWeekKey = getIsoWeekKey(new Date(), tz);

  const activeBundle = useMemo(() => {
    return groups.find((g) => g.group.id === selectedGroupId) || groups[0] || null;
  }, [groups, selectedGroupId]);

  const globalPlayers = useMemo<RankedPlayer[]>(() => {
    const map = new Map<string, LeaderboardEntry>();
    publicLeaderboard.forEach((e) => map.set(e.uid, e));
    // Always include current user in view so they see their own position
    const myWeekly = computeEffectiveWeeklyXp(profile, currentWeekKey);
    const list: RankedPlayer[] = Array.from(map.values()).map((e) => ({
      uid: e.uid,
      nickname: e.nickname,
      avatarId: e.avatarId,
      photoURL: e.photoURL,
      fluumiTitle: e.fluumiTitle,
      fluumiLevel: e.fluumiLevel,
      score: scoreMode === 'weekly' ? (e.weekKey === currentWeekKey ? e.weeklyXp : 0) : e.totalXp,
      currentStreak: e.currentStreak,
    }));

    if (!map.has(profile.uid)) {
      list.push({
        uid: profile.uid,
        nickname: getPlayerNickname(profile),
        avatarId: profile.avatarId || 'fluumi_pink',
        photoURL: profile.photoURL,
        fluumiTitle: profile.fluumiTitle || 'Semente',
        fluumiLevel: profile.fluumiLevel || 1,
        score: scoreMode === 'weekly' ? myWeekly : profile.totalXp || 0,
        currentStreak: profile.currentStreak || 0,
      });
    }

    list.sort((a, b) => b.score - a.score || b.fluumiLevel - a.fluumiLevel);
    return list;
  }, [publicLeaderboard, profile, scoreMode, currentWeekKey]);

  const groupPlayers = useMemo<RankedPlayer[]>(() => {
    if (!activeBundle) return [];
    const list: RankedPlayer[] = activeBundle.members.map((m) => ({
      uid: m.uid,
      nickname: m.nickname,
      avatarId: m.avatarId,
      photoURL: m.photoURL,
      fluumiTitle: m.fluumiTitle,
      fluumiLevel: m.fluumiLevel,
      score: scoreMode === 'weekly' ? (m.weekKey === currentWeekKey ? m.weeklyXp : 0) : m.totalXp,
      currentStreak: m.currentStreak,
    }));
    list.sort((a, b) => b.score - a.score || b.fluumiLevel - a.fluumiLevel);
    return list;
  }, [activeBundle, scoreMode, currentWeekKey]);

  const currentList = subTab === 'group' ? groupPlayers : globalPlayers;
  const myIndex = currentList.findIndex((p) => p.uid === profile.uid);
  const myRank = myIndex >= 0 ? myIndex + 1 : null;
  const abovePlayer = myIndex > 0 ? currentList[myIndex - 1] : null;
  const xpAhead =
    abovePlayer && myIndex >= 0
      ? Math.max(1, abovePlayer.score - currentList[myIndex].score + 1)
      : null;

  const weeklyChallengeStats = useMemo(() => {
    const keys = new Set(getWeekDateKeys(currentWeekKey));
    const weekActs = activities.filter((a) => keys.has(a.dateKey));
    return {
      readings: weekActs.reduce((acc, a) => acc + (a.readingsCompleted || 0), 0),
      cards: weekActs.reduce((acc, a) => acc + (a.cardsReviewed || 0), 0),
      conversations: weekActs.reduce((acc, a) => acc + (a.qualifyingConversationDone ? 1 : 0), 0),
      activeDays: weekActs.filter((a) => a.qualifiedForStreak).length,
    };
  }, [activities, currentWeekKey]);

  async function handleCopyInvite(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  }

  async function submitCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    setModalLoading(true);
    setModalError(null);
    try {
      await onCreateGroup(groupName, groupDesc);
      setShowCreateGroup(false);
      setGroupName('');
      setGroupDesc('');
      setSubTab('group');
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erro ao criar grupo.');
    } finally {
      setModalLoading(false);
    }
  }

  async function submitJoinGroup(e: React.FormEvent) {
    e.preventDefault();
    setModalLoading(true);
    setModalError(null);
    try {
      await onJoinGroup(inviteInput);
      setShowJoinGroup(false);
      setInviteInput('');
      setSubTab('group');
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erro ao entrar no grupo.');
    } finally {
      setModalLoading(false);
    }
  }

  async function submitCreateDuel(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBundle) return;
    setModalLoading(true);
    setModalError(null);
    try {
      await onCreateDuel(activeBundle.group.id, duelGoalType, duelTarget, 50);
      setShowCreateDuel(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erro ao criar o desafio.');
    } finally {
      setModalLoading(false);
    }
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl tracking-tight text-ink">
            Sua comunidade
          </h1>
          <p className="text-sm text-muted">
            Uma semana de passinhos de cada vez — sem corrida, só acompanhando quem você gosta.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAchievements}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-card border border-butterdeep/40 hover:border-butterdeep text-butterdeep text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Award className="w-4 h-4" />
          Minhas Medalhas ({profile.unlockedAchievements?.length || 0})
        </button>
      </div>

      {/* Main Segmented Control */}
      <div className="grid grid-cols-3 gap-1.5 p-1 bg-card border border-line rounded-xl max-w-lg">
        {(
          [
            { id: 'group', label: 'Meu grupo' },
            { id: 'global', label: 'Geral' },
            { id: 'challenges', label: 'Desafios' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`min-h-[42px] px-3 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap cursor-pointer ${
              subTab === t.id
                ? 'bg-accent text-charcoal'
                : 'text-muted hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* GROUP OR GLOBAL LEADERBOARD */}
      {(subTab === 'group' || subTab === 'global') && (
        <div className="space-y-5">
          {/* Group Controls / Empty State */}
          {subTab === 'group' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {groups.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2">
                    {groups.map((b) => (
                      <button
                        key={b.group.id}
                        type="button"
                        onClick={() => setSelectedGroupId(b.group.id)}
                        className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                          activeBundle?.group.id === b.group.id
                            ? 'bg-ink/10 border-accentdeep text-ink'
                            : 'bg-card border-line text-muted hover:text-ink'
                        }`}
                      >
                        {b.group.name}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setShowJoinGroup(true);
                    }}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-line bg-card hover:bg-ink/5 text-ink text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-accentdeep" />
                    Entrar com código
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setShowCreateGroup(true);
                    }}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-accent hover:bg-accenthover text-charcoal text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Criar grupo
                  </button>
                </div>
              </div>

              {!activeBundle && (
                <div className="bg-card border border-line rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-6 text-center sm:text-left">
                  <span className="w-28 h-28 rounded-[24px] bg-accentsoft border border-line inline-flex items-end justify-center overflow-hidden shrink-0">
                    <FluumiBlob variant="pink" mood="happy" className="w-24 h-24 translate-y-2" />
                  </span>
                  <div className="space-y-2 flex-1">
                    <div className="text-xs font-bold uppercase tracking-wider text-accentdeep">
                      Um grupinho só seu
                    </div>
                    <h2 className="text-lg font-bold text-ink">
                      Você ainda não está em nenhum grupo
                    </h2>
                    <p className="text-sm text-muted leading-relaxed">
                      "{FLUUMI_QUOTES.emptyRanking}"
                    </p>
                    <div className="pt-2 flex flex-wrap justify-center sm:justify-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => setShowCreateGroup(true)}
                        className="min-h-[44px] px-5 py-2 rounded-full bg-accent hover:bg-accenthover text-charcoal text-sm font-bold cursor-pointer"
                      >
                        Criar meu grupo
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowJoinGroup(true)}
                        className="min-h-[44px] px-5 py-2 rounded-xl border border-line hover:bg-ink/5 text-ink text-sm font-semibold cursor-pointer"
                      >
                        Tenho um código
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeBundle && (
                <div className="bg-card border border-line rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-accentdeep shrink-0" />
                      <h2 className="text-base font-bold text-ink truncate">
                        {activeBundle.group.name}
                      </h2>
                      <span className="text-xs text-muted tabular-nums">
                        · {activeBundle.members.length} membros
                      </span>
                    </div>
                    {activeBundle.group.description && (
                      <p className="text-xs text-muted mt-0.5 truncate">
                        {activeBundle.group.description}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyInvite(activeBundle.group.inviteCode)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl bg-surface border border-accentdeep/40 text-xs font-bold text-butterdeep inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedCode ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-mintdeep" />
                          Copiado: {activeBundle.group.inviteCode}
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Convite: {activeBundle.group.inviteCode}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void onLeaveGroup(activeBundle.group)}
                      title="Sair do grupo"
                      aria-label="Sair do grupo"
                      className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border border-line text-muted hover:text-danger hover:border-danger/40 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Global Privacy Notice */}
          {subTab === 'global' && profile.publicLeaderboardOptIn === false && (
            <div className="p-3.5 rounded-2xl bg-card border border-accentdeep/40 text-xs text-ink/75">
              Seu perfil está oculto do ranking público. Você pode ativar sua participação pública a qualquer momento na aba Perfil.
            </div>
          )}

          {/* Score Mode & Overtake Callout */}
          {(subTab === 'global' || activeBundle) && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex p-1 rounded-xl bg-card border border-line">
                  <button
                    type="button"
                    onClick={() => setScoreMode('weekly')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      scoreMode === 'weekly'
                        ? 'bg-accent/20 font-bold text-accentdeep'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    XP Semanal
                  </button>
                  <button
                    type="button"
                    onClick={() => setScoreMode('total')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      scoreMode === 'total'
                        ? 'bg-accent/20 font-bold text-accentdeep'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    XP Histórico
                  </button>
                </div>

                {myRank !== null && (
                  <div className="text-xs font-semibold text-ink/75 tabular-nums">
                    Sua posição:{' '}
                    <span className="text-butterdeep font-bold">#{myRank}</span> de{' '}
                    {currentList.length}
                  </div>
                )}
              </div>

              {/* Gentle overtake nudge from the Fluumi */}
              {xpAhead !== null && abovePlayer && (
                <div className="p-3.5 rounded-2xl bg-card border border-accentdeep/40 flex items-center gap-3">
                  <span className="w-10 h-10 rounded-xl bg-accentsoft border border-line inline-flex items-center justify-center shrink-0">
                    <FluumiBlob variant="pink" className="h-[72%] w-[72%]" />
                  </span>
                  <p className="text-xs sm:text-sm font-medium text-ink">
                    {FLUUMI_QUOTES.overtakePrompt(abovePlayer.nickname, xpAhead)}
                  </p>
                </div>
              )}

              {/* Podium */}
              {currentList.length > 0 && (
                <div className="bg-card border border-line rounded-3xl p-4 sm:p-6">
                  <PodiumStage
                    players={currentList}
                    currentUid={profile.uid}
                    scoreLabel="XP"
                  />

                  {/* Full List */}
                  <div className="mt-4 divide-y divide-line border-t border-line">
                    {currentList.map((player, idx) => {
                      const pos = idx + 1;
                      const isMe = player.uid === profile.uid;
                      return (
                        <div
                          key={player.uid}
                          className={`py-3 px-3 rounded-xl flex items-center justify-between gap-3 ${
                            isMe ? 'bg-accent/15 border border-accentdeep/40 my-1' : ''
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-6 text-center text-sm font-bold tabular-nums shrink-0 ${
                                pos === 1
                                  ? 'text-butterdeep'
                                  : pos <= 3
                                  ? 'text-butterdeep'
                                  : 'text-muted'
                              }`}
                            >
                              {pos}
                            </span>
                            <UserAvatar
                              avatarId={player.avatarId}
                              photoURL={player.photoURL}
                              className="w-9 h-9 rounded-full border border-line shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-ink truncate">
                                {player.nickname}
                                {isMe ? ' (Você)' : ''}
                              </div>
                              <div className="text-[11px] text-muted flex items-center gap-2">
                                <span className="truncate">{player.fluumiTitle}</span>
                                {player.currentStreak > 0 && (
                                  <span className="inline-flex items-center gap-0.5 text-accentdeep tabular-nums shrink-0">
                                    <Flame className="w-3 h-3 fill-current" />
                                    {player.currentStreak}d
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="text-sm font-bold text-ink tabular-nums shrink-0">
                            {player.score.toLocaleString('pt-BR')}{' '}
                            <span className="text-xs text-muted">XP</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Group recent events feed */}
              {subTab === 'group' && activeBundle && activeBundle.events.length > 0 && (
                <section className="space-y-2.5">
                  <h3 className="text-sm font-bold text-ink/75 uppercase tracking-wider">
                    Movimentações do grupo
                  </h3>
                  <div className="bg-card border border-line rounded-2xl divide-y divide-line">
                    {activeBundle.events.slice(0, 8).map((ev) => (
                      <div key={ev.id} className="px-4 py-3 flex items-center gap-3 text-xs">
                        <Swords
                          className={`w-4 h-4 shrink-0 ${
                            ev.type === 'passed'
                              ? 'text-accentdeep'
                              : ev.type === 'duel_won'
                              ? 'text-butterdeep'
                              : 'text-muted'
                          }`}
                        />
                        <span className="text-ink">{ev.message}</span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {/* CHALLENGES & DUELS TAB */}
      {subTab === 'challenges' && (
        <div className="space-y-8">
          {/* Weekly Challenges */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl tracking-tight text-ink">
Desafios da semana
              </h2>
              <span className="text-xs font-semibold text-muted tabular-nums">
                {currentWeekKey}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {WEEKLY_CHALLENGES.map((ch) => {
                const progress = Math.min(ch.target, weeklyChallengeStats[ch.metric]);
                const pct = Math.min(100, Math.round((progress / ch.target) * 100));
                const done = progress >= ch.target;

                return (
                  <div
                    key={ch.id}
                    className={`p-5 rounded-2xl border space-y-3 ${
                      done
                        ? 'bg-card border-butterdeep/60'
                        : 'bg-card border-line'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <h3 className="text-sm font-bold text-ink">{ch.title}</h3>
                        <p className="text-xs text-muted">{ch.description}</p>
                      </div>
                      <span
                        className={`text-xs font-bold tabular-nums px-2 py-1 rounded-lg shrink-0 ${
                          done
                            ? 'bg-butterchip text-butterdeep'
                            : 'bg-accent/20 text-butterdeep'
                        }`}
                      >
                        +{ch.xpReward} XP
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="flex-1 h-2 rounded-full bg-ink/10 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            done ? 'bg-butter' : 'bg-accent'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-xs font-bold text-ink/75 tabular-nums">
                        {progress}/{ch.target}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 1v1 Group Duels */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl tracking-tight text-ink">
                  Desafios em dupla
                </h2>
                <p className="text-xs text-muted">
                  Combine um desafio com alguém do grupo nesta semana — quem concluir primeiro leva o bônus.
                </p>
              </div>
              {activeBundle && (
                <button
                  type="button"
                  onClick={() => {
                    setModalError(null);
                    setShowCreateDuel(true);
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-full bg-accent hover:bg-accenthover text-charcoal text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Swords className="w-4 h-4" />
                  Criar desafio
                </button>
              )}
            </div>

            {!activeBundle ? (
              <div className="p-6 rounded-2xl bg-card border border-line text-center space-y-2">
                <Trophy className="w-7 h-7 text-accentdeep mx-auto" />
                <p className="text-sm font-semibold text-ink">
                  Entre ou crie um grupo para fazer desafios em dupla
                </p>
                <p className="text-xs text-muted">
                  Os desafios da semana ficam visíveis para os membros do seu grupo.
                </p>
              </div>
            ) : activeBundle.duels.length === 0 ? (
              <div className="p-6 rounded-2xl bg-card border border-line text-center space-y-2">
                <Swords className="w-7 h-7 text-accentdeep mx-auto" />
                <p className="text-sm font-semibold text-ink">
                  Nenhum desafio aberto em {activeBundle.group.name}
                </p>
                <p className="text-xs text-muted">
                  Crie um desafio e veja quem completa primeiro nesta semana!
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {activeBundle.duels.map((duel) => {
                  const canAccept =
                    duel.status === 'open' && duel.creatorId !== profile.uid;
                  return (
                    <div
                      key={duel.id}
                      className="p-4 sm:p-5 rounded-2xl bg-card border border-line space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Swords className="w-4 h-4 text-accentdeep" />
                          <span className="text-sm font-bold text-ink">
                            Meta: {duel.goalTarget} {DUEL_TYPE_LABELS[duel.goalType]}
                          </span>
                          <span className="text-xs text-muted">
                            · {duel.weekKey}
                          </span>
                        </div>
                        <span className="text-xs font-bold text-butterdeep tabular-nums">
                          Prêmio: +{duel.rewardXp} XP
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-surface border border-line flex items-center justify-between">
                          <span className="font-semibold text-ink">{duel.creatorName}</span>
                          <span className="font-bold text-accentdeep tabular-nums">
                            {duel.creatorProgress}/{duel.goalTarget}
                          </span>
                        </div>
                        <div className="p-3 rounded-xl bg-surface border border-line flex items-center justify-between">
                          {duel.opponentName ? (
                            <>
                              <span className="font-semibold text-ink">
                                {duel.opponentName}
                              </span>
                              <span className="font-bold text-butterdeep tabular-nums">
                                {duel.opponentProgress}/{duel.goalTarget}
                              </span>
                            </>
                          ) : (
                            <span className="text-muted">Aguardando desafiante...</span>
                          )}
                        </div>
                      </div>

                      {duel.status === 'completed' && duel.winnerId && (
                        <div className="text-xs font-bold text-butterdeep flex items-center gap-1.5">
                          <Crown className="w-4 h-4" />
                          Vencedor:{' '}
                          {duel.winnerId === duel.creatorId
                            ? duel.creatorName
                            : duel.opponentName}
                        </div>
                      )}

                      {canAccept && (
                        <button
                          type="button"
                          onClick={() => void onAcceptDuel(activeBundle.group.id, duel.id)}
                          className="min-h-[40px] px-4 py-1.5 rounded-full bg-accent hover:bg-accenthover text-charcoal text-xs font-bold cursor-pointer"
                        >
                          Aceitar o desafio
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* CREATE GROUP MODAL */}
      {showCreateGroup && (
        <div
          className="fixed inset-0 z-50 bg-charcoal/60  flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowCreateGroup(false)}
        >
          <form
            onSubmit={(e) => void submitCreateGroup(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-card border-t sm:border border-line rounded-t-3xl sm:rounded-3xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl text-ink">Criar um grupinho</h2>
              <button
                type="button"
                onClick={() => setShowCreateGroup(false)}
                className="text-muted hover:text-ink p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">
                  Nome do grupo *
                </label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Ex.: Amigos do café, Família, Time do trabalho"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface border border-line text-sm text-ink focus:outline-none focus:border-accentdeep"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">
                  Descrição curta (opcional)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                  placeholder="Quem ficar em último paga o café!"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface border border-line text-sm text-ink focus:outline-none focus:border-accentdeep"
                />
              </div>
            </div>
            {modalError && <p className="text-xs text-danger">{modalError}</p>}
            <button
              type="submit"
              disabled={modalLoading}
              className="w-full min-h-[46px] rounded-full bg-accent hover:bg-accenthover text-charcoal text-sm font-bold disabled:opacity-60 cursor-pointer"
            >
              {modalLoading ? 'Criando seu grupo…' : 'Criar grupo e gerar código'}
            </button>
          </form>
        </div>
      )}

      {/* JOIN GROUP MODAL */}
      {showJoinGroup && (
        <div
          className="fixed inset-0 z-50 bg-charcoal/60  flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowJoinGroup(false)}
        >
          <form
            onSubmit={(e) => void submitJoinGroup(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-card border-t sm:border border-line rounded-t-3xl sm:rounded-3xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl text-ink">Entrar em um grupo</h2>
              <button
                type="button"
                onClick={() => setShowJoinGroup(false)}
                className="text-muted hover:text-ink p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-muted mb-1">
                Código de convite (6 letras/números)
              </label>
              <input
                type="text"
                required
                maxLength={12}
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value.toUpperCase())}
                placeholder="EX: K9P2XM"
                className="w-full min-h-[48px] px-4 py-2 rounded-xl bg-surface border border-line text-base uppercase tracking-widest text-ink focus:outline-none focus:border-accentdeep"
              />
            </div>
            {modalError && <p className="text-xs text-danger">{modalError}</p>}
            <button
              type="submit"
              disabled={modalLoading}
              className="w-full min-h-[46px] rounded-full bg-accent hover:bg-accenthover text-charcoal text-sm font-bold disabled:opacity-60 cursor-pointer"
            >
              {modalLoading ? 'Entrando...' : 'Entrar no grupo'}
            </button>
          </form>
        </div>
      )}

      {/* CREATE DUEL MODAL */}
      {showCreateDuel && activeBundle && (
        <div
          className="fixed inset-0 z-50 bg-charcoal/60  flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowCreateDuel(false)}
        >
          <form
            onSubmit={(e) => void submitCreateDuel(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-card border-t sm:border border-line rounded-t-3xl sm:rounded-3xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl text-ink">Novo desafio em dupla</h2>
              <button
                type="button"
                onClick={() => setShowCreateDuel(false)}
                className="text-muted hover:text-ink p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-muted mb-1.5">
                  Tipo de desafio
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'readings', label: 'Historinhas', defaultTarget: 3 },
                      { id: 'cards', label: 'Palavras revisadas', defaultTarget: 25 },
                      { id: 'conversations', label: 'Conversas', defaultTarget: 2 },
                      { id: 'xp', label: 'XP na semana', defaultTarget: 150 },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setDuelGoalType(opt.id);
                        setDuelTarget(opt.defaultTarget);
                      }}
                      className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                        duelGoalType === opt.id
                          ? 'bg-accent/20 border-accentdeep text-butterdeep'
                          : 'bg-surface border-line text-ink/75'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-muted mb-1">
                  Meta semanal para vencer
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={duelTarget}
                  onChange={(e) => setDuelTarget(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-surface border border-line text-sm text-ink tabular-nums focus:outline-none focus:border-accentdeep"
                />
              </div>
            </div>

            {modalError && <p className="text-xs text-danger">{modalError}</p>}

            <button
              type="submit"
              disabled={modalLoading}
              className="w-full min-h-[46px] rounded-full bg-accent hover:bg-accenthover text-charcoal text-sm font-bold disabled:opacity-60 cursor-pointer"
            >
              {modalLoading ? 'Publicando...' : 'Criar desafio (+50 XP para quem concluir)'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
