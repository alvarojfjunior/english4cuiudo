import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Bell,
  BookOpen,
  Flame,
  Home,
  Layers,
  Loader2,
  Mic,
  Moon,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { AchievementsView } from './components/AchievementsView';
import { DeckView } from './components/DeckView';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  CelebrationModal,
  NotificationsDrawer,
  XpToastBanner,
} from './components/GamificationOverlays';
import { HomeView } from './components/HomeView';
import { LoginScreen } from './components/LoginScreen';
import { OnboardingScreen } from './components/OnboardingScreen';
import { ProfileView } from './components/ProfileView';
import { RankingView } from './components/RankingView';
import { ReadingView } from './components/ReadingView';
import { StreakModal } from './components/StreakModal';
import { VoiceCallView } from './components/VoiceCallView';
import {
  auth,
  completeRedirectSignIn,
  createCard,
  createConversation,
  createLesson,
  createUserProfile,
  deleteAllUserData,
  deleteCard,
  deleteLesson,
  getGoogleSignInErrorMessage,
  getUserProfile,
  listCards,
  listConversations,
  listLessons,
  recordCardFsrsReview,
  signOutUser,
  updateCardContent,
  updateLessonProgress,
  updateUserPreferences,
  updateUserProgress,
} from './lib/firebase';
import { isCardDue, type scheduleVocabCard } from './lib/fsrs';
import { resolveTutorSpeed } from './lib/tutorVoice';
import {
  DEFAULT_NOTIFICATION_PREFS,
  getDateKeyInTz,
  getIsoWeekKey,
  getPlayerNickname,
  getUserTimezone,
} from './lib/gamification';
import { FluumiBlob, FluumiWordmark, UserAvatar } from './components/FluumiBlob';
import {
  acceptGroupDuel,
  createCompetitionGroup,
  createGroupDuel,
  fetchGroupBundle,
  joinGroupByInviteCode,
  leaveCompetitionGroup,
  loadGamificationWorkspace,
  markAllNotificationsRead,
  markNotificationRead,
  processLearningActivity,
  syncActiveGroupDuels,
  syncPublicLeaderboardAndGroups,
  type GroupBundle,
  type LearningActionResult,
} from './lib/gamificationService';
import { soundEngine } from './lib/sound';
import type {
  AchievementRecord,
  AppNotification,
  AppTab,
  CefrLevel,
  CompetitionGroup,
  ConversationSession,
  DailyActivity,
  GroupDuel,
  LeaderboardEntry,
  Lesson,
  NotificationPrefs,
  ThemePreference,
  TutorVoice,
  UserLevelChoice,
  UserProfile,
  VocabCard,
  XpEvent,
  XpRewardToast,
} from './types';

function playRewardSound(toast: XpRewardToast | null) {
  if (!toast) return;
  if (toast.leveledUpTo) {
    soundEngine.play('levelUp');
  } else if (toast.passedNames && toast.passedNames.length > 0) {
    soundEngine.play('passed');
  } else if (toast.streakUpdatedTo) {
    soundEngine.play('streak');
  } else if (toast.unlockedAchievements && toast.unlockedAchievements.length > 0) {
    soundEngine.play('achievement');
  } else if (toast.amount > 0) {
    soundEngine.play('xp');
  }
}

function AppContent() {
  const [authReady, setAuthReady] = useState(false);
  const [redirectError, setRedirectError] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [cards, setCards] = useState<VocabCard[]>([]);
  const [conversations, setConversations] = useState<ConversationSession[]>([]);

  // Gamification state
  const [activities, setActivities] = useState<DailyActivity[]>([]);
  const [xpEvents, setXpEvents] = useState<XpEvent[]>([]);
  const [achievements, setAchievements] = useState<AchievementRecord[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [publicLeaderboard, setPublicLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [groups, setGroups] = useState<GroupBundle[]>([]);

  // Overlays & modals
  const [activeToast, setActiveToast] = useState<XpRewardToast | null>(null);
  const [celebrationToast, setCelebrationToast] = useState<XpRewardToast | null>(null);
  const [streakModalOpen, setStreakModalOpen] = useState(false);
  const [achievementsOpen, setAchievementsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  // Navigation & cross-tab context state
  const [tab, setTab] = useState<AppTab>('home');
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [suggestedTopic, setSuggestedTopic] = useState<string | undefined>(undefined);
  const [deckSubMode, setDeckSubMode] = useState<'spaced' | 'general' | 'manage'>('spaced');
  const [voicePresetLesson, setVoicePresetLesson] = useState<Lesson | null>(null);
  const [voiceAutoStartMode, setVoiceAutoStartMode] = useState<'lesson' | 'free' | null>(null);

  if (fatalError) {
    throw fatalError;
  }

  // Theme: profile preference wins; 'system' follows the OS. The light palette
  // is applied via CSS overrides in index.css (html.light).
  useEffect(() => {
    const root = document.documentElement;
    if (!profile) {
      root.classList.remove('dark');
      root.classList.add('light');
      return;
    }
    const prefersLight =
      window.matchMedia?.('(prefers-color-scheme: light)').matches ?? false;
    const effectiveLight =
      profile.theme === 'light' || (profile.theme === 'system' && prefersLight);
    root.classList.toggle('light', effectiveLight);
    root.classList.toggle('dark', !effectiveLight);
  }, [profile?.theme]);

  // Sync audio preferences
  useEffect(() => {
    if (!profile) return;
    soundEngine.configure({
      enabled: profile.soundEnabled ?? true,
      volume: profile.soundVolume ?? 0.6,
    });
  }, [profile?.soundEnabled, profile?.soundVolume]);

  // Auto-dismiss small XP toast banner
  useEffect(() => {
    if (!activeToast) return;
    const id = window.setTimeout(() => {
      setActiveToast(null);
    }, 3000);
    return () => window.clearTimeout(id);
  }, [activeToast]);

  const loadUserWorkspace = useCallback(async (user: User) => {
    setDataLoading(true);
    try {
      let existing = await getUserProfile(user.uid);
      if (!existing) {
        const tz = getUserTimezone();
        const fresh: Omit<UserProfile, 'createdAt' | 'updatedAt'> = {
          uid: user.uid,
          displayName: user.displayName || 'Você',
          nickname: (user.displayName || 'Você').split(' ')[0].slice(0, 60),
          avatarId: 'fluumi_pink',
          email: user.email || '',
          photoURL: user.photoURL || undefined,
          level: 'B1',
          interests: [],
          objectives: [],
          onboardingCompleted: false,
          preferredVoice: 'longanlufeng',
          tutorSpeed: 0.95,
          theme: 'light',
          totalReadingsCompleted: 0,
          totalConversations: 0,
          totalCardsReviewed: 0,
          totalXp: 0,
          weeklyXp: 0,
          weekKey: getIsoWeekKey(new Date(), tz),
          fluumiLevel: 1,
          fluumiTitle: 'Semente',
          currentStreak: 0,
          longestStreak: 0,
          timezone: tz,
          overtakeCount: 0,
          podiumCount: 0,
          unlockedAchievements: [],
          soundEnabled: true,
          soundVolume: 0.6,
          notificationPrefs: DEFAULT_NOTIFICATION_PREFS,
          publicLeaderboardOptIn: true,
          activeGroupIds: [],
        };
        await createUserProfile(fresh);
        existing = { ...fresh };
      }

      const [userLessons, userCards, userConvs, gamification] = await Promise.all([
        listLessons(user.uid),
        listCards(user.uid),
        listConversations(user.uid),
        loadGamificationWorkspace(existing),
      ]);

      setProfile(gamification.profile);
      setLessons(userLessons);
      setCards(userCards);
      setConversations(userConvs);
      setActivities(gamification.activities);
      setXpEvents(gamification.xpEvents);
      setAchievements(gamification.achievements);
      setNotifications(gamification.notifications);
      setPublicLeaderboard(gamification.publicLeaderboard);
      setGroups(gamification.groups);
    } catch (err) {
      setFatalError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setDataLoading(false);
    }
  }, []);

  // Conclui o login quando volta do fluxo redirect (fallback de popup bloqueado)
  useEffect(() => {
    void completeRedirectSignIn().catch((err) => {
      setRedirectError(getGoogleSignInErrorMessage(err));
    });
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        void loadUserWorkspace(user);
      } else {
        setProfile(null);
        setLessons([]);
        setCards([]);
        setConversations([]);
        setActivities([]);
        setXpEvents([]);
        setAchievements([]);
        setNotifications([]);
        setPublicLeaderboard([]);
        setGroups([]);
      }
    });
    return unsub;
  }, [loadUserWorkspace]);

  const dueCount = useMemo(() => cards.filter((c) => isCardDue(c)).length, [cards]);
  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const todayCardXp = useMemo(() => {
    if (!profile) return 0;
    const todayKey = getDateKeyInTz(new Date(), getUserTimezone(profile));
    return activities.find((a) => a.dateKey === todayKey)?.cardXpEarned || 0;
  }, [activities, profile]);

  function applyGamificationResult(result: LearningActionResult) {
    setProfile(result.updatedProfile);
    setActivities((prev) => {
      const filtered = prev.filter((a) => a.dateKey !== result.updatedActivity.dateKey);
      return [result.updatedActivity, ...filtered];
    });
    if (result.newXpEvents.length > 0) {
      setXpEvents((prev) => [...result.newXpEvents, ...prev].slice(0, 60));
    }
    if (result.newAchievements.length > 0) {
      setAchievements((prev) => [...result.newAchievements, ...prev]);
    }
    if (result.newNotifications.length > 0) {
      setNotifications((prev) => [...result.newNotifications, ...prev].slice(0, 50));
    }
    if (result.toast) {
      playRewardSound(result.toast);
      if (result.toast.amount > 0) {
        setActiveToast(result.toast);
      }
      if (
        result.toast.leveledUpTo ||
        (result.toast.passedNames && result.toast.passedNames.length > 0) ||
        (result.toast.unlockedAchievements && result.toast.unlockedAchievements.length > 0) ||
        result.toast.streakUpdatedTo !== undefined
      ) {
        setCelebrationToast(result.toast);
      }
    }

    // Sync active group duels in background
    if (groups.length > 0) {
      const nextActs = [
        result.updatedActivity,
        ...activities.filter((a) => a.dateKey !== result.updatedActivity.dateKey),
      ];
      void syncActiveGroupDuels(result.updatedProfile, nextActs, groups).then(async ({ bonusXpEarned }) => {
        if (bonusXpEarned > 0) {
          soundEngine.play('challenge');
          const refreshed = await loadGamificationWorkspace(result.updatedProfile);
          setProfile(refreshed.profile);
          setGroups(refreshed.groups);
          setPublicLeaderboard(refreshed.publicLeaderboard);
          setActiveToast({
            id: `dl_${Date.now()}`,
            amount: bonusXpEarned,
            reason: 'Desafio em dupla concluído!',
          });
        }
      });
    }
  }

  async function handleCompleteOnboarding(data: {
    nickname: string;
    level: UserLevelChoice;
    interests: string[];
    objectives: string[];
    customObjective?: string;
    preferredVoice: TutorVoice;
    tutorSpeed?: number;
  }) {
    if (!firebaseUser || !profile) return;
    await updateUserPreferences(firebaseUser.uid, {
      ...data,
      onboardingCompleted: true,
    });
    const updated = {
      ...profile,
      ...data,
      onboardingCompleted: true,
    };
    setProfile(updated);
    void syncPublicLeaderboardAndGroups(updated);
  }

  async function handleCreateLesson(data: {
    title: string;
    topic: string;
    level: CefrLevel;
    estimatedMinutes: number;
    paragraphs: string[];
    vocabularyHighlights: string[];
  }) {
    if (!firebaseUser || !profile) throw new Error('Usuário não autenticado.');
    const created = await createLesson(firebaseUser.uid, data);
    setLessons((prev) => [created, ...prev]);
    setProfile({ ...profile, lastLessonId: created.id });
    void updateUserProgress(firebaseUser.uid, { lastLessonId: created.id });
    return created;
  }

  async function handleUpdateLessonProgress(
    lessonId: string,
    updates: Partial<Pick<Lesson, 'readingCompleted' | 'vocabPracticed' | 'conversationCompleted'>>
  ) {
    if (!firebaseUser || !profile) return;
    const prevLesson = lessons.find((l) => l.id === lessonId);
    await updateLessonProgress(firebaseUser.uid, lessonId, updates);
    setLessons((prev) =>
      prev.map((l) => (l.id === lessonId ? { ...l, ...updates } : l))
    );

    if (updates.readingCompleted && prevLesson && !prevLesson.readingCompleted) {
      const nextTotal = profile.totalReadingsCompleted + 1;
      const baseUpdated = { ...profile, totalReadingsCompleted: nextTotal, lastLessonId: lessonId };
      setProfile(baseUpdated);
      await updateUserProgress(firebaseUser.uid, {
        totalReadingsCompleted: nextTotal,
        lastLessonId: lessonId,
      });

      const res = await processLearningActivity({
        profile: baseUpdated,
        activities,
        publicLeaderboard,
        groups,
        action: { type: 'reading', lessonId, lessonTitle: prevLesson.title },
      });
      applyGamificationResult(res);
    }
  }

  async function handleDeleteLesson(lessonId: string) {
    if (!firebaseUser) return;
    await deleteLesson(firebaseUser.uid, lessonId);
    setLessons((prev) => prev.filter((l) => l.id !== lessonId));
    if (activeLessonId === lessonId) {
      setActiveLessonId(null);
    }
  }

  async function handleAddCard(
    cardPayload: Omit<VocabCard, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
  ) {
    if (!firebaseUser) throw new Error('Usuário não autenticado.');
    const created = await createCard(firebaseUser.uid, cardPayload);
    setCards((prev) => [created, ...prev]);
    return created;
  }

  async function handleUpdateCardContent(
    cardId: string,
    updates: Partial<
      Pick<
        VocabCard,
        | 'term'
        | 'normalizedTerm'
        | 'translation'
        | 'contextMeaning'
        | 'example'
        | 'pronunciation'
        | 'partOfSpeech'
        | 'isHardFlag'
      >
    >
  ) {
    if (!firebaseUser) return;
    await updateCardContent(firebaseUser.uid, cardId, updates);
    setCards((prev) => prev.map((c) => (c.id === cardId ? { ...c, ...updates } : c)));
  }

  async function handleReviewCard(
    cardId: string,
    nextFsrs: ReturnType<typeof scheduleVocabCard>['nextFsrs'],
    reviewLog: ReturnType<typeof scheduleVocabCard>['reviewLog']
  ) {
    if (!firebaseUser || !profile) return;
    await recordCardFsrsReview(firebaseUser.uid, cardId, nextFsrs, reviewLog);
    setCards((prev) =>
      prev.map((c) => (c.id === cardId ? { ...c, ...nextFsrs } : c))
    );
    const nextReviewed = profile.totalCardsReviewed + 1;
    const baseUpdated = { ...profile, totalCardsReviewed: nextReviewed };
    setProfile(baseUpdated);
    await updateUserProgress(firebaseUser.uid, { totalCardsReviewed: nextReviewed });

    const reviewedCard = cards.find((c) => c.id === cardId);
    if (reviewedCard?.sourceLessonId) {
      const targetLesson = lessons.find((l) => l.id === reviewedCard.sourceLessonId);
      if (targetLesson && !targetLesson.vocabPracticed) {
        void handleUpdateLessonProgress(targetLesson.id, { vocabPracticed: true });
      }
    }

    const res = await processLearningActivity({
      profile: baseUpdated,
      activities,
      publicLeaderboard,
      groups,
      action: {
        type: 'card_review',
        cardId,
        cardTerm: reviewedCard?.term || 'Vocabulário',
      },
    });
    applyGamificationResult(res);
  }

  async function handleDeleteCard(cardId: string) {
    if (!firebaseUser) return;
    await deleteCard(firebaseUser.uid, cardId);
    setCards((prev) => prev.filter((c) => c.id !== cardId));
  }

  async function handleSaveConversation(
    data: Omit<ConversationSession, 'id' | 'userId' | 'createdAt'>,
    estimatedCefrLevel?: CefrLevel,
    meta?: { userTurns: number; eligibleForXp: boolean }
  ) {
    if (!firebaseUser || !profile) throw new Error('Usuário não autenticado.');
    const created = await createConversation(firebaseUser.uid, data);
    setConversations((prev) => [created, ...prev]);

    const nextTotal = profile.totalConversations + 1;
    const progressPatch: Parameters<typeof updateUserProgress>[1] = {
      totalConversations: nextTotal,
    };
    if (estimatedCefrLevel && profile.level === 'unknown') {
      progressPatch.estimatedLevel = estimatedCefrLevel;
    }
    const baseUpdated: UserProfile = {
      ...profile,
      totalConversations: nextTotal,
      estimatedLevel: progressPatch.estimatedLevel || profile.estimatedLevel,
    };
    setProfile(baseUpdated);
    await updateUserProgress(firebaseUser.uid, progressPatch);

    if (data.mode === 'lesson' && data.lessonId) {
      void handleUpdateLessonProgress(data.lessonId, { conversationCompleted: true });
    }

    const userTurns =
      meta?.userTurns ?? data.transcript.filter((t) => t.role === 'user').length;
    const res = await processLearningActivity({
      profile: baseUpdated,
      activities,
      publicLeaderboard,
      groups,
      action: {
        type: 'conversation',
        conversationId: created.id,
        durationSeconds: data.durationSeconds,
        userTurns,
      },
    });
    applyGamificationResult(res);

    return created;
  }

  async function handleUpdateProfilePreferences(updates: {
    displayName?: string;
    nickname?: string;
    avatarId?: string;
    level?: UserLevelChoice;
    interests?: string[];
    objectives?: string[];
    customObjective?: string;
    preferredVoice?: TutorVoice;
    tutorSpeed?: number;
    theme?: ThemePreference;
    soundEnabled?: boolean;
    soundVolume?: number;
    notificationPrefs?: NotificationPrefs;
    publicLeaderboardOptIn?: boolean;
  }) {
    if (!firebaseUser || !profile) return;
    await updateUserPreferences(firebaseUser.uid, updates);
    const updated = { ...profile, ...updates };
    setProfile(updated);
    await syncPublicLeaderboardAndGroups(updated);
    const refreshed = await loadGamificationWorkspace(updated);
    setPublicLeaderboard(refreshed.publicLeaderboard);
    setGroups(refreshed.groups);
  }

  async function handleCreateGroup(name: string, description: string) {
    if (!profile) return;
    const { bundle, updatedGroupIds } = await createCompetitionGroup(profile, name, description);
    setProfile({ ...profile, activeGroupIds: updatedGroupIds });
    setGroups((prev) => [bundle, ...prev]);
    soundEngine.play('challenge');
  }

  async function handleJoinGroup(inviteCode: string) {
    if (!profile) return;
    const { bundle, updatedGroupIds } = await joinGroupByInviteCode(profile, inviteCode);
    setProfile({ ...profile, activeGroupIds: updatedGroupIds });
    setGroups((prev) => {
      const rest = prev.filter((g) => g.group.id !== bundle.group.id);
      return [bundle, ...rest];
    });
    soundEngine.play('challenge');
  }

  async function handleLeaveGroup(group: CompetitionGroup) {
    if (!profile) return;
    const updatedGroupIds = await leaveCompetitionGroup(profile, group);
    setProfile({ ...profile, activeGroupIds: updatedGroupIds });
    setGroups((prev) => prev.filter((g) => g.group.id !== group.id));
  }

  async function handleCreateDuel(
    groupId: string,
    goalType: GroupDuel['goalType'],
    goalTarget: number,
    rewardXp: number
  ) {
    if (!profile) return;
    await createGroupDuel(groupId, profile, goalType, goalTarget, rewardXp);
    const updatedBundle = await fetchGroupBundle(groupId);
    if (updatedBundle) {
      setGroups((prev) => prev.map((g) => (g.group.id === groupId ? updatedBundle : g)));
    }
    soundEngine.play('challenge');
  }

  async function handleAcceptDuel(groupId: string, duelId: string) {
    if (!profile) return;
    await acceptGroupDuel(groupId, duelId, profile);
    const updatedBundle = await fetchGroupBundle(groupId);
    if (updatedBundle) {
      setGroups((prev) => prev.map((g) => (g.group.id === groupId ? updatedBundle : g)));
    }
    soundEngine.play('challenge');
  }

  function handleExportData() {
    const bundle = {
      exportedAt: new Date().toISOString(),
      profile,
      lessons,
      cards,
      conversations,
      xpEvents,
      achievements,
      activities,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fluumi-dados-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleDeleteAccountData() {
    if (!firebaseUser) return;
    await deleteAllUserData(firebaseUser.uid);
    await signOutUser();
  }

  if (!authReady || (firebaseUser && dataLoading && !profile)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0B0B0B] text-zinc-300">
        <div className="flex flex-col items-center gap-3">
          <span className="w-20 h-20 rounded-[24px] bg-[#FF8FC7] border-2 border-[#16130F] inline-flex items-end justify-center overflow-hidden">
            <FluumiBlob variant="pink" className="w-16 h-16 translate-y-1.5" />
          </span>
          <div className="flex items-center gap-2 text-sm font-medium">
            <Loader2 className="w-4 h-4 animate-spin text-[#FF8A00]" />
            <span>Preparando o seu cantinho com o Fluumi…</span>
          </div>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <LoginScreen initialError={redirectError} />;
  }

  if (!profile.onboardingCompleted) {
    return (
      <OnboardingScreen
        userName={profile.displayName}
        onComplete={handleCompleteOnboarding}
      />
    );
  }

  const desktopNavItems: { id: AppTab; label: string }[] = [
    { id: 'home', label: 'Início' },
    { id: 'readings', label: 'Histórias' },
    { id: 'deck', label: dueCount > 0 ? `Palavras (${dueCount})` : 'Palavras' },
    { id: 'ranking', label: 'Comunidade' },
    { id: 'voice', label: 'Falar' },
  ];

  const mobileNavItems: { id: AppTab; label: string; icon: typeof Home }[] = [
    { id: 'home', label: 'Início', icon: Home },
    { id: 'readings', label: 'Histórias', icon: BookOpen },
    { id: 'deck', label: 'Palavras', icon: Layers },
    { id: 'voice', label: 'Falar', icon: Mic },
    { id: 'profile', label: 'Perfil', icon: UserIcon },
  ];

  return (
    <div className="min-h-screen bg-[#0B0B0B] text-white flex flex-col">
      {/* 3-Zone Top Navigation */}
      <header className="sticky top-0 z-30 h-14 bg-[#0B0B0B]/95 backdrop-blur-md border-b border-white/10">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => {
              setTab('home');
              setActiveLessonId(null);
            }}
            className="flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="w-8 h-8 rounded-xl bg-[#FF8FC7] border-2 border-[#16130F] inline-flex items-center justify-center shrink-0">
              <FluumiBlob variant="pink" className="h-[72%] w-[72%]" />
            </span>
            <FluumiWordmark className="text-[22px] text-white sm:text-2xl" />
          </button>

          {/* Desktop nav links */}
          <nav className="hidden md:flex items-center gap-1.5 text-sm font-semibold">
            {desktopNavItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    if (item.id !== 'voice') {
                      setVoicePresetLesson(null);
                      setVoiceAutoStartMode(null);
                    }
                  }}
                  className={`whitespace-nowrap shrink-0 rounded-full px-3 py-1.5 transition-colors cursor-pointer ${
                    active
                      ? 'border border-[#FF8A00]/40 bg-[#FF8A00]/12 font-bold text-[#FF8A00]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right Action Cluster */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const nextTheme: ThemePreference =
                  profile.theme === 'light' ? 'dark' : 'light';
                setProfile({ ...profile, theme: nextTheme });
                if (firebaseUser) void updateUserPreferences(firebaseUser.uid, { theme: nextTheme });
              }}
              aria-label={profile.theme === 'light' ? 'Usar tema escuro' : 'Usar tema claro'}
              title={profile.theme === 'light' ? 'Tema escuro' : 'Tema claro'}
              className="hidden min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-zinc-300 hover:text-white hover:bg-white/5 cursor-pointer sm:inline-flex"
            >
              {profile.theme === 'light' ? (
                <Moon className="w-[18px] h-[18px]" />
              ) : (
                <Sun className="w-[18px] h-[18px]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setStreakModalOpen(true)}
              className="min-h-[36px] px-2.5 py-1 rounded-xl bg-[#1A1A1D] border border-white/10 hover:border-[#FF8A00]/50 text-xs font-bold text-white inline-flex items-center gap-1 tabular-nums cursor-pointer"
              title="Ver seu ritmo"
            >
              <Flame className="w-3.5 h-3.5 text-[#FF8A00] fill-current" />
              {profile.currentStreak || 0}
            </button>

            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              aria-label="Abrir notificações"
              className="relative min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-zinc-300 hover:text-white hover:bg-white/5 cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#FF8A00]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setTab('profile')}
              aria-label="Abrir seu perfil"
              className={`hidden md:inline-flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-xl border transition-colors cursor-pointer ${
                tab === 'profile'
                  ? 'border-[#FF8A00] bg-[#FF8A00]/15'
                  : 'border-white/10 bg-[#1A1A1D] hover:border-white/25'
              }`}
            >
              <UserAvatar
                avatarId={profile.avatarId}
                photoURL={profile.photoURL}
                className="w-6 h-6 rounded-lg"
              />
              <span className="text-xs font-semibold text-white max-w-[90px] truncate">
                {getPlayerNickname(profile)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setVoicePresetLesson(null);
                setVoiceAutoStartMode('free');
                setTab('voice');
              }}
              className="min-h-[38px] px-3 sm:px-4 py-1.5 rounded-full bg-[#FF8A00] hover:bg-[#e67c00] border-2 border-[#16130F] text-black text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Falar com o Fluumi</span>
              <span className="sm:hidden">Falar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-24 md:pb-12">
        {tab === 'home' && (
          <HomeView
            profile={profile}
            lessons={lessons}
            cards={cards}
            conversations={conversations}
            activities={activities}
            publicLeaderboard={publicLeaderboard}
            groups={groups}
            unreadNotifications={unreadNotifications}
            onOpenNotifications={() => setNotificationsOpen(true)}
            onOpenStreak={() => setStreakModalOpen(true)}
            onOpenRanking={() => setTab('ranking')}
            onOpenAchievements={() => setAchievementsOpen(true)}
            onOpenLesson={(lessonId) => {
              setActiveLessonId(lessonId);
              setTab('readings');
            }}
            onGenerateTopicReading={(topic) => {
              setSuggestedTopic(topic);
              setActiveLessonId(null);
              setTab('readings');
            }}
            onOpenDeck={() => {
              setDeckSubMode(dueCount > 0 ? 'spaced' : 'manage');
              setTab('deck');
            }}
            onStartVoice={(mode, lesson) => {
              setVoicePresetLesson(lesson || null);
              setVoiceAutoStartMode(mode);
              setTab('voice');
            }}
          />
        )}

        {tab === 'readings' && (
          <ReadingView
            profile={profile}
            lessons={lessons}
            cards={cards}
            activeLessonId={activeLessonId}
            suggestedTopic={suggestedTopic}
            onSelectLesson={(id) => {
              setActiveLessonId(id);
              if (id) {
                setProfile({ ...profile, lastLessonId: id });
                void updateUserProgress(firebaseUser.uid, { lastLessonId: id });
              }
            }}
            onCreateLesson={handleCreateLesson}
            onUpdateLessonProgress={handleUpdateLessonProgress}
            onDeleteLesson={handleDeleteLesson}
            onAddCard={handleAddCard}
            onStartVoiceForLesson={(lesson) => {
              setVoicePresetLesson(lesson);
              setVoiceAutoStartMode('lesson');
              setTab('voice');
            }}
            onGoToDeck={() => {
              setDeckSubMode('spaced');
              setTab('deck');
            }}
          />
        )}

        {tab === 'deck' && (
          <DeckView
            cards={cards}
            preferredVoice={profile.preferredVoice}
            tutorSpeed={resolveTutorSpeed(profile)}
            cardXpToday={todayCardXp}
            initialSubMode={deckSubMode}
            onAddCard={handleAddCard}
            onUpdateCardContent={handleUpdateCardContent}
            onReviewCard={handleReviewCard}
            onDeleteCard={handleDeleteCard}
          />
        )}

        {tab === 'ranking' && (
          <RankingView
            profile={profile}
            activities={activities}
            publicLeaderboard={publicLeaderboard}
            groups={groups}
            onCreateGroup={handleCreateGroup}
            onJoinGroup={handleJoinGroup}
            onLeaveGroup={handleLeaveGroup}
            onCreateDuel={handleCreateDuel}
            onAcceptDuel={handleAcceptDuel}
            onOpenAchievements={() => setAchievementsOpen(true)}
          />
        )}

        {tab === 'voice' && (
          <VoiceCallView
            profile={profile}
            lessons={lessons}
            cards={cards}
            conversations={conversations}
            presetLesson={voicePresetLesson}
            autoStartMode={voiceAutoStartMode}
            onClearPreset={() => {
              setVoicePresetLesson(null);
              setVoiceAutoStartMode(null);
            }}
            onSaveConversation={handleSaveConversation}
            onTutorSpeedChange={(speed) => {
              setProfile((prev) => (prev ? { ...prev, tutorSpeed: speed } : prev));
              if (firebaseUser) {
                void updateUserPreferences(firebaseUser.uid, { tutorSpeed: speed });
              }
            }}
          />
        )}

        {tab === 'profile' && (
          <ProfileView
            profile={profile}
            onUpdatePreferences={handleUpdateProfilePreferences}
            onOpenAchievements={() => setAchievementsOpen(true)}
            onExportData={handleExportData}
            onSignOut={signOutUser}
            onDeleteAccountData={handleDeleteAccountData}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Navegação principal"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-16 bg-[#0B0B0B]/95 backdrop-blur-md border-t border-white/10 grid grid-cols-5 items-center"
      >
        {mobileNavItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setVoicePresetLesson(null);
                setVoiceAutoStartMode(null);
              }}
              className={`h-full flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                active ? 'text-[#FF8A00]' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <span
                className={`inline-flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                  active ? 'border-2 border-[#16130F] bg-[#FF8FC7] text-black' : ''
                }`}
              >
                <Icon className="w-5 h-5" />
              </span>
              <span className={`text-[11px] tracking-tight ${active ? 'font-bold' : 'font-semibold'}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Overlays & Modals */}
      <XpToastBanner
        toast={activeToast}
        onDismiss={() => setActiveToast(null)}
      />

      <CelebrationModal
        toast={celebrationToast}
        onClose={() => setCelebrationToast(null)}
        onOpenRanking={() => setTab('ranking')}
        onOpenAchievements={() => setAchievementsOpen(true)}
      />

      <StreakModal
        open={streakModalOpen}
        profile={profile}
        activities={activities}
        onClose={() => setStreakModalOpen(false)}
      />

      <AchievementsView
        open={achievementsOpen}
        profile={profile}
        records={achievements}
        onClose={() => setAchievementsOpen(false)}
      />

      <NotificationsDrawer
        open={notificationsOpen}
        notifications={notifications}
        onClose={() => setNotificationsOpen(false)}
        onMarkRead={(id) => {
          setNotifications((prev) =>
            prev.map((n) => (n.id === id ? { ...n, read: true } : n))
          );
          if (firebaseUser) void markNotificationRead(firebaseUser.uid, id);
        }}
        onMarkAllRead={() => {
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
          if (firebaseUser) void markAllNotificationsRead(firebaseUser.uid, notifications);
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
