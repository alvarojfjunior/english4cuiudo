import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ACHIEVEMENTS,
  computeEffectiveStreak,
  computeEffectiveWeeklyXp,
  DAILY_MISSIONS,
  DEFAULT_NOTIFICATION_PREFS,
  getDateKeyInTz,
  getIsoWeekKey,
  getLevelInfoForXp,
  getPlayerNickname,
  getUserTimezone,
  getWeekDateKeys,
  isQualifyingActivity,
  STREAK_MILESTONES,
  WEEKLY_CHALLENGES,
  XP_CONFIG,
} from './gamification';
import { createDocId, db, handleFirestoreError, OperationType, updateUserPreferences, updateUserProgress } from './firebase';
import type {
  AchievementRecord,
  AppNotification,
  CompetitionGroup,
  DailyActivity,
  GroupDuel,
  GroupFeedEvent,
  GroupMember,
  LeaderboardEntry,
  UserProfile,
  XpEvent,
  XpRewardToast,
} from '../types';

export interface GroupBundle {
  group: CompetitionGroup;
  members: GroupMember[];
  duels: GroupDuel[];
  events: GroupFeedEvent[];
}

export interface GamificationWorkspaceData {
  profile: UserProfile;
  activities: DailyActivity[];
  xpEvents: XpEvent[];
  achievements: AchievementRecord[];
  notifications: AppNotification[];
  publicLeaderboard: LeaderboardEntry[];
  groups: GroupBundle[];
}

// Documents written before the Fluumi rebrand use the old stage/overtake keys.
function normalizeLegacyStageFields(data: Record<string, unknown>): Record<string, unknown> {
  return {
    ...data,
    fluumiLevel:
      (data['fluumiLevel'] as number | undefined) ??
      (data['doupiLevel'] as number | undefined) ??
      (data['cuiudoLevel'] as number | undefined) ??
      1,
    fluumiTitle:
      (data['fluumiTitle'] as string | undefined) ??
      (data['doupiTitle'] as string | undefined) ??
      (data['cuiudoTitle'] as string | undefined) ??
      'Semente',
    overtakeCount:
      (data['overtakeCount'] as number | undefined) ?? (data['mogCount'] as number | undefined) ?? 0,
  };
}

function emptyDailyActivity(uid: string, dateKey: string): DailyActivity {
  return {
    dateKey,
    userId: uid,
    readingsCompleted: 0,
    cardsReviewed: 0,
    cardXpEarned: 0,
    reviewedCardIds: [],
    conversationsCompleted: 0,
    qualifyingConversationDone: false,
    qualifiedForStreak: false,
    missionsCompleted: [],
    allMissionsBonusClaimed: false,
    xpEarnedToday: 0,
  };
}

function buildLeaderboardPayload(profile: UserProfile, weekKey: string) {
  const payload: Record<string, unknown> = {
    uid: profile.uid,
    nickname: getPlayerNickname(profile).slice(0, 60) || 'Você',
    avatarId: (profile.avatarId || 'fluumi_pink').slice(0, 40),
    fluumiLevel: Math.min(7, Math.max(1, profile.fluumiLevel || 1)),
    fluumiTitle: (profile.fluumiTitle || 'Semente').slice(0, 60),
    totalXp: Math.max(0, Math.floor(profile.totalXp || 0)),
    weeklyXp: computeEffectiveWeeklyXp(profile, weekKey),
    weekKey: weekKey.slice(0, 16),
    currentStreak: Math.max(0, Math.floor(profile.currentStreak || 0)),
    longestStreak: Math.max(0, Math.floor(profile.longestStreak || 0)),
    totalReadingsCompleted: Math.max(0, Math.floor(profile.totalReadingsCompleted || 0)),
    totalCardsReviewed: Math.max(0, Math.floor(profile.totalCardsReviewed || 0)),
    totalConversations: Math.max(0, Math.floor(profile.totalConversations || 0)),
    overtakeCount: Math.max(0, Math.floor(profile.overtakeCount || 0)),
    isPublic: profile.publicLeaderboardOptIn ?? true,
    updatedAt: serverTimestamp(),
  };
  if (profile.photoURL) {
    payload.photoURL = profile.photoURL.slice(0, 500);
  }
  return payload;
}

export async function syncPublicLeaderboardAndGroups(profile: UserProfile): Promise<void> {
  const tz = getUserTimezone(profile);
  const currentWeekKey = getIsoWeekKey(new Date(), tz);
  const lbRef = doc(db, 'leaderboard', profile.uid);
  const payload = buildLeaderboardPayload(profile, currentWeekKey);

  try {
    // Substitui o documento inteiro para descartar chaves legadas (doupi/cuiudo/mog)
    // que quebrariam hasOnly nas rules ao fazer merge parcial com updateDoc.
    await setDoc(lbRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `leaderboard/${profile.uid}`);
  }

  const groupIds = profile.activeGroupIds || [];
  if (groupIds.length === 0) return;

  await Promise.all(
    groupIds.map(async (groupId) => {
      const memberRef = doc(db, 'groups', groupId, 'members', profile.uid);
      try {
        const snap = await getDoc(memberRef);
        if (!snap.exists()) return;
        const memberUpdate: Record<string, unknown> = {
          nickname: getPlayerNickname(profile).slice(0, 60) || 'Você',
          avatarId: (profile.avatarId || 'fluumi_pink').slice(0, 40),
          fluumiLevel: Math.min(7, Math.max(1, profile.fluumiLevel || 1)),
          fluumiTitle: (profile.fluumiTitle || 'Semente').slice(0, 60),
          totalXp: Math.max(0, Math.floor(profile.totalXp || 0)),
          weeklyXp: computeEffectiveWeeklyXp(profile, currentWeekKey),
          weekKey: currentWeekKey.slice(0, 16),
          currentStreak: Math.max(0, Math.floor(profile.currentStreak || 0)),
          totalReadingsCompleted: Math.max(0, Math.floor(profile.totalReadingsCompleted || 0)),
          totalCardsReviewed: Math.max(0, Math.floor(profile.totalCardsReviewed || 0)),
          totalConversations: Math.max(0, Math.floor(profile.totalConversations || 0)),
          updatedAt: serverTimestamp(),
        };
        if (profile.photoURL) {
          memberUpdate.photoURL = profile.photoURL.slice(0, 500);
        }
        await updateDoc(memberRef, memberUpdate);
      } catch {
        // Ignore if user was removed from group or group deleted
      }
    })
  );
}

export async function syncUserGamificationProfile(rawProfile: UserProfile): Promise<UserProfile> {
  const tz = getUserTimezone(rawProfile);
  const todayKey = getDateKeyInTz(new Date(), tz);
  const currentWeekKey = getIsoWeekKey(new Date(), tz);

  const levelInfo = getLevelInfoForXp(rawProfile.totalXp || 0);
  const effectiveWeeklyXp = computeEffectiveWeeklyXp(rawProfile, currentWeekKey);
  const effectiveStreak = computeEffectiveStreak(
    rawProfile.currentStreak || 0,
    rawProfile.lastQualifyingDate,
    todayKey
  );

  const prefUpdates: Parameters<typeof updateUserPreferences>[1] = {};
  if (!rawProfile.nickname) {
    prefUpdates.nickname = (rawProfile.displayName || 'Você').split(' ')[0].slice(0, 60);
  }
  if (!rawProfile.avatarId) prefUpdates.avatarId = 'fluumi_pink';
  if (rawProfile.soundEnabled === undefined) prefUpdates.soundEnabled = true;
  if (rawProfile.soundVolume === undefined) prefUpdates.soundVolume = 0.6;
  if (!rawProfile.notificationPrefs) prefUpdates.notificationPrefs = DEFAULT_NOTIFICATION_PREFS;
  if (rawProfile.publicLeaderboardOptIn === undefined) prefUpdates.publicLeaderboardOptIn = true;
  if (rawProfile.timezone !== tz) prefUpdates.timezone = tz;
  if (
    rawProfile.theme !== 'light' &&
    rawProfile.theme !== 'dark' &&
    rawProfile.theme !== 'system'
  ) {
    prefUpdates.theme = 'light';
  }

  const progressUpdates: Parameters<typeof updateUserProgress>[1] = {};
  if (rawProfile.totalXp === undefined) progressUpdates.totalXp = 0;
  if (rawProfile.weeklyXp === undefined || rawProfile.weekKey !== currentWeekKey) {
    progressUpdates.weeklyXp = effectiveWeeklyXp;
    progressUpdates.weekKey = currentWeekKey;
  }
  if (rawProfile.fluumiLevel !== levelInfo.current.level) {
    progressUpdates.fluumiLevel = levelInfo.current.level;
    progressUpdates.fluumiTitle = levelInfo.current.title;
  }
  if (rawProfile.currentStreak === undefined || rawProfile.currentStreak !== effectiveStreak) {
    progressUpdates.currentStreak = effectiveStreak;
  }
  if (rawProfile.longestStreak === undefined) {
    progressUpdates.longestStreak = Math.max(0, effectiveStreak);
  }
  if (rawProfile.overtakeCount === undefined) progressUpdates.overtakeCount = 0;
  if (rawProfile.podiumCount === undefined) progressUpdates.podiumCount = 0;
  if (!rawProfile.unlockedAchievements) progressUpdates.unlockedAchievements = [];
  if (!rawProfile.activeGroupIds) progressUpdates.activeGroupIds = [];

  if (Object.keys(prefUpdates).length > 0) {
    await updateUserPreferences(rawProfile.uid, prefUpdates);
  }
  if (Object.keys(progressUpdates).length > 0) {
    await updateUserProgress(rawProfile.uid, progressUpdates);
  }

  const synced: UserProfile = {
    ...rawProfile,
    ...prefUpdates,
    ...progressUpdates,
    totalXp: progressUpdates.totalXp ?? rawProfile.totalXp ?? 0,
    weeklyXp: progressUpdates.weeklyXp ?? effectiveWeeklyXp,
    weekKey: progressUpdates.weekKey ?? currentWeekKey,
    fluumiLevel: progressUpdates.fluumiLevel ?? levelInfo.current.level,
    fluumiTitle: progressUpdates.fluumiTitle ?? levelInfo.current.title,
    currentStreak: progressUpdates.currentStreak ?? effectiveStreak,
    longestStreak: progressUpdates.longestStreak ?? rawProfile.longestStreak ?? 0,
    overtakeCount: progressUpdates.overtakeCount ?? rawProfile.overtakeCount ?? 0,
    podiumCount: progressUpdates.podiumCount ?? rawProfile.podiumCount ?? 0,
    unlockedAchievements: progressUpdates.unlockedAchievements ?? rawProfile.unlockedAchievements ?? [],
    activeGroupIds: progressUpdates.activeGroupIds ?? rawProfile.activeGroupIds ?? [],
    soundEnabled: prefUpdates.soundEnabled ?? rawProfile.soundEnabled ?? true,
    soundVolume: prefUpdates.soundVolume ?? rawProfile.soundVolume ?? 0.6,
    notificationPrefs: prefUpdates.notificationPrefs ?? rawProfile.notificationPrefs ?? DEFAULT_NOTIFICATION_PREFS,
    publicLeaderboardOptIn: prefUpdates.publicLeaderboardOptIn ?? rawProfile.publicLeaderboardOptIn ?? true,
    timezone: tz,
  };

  await syncPublicLeaderboardAndGroups(synced);
  return synced;
}

export async function listPublicLeaderboard(): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard';
  try {
    const q = query(collection(db, path), where('isPublic', '==', true), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => normalizeLegacyStageFields(d.data()) as unknown as LeaderboardEntry);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchGroupBundle(groupId: string): Promise<GroupBundle | null> {
  try {
    const groupSnap = await getDoc(doc(db, 'groups', groupId));
    if (!groupSnap.exists()) return null;

    const [membersSnap, duelsSnap, eventsSnap] = await Promise.all([
      getDocs(query(collection(db, `groups/${groupId}/members`), limit(200))),
      getDocs(query(collection(db, `groups/${groupId}/duels`), orderBy('createdAt', 'desc'), limit(40))),
      getDocs(query(collection(db, `groups/${groupId}/events`), orderBy('createdAt', 'desc'), limit(40))),
    ]);

    return {
      group: groupSnap.data() as CompetitionGroup,
      members: membersSnap.docs.map(
        (d) => normalizeLegacyStageFields(d.data()) as unknown as GroupMember
      ),
      duels: duelsSnap.docs.map((d) => d.data() as GroupDuel),
      events: eventsSnap.docs.map((d) => d.data() as GroupFeedEvent),
    };
  } catch {
    return null;
  }
}

export async function loadGamificationWorkspace(
  rawProfile: UserProfile
): Promise<GamificationWorkspaceData> {
  const profile = await syncUserGamificationProfile(rawProfile);
  const uid = profile.uid;

  const [activitySnap, xpSnap, achSnap, notifSnap, publicLeaderboard, groupBundles] =
    await Promise.all([
      getDocs(query(collection(db, `users/${uid}/dailyActivity`), limit(120))),
      getDocs(query(collection(db, `users/${uid}/xpEvents`), orderBy('createdAt', 'desc'), limit(50))),
      getDocs(query(collection(db, `users/${uid}/achievements`), limit(60))),
      getDocs(query(collection(db, `users/${uid}/notifications`), orderBy('createdAt', 'desc'), limit(40))),
      listPublicLeaderboard(),
      Promise.all((profile.activeGroupIds || []).map((gid) => fetchGroupBundle(gid))),
    ]);

  const validGroups = groupBundles.filter((b): b is GroupBundle => b !== null);
  const validIds = validGroups.map((b) => b.group.id);
  if (validIds.length !== (profile.activeGroupIds || []).length) {
    profile.activeGroupIds = validIds;
    void updateUserProgress(uid, { activeGroupIds: validIds });
  }

  return {
    profile,
    activities: activitySnap.docs.map((d) => d.data() as DailyActivity),
    xpEvents: xpSnap.docs.map((d) => d.data() as XpEvent),
    achievements: achSnap.docs.map((d) => d.data() as AchievementRecord),
    notifications: notifSnap.docs.map((d) => d.data() as AppNotification),
    publicLeaderboard,
    groups: validGroups,
  };
}

async function createNotification(
  profile: UserProfile,
  type: AppNotification['type'],
  title: string,
  message: string
): Promise<AppNotification | null> {
  const prefs = profile.notificationPrefs || DEFAULT_NOTIFICATION_PREFS;
  if (type === 'passed_behind' && !prefs.overtaken) return null;
  if (type === 'challenge' && !prefs.challenges) return null;
  if (type === 'achievement' && !prefs.achievements) return null;
  if (type === 'streak' && !prefs.streak) return null;
  if (type === 'level_up' && !prefs.levelUp) return null;

  const id = createDocId('ntf');
  const payload = {
    id,
    userId: profile.uid,
    type,
    title: title.slice(0, 120),
    message: message.slice(0, 300),
    read: false,
    createdAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'users', profile.uid, 'notifications', id), payload);
  return { ...payload, createdAt: Date.now() };
}

async function tryAwardXpEvent(
  uid: string,
  eventId: string,
  source: XpEvent['source'],
  amount: number,
  description: string,
  dateKey: string,
  weekKey: string
): Promise<XpEvent | null> {
  if (amount <= 0) return null;
  const clampedAmount = Math.min(350, Math.max(1, Math.floor(amount)));
  const ref = doc(db, 'users', uid, 'xpEvents', eventId);
  const existing = await getDoc(ref);
  if (existing.exists()) return null;

  const payload = {
    id: eventId,
    userId: uid,
    source,
    amount: clampedAmount,
    description: description.slice(0, 200),
    dateKey,
    weekKey,
    createdAt: serverTimestamp(),
  };
  await setDoc(ref, payload);
  return { ...payload, createdAt: Date.now() };
}

function getSortedRankIndex(
  entries: { uid: string; weeklyXp: number; totalXp?: number; weekKey: string }[],
  uid: string,
  currentWeekKey: string,
  overrideWeeklyXp?: number
): number {
  const normalized = entries.map((e) => ({
    uid: e.uid,
    score:
      e.uid === uid && overrideWeeklyXp !== undefined
        ? overrideWeeklyXp
        : e.weekKey === currentWeekKey
        ? e.weeklyXp
        : 0,
    totalXp: e.totalXp || 0,
  }));
  normalized.sort((a, b) => b.score - a.score || b.totalXp - a.totalXp);
  return normalized.findIndex((e) => e.uid === uid);
}

export interface LearningActionResult {
  updatedProfile: UserProfile;
  updatedActivity: DailyActivity;
  newXpEvents: XpEvent[];
  newAchievements: AchievementRecord[];
  newNotifications: AppNotification[];
  toast: XpRewardToast | null;
}

export async function processLearningActivity(params: {
  profile: UserProfile;
  activities: DailyActivity[];
  publicLeaderboard: LeaderboardEntry[];
  groups: GroupBundle[];
  action:
    | { type: 'reading'; lessonId: string; lessonTitle: string }
    | { type: 'card_review'; cardId: string; cardTerm: string }
    | { type: 'conversation'; conversationId: string; durationSeconds: number; userTurns: number };
}): Promise<LearningActionResult> {
  const { profile, activities, publicLeaderboard, groups, action } = params;
  const uid = profile.uid;
  const tz = getUserTimezone(profile);
  const todayKey = getDateKeyInTz(new Date(), tz);
  const currentWeekKey = getIsoWeekKey(new Date(), tz);

  // Load latest today activity doc to avoid stale overwrite
  const todayRef = doc(db, 'users', uid, 'dailyActivity', todayKey);
  const todaySnap = await getDoc(todayRef);
  const currentActivity: DailyActivity = todaySnap.exists()
    ? (todaySnap.data() as DailyActivity)
    : emptyDailyActivity(uid, todayKey);

  const nextActivity: DailyActivity = {
    ...currentActivity,
    reviewedCardIds: [...(currentActivity.reviewedCardIds || [])],
    missionsCompleted: [...(currentActivity.missionsCompleted || [])],
  };

  const newXpEvents: XpEvent[] = [];
  const newAchievements: AchievementRecord[] = [];
  const newNotifications: AppNotification[] = [];
  const reasonParts: string[] = [];

  const prevTotalXp = Math.max(0, profile.totalXp || 0);
  const prevWeeklyXp = computeEffectiveWeeklyXp(profile, currentWeekKey);
  const prevLevel = getLevelInfoForXp(prevTotalXp).current.level;

  let xpDelta = 0;

  // 1) Primary Activity XP + Daily Counters
  if (action.type === 'reading') {
    nextActivity.readingsCompleted = Math.min(100, nextActivity.readingsCompleted + 1);
    const ev = await tryAwardXpEvent(
      uid,
      `rd_${action.lessonId}`.slice(0, 120),
      'reading',
      XP_CONFIG.READING_COMPLETED,
      `Leitura concluída: ${action.lessonTitle}`,
      todayKey,
      currentWeekKey
    );
    if (ev) {
      newXpEvents.push(ev);
      xpDelta += ev.amount;
      reasonParts.push('Leitura concluída');
    }
  } else if (action.type === 'card_review') {
    nextActivity.cardsReviewed = Math.min(1000, nextActivity.cardsReviewed + 1);
    const alreadyReviewedToday = nextActivity.reviewedCardIds.includes(action.cardId);
    if (!alreadyReviewedToday && nextActivity.cardXpEarned < XP_CONFIG.CARD_DAILY_XP_CAP) {
      if (nextActivity.reviewedCardIds.length < 200) {
        nextActivity.reviewedCardIds.push(action.cardId);
      }
      const ev = await tryAwardXpEvent(
        uid,
        `rv_${todayKey}_${action.cardId}`.slice(0, 120),
        'card_review',
        XP_CONFIG.CARD_REVIEW,
        `Card revisado: ${action.cardTerm}`,
        todayKey,
        currentWeekKey
      );
      if (ev) {
        nextActivity.cardXpEarned = Math.min(XP_CONFIG.CARD_DAILY_XP_CAP, nextActivity.cardXpEarned + ev.amount);
        newXpEvents.push(ev);
        xpDelta += ev.amount;
        reasonParts.push('Flashcard revisado');
      }
    }
  } else if (action.type === 'conversation') {
    nextActivity.conversationsCompleted = Math.min(50, nextActivity.conversationsCompleted + 1);
    const eligible =
      action.durationSeconds >= XP_CONFIG.CONVERSATION_MIN_SECONDS &&
      action.userTurns >= XP_CONFIG.CONVERSATION_MIN_USER_TURNS;

    if (eligible) {
      nextActivity.qualifyingConversationDone = true;
      const ev = await tryAwardXpEvent(
        uid,
        `cv_${action.conversationId}`.slice(0, 120),
        'conversation',
        XP_CONFIG.CONVERSATION_ELIGIBLE,
        'Conversa com o Fluumi',
        todayKey,
        currentWeekKey
      );
      if (ev) {
        newXpEvents.push(ev);
        xpDelta += ev.amount;
        reasonParts.push('Conversa com o Fluumi');
      }
    }
  }

  // 2) Daily Moments
  const missionChecks: Record<'reading' | 'deck' | 'voice', boolean> = {
    reading: nextActivity.readingsCompleted >= 1,
    deck: nextActivity.cardsReviewed >= 5,
    voice: nextActivity.qualifyingConversationDone,
  };

  for (const m of DAILY_MISSIONS) {
    if (missionChecks[m.id] && !nextActivity.missionsCompleted.includes(m.id)) {
      nextActivity.missionsCompleted.push(m.id);
      const ev = await tryAwardXpEvent(
        uid,
        `ms_${todayKey}_${m.id}`,
        'mission',
        m.xp,
        `Momentinho do dia: ${m.title}`,
        todayKey,
        currentWeekKey
      );
      if (ev) {
        newXpEvents.push(ev);
        xpDelta += ev.amount;
        reasonParts.push(`Momentinho ${m.title}`);
      }
    }
  }

  if (
    nextActivity.missionsCompleted.length >= DAILY_MISSIONS.length &&
    !nextActivity.allMissionsBonusClaimed
  ) {
    nextActivity.allMissionsBonusClaimed = true;
    const ev = await tryAwardXpEvent(
      uid,
      `mb_${todayKey}`,
      'mission_bonus',
      XP_CONFIG.ALL_DAILY_MISSIONS_BONUS,
      'Bônus: momentinhos do dia completos',
      todayKey,
      currentWeekKey
    );
    if (ev) {
      newXpEvents.push(ev);
      xpDelta += ev.amount;
      reasonParts.push('Bônus do dia completo');
    }
  }

  // 3) Streak Evaluation (once per day)
  const effectiveBefore = computeEffectiveStreak(
    profile.currentStreak || 0,
    profile.lastQualifyingDate,
    todayKey
  );
  let nextStreak = effectiveBefore;
  let nextLongestStreak = profile.longestStreak || 0;
  let nextLastQualifyingDate = profile.lastQualifyingDate;
  let streakUpdatedTo: number | undefined;

  if (!nextActivity.qualifiedForStreak && isQualifyingActivity(nextActivity)) {
    nextActivity.qualifiedForStreak = true;
    if (profile.lastQualifyingDate !== todayKey) {
      nextStreak = effectiveBefore + 1;
      nextLongestStreak = Math.max(nextLongestStreak, nextStreak);
      nextLastQualifyingDate = todayKey;
      streakUpdatedTo = nextStreak;

      if ((STREAK_MILESTONES as readonly number[]).includes(nextStreak)) {
        const n = await createNotification(
          profile,
          'streak',
          `Marco de ${nextStreak} dias!`,
          `Você completou ${nextStreak} dias seguidos no seu ritmo. O Fluumi está orgulhoso de você!`
        );
        if (n) newNotifications.push(n);
      }
    }
  }

  // 4) Weekly Challenges Evaluation
  const weekDateKeys = getWeekDateKeys(currentWeekKey);
  const weekMap = new Map<string, DailyActivity>();
  activities.forEach((a) => {
    if (weekDateKeys.includes(a.dateKey)) {
      weekMap.set(a.dateKey, a);
    }
  });
  weekMap.set(todayKey, nextActivity);

  const weeklyTotals = {
    readings: Array.from(weekMap.values()).reduce((acc, a) => acc + (a.readingsCompleted || 0), 0),
    cards: Array.from(weekMap.values()).reduce((acc, a) => acc + (a.cardsReviewed || 0), 0),
    conversations: Array.from(weekMap.values()).reduce(
      (acc, a) => acc + (a.qualifyingConversationDone ? 1 : 0),
      0
    ),
    activeDays: Array.from(weekMap.values()).filter((a) => a.qualifiedForStreak).length,
  };

  for (const ch of WEEKLY_CHALLENGES) {
    if (weeklyTotals[ch.metric] >= ch.target) {
      const ev = await tryAwardXpEvent(
        uid,
        `ch_${currentWeekKey}_${ch.id}`,
        'challenge',
        ch.xpReward,
        `Desafio semanal: ${ch.title}`,
        todayKey,
        currentWeekKey
      );
      if (ev) {
        newXpEvents.push(ev);
        xpDelta += ev.amount;
        reasonParts.push(`Desafio ${ch.title}`);
        const n = await createNotification(
          profile,
          'challenge',
          `Desafio concluído: ${ch.title}`,
          `Você ganhou +${ev.amount} XP por completar o desafio da semana!`
        );
        if (n) newNotifications.push(n);
      }
    }
  }

  // 5) Overtake detection (compare rank before vs after xpDelta)
  const passedNames: string[] = [];
  let addedOvertakeCount = 0;
  let reachedPodium = false;

  if (xpDelta > 0) {
    const projectedWeekly = prevWeeklyXp + xpDelta;
    const seenOvertook = new Set<string>();

    // Check public leaderboard
    if (publicLeaderboard.length > 1) {
      const pubSortedBefore = [...publicLeaderboard].sort(
        (a, b) =>
          (b.weekKey === currentWeekKey ? b.weeklyXp : 0) -
          (a.weekKey === currentWeekKey ? a.weeklyXp : 0)
      );
      const myRankAfterPub = getSortedRankIndex(publicLeaderboard, uid, currentWeekKey, projectedWeekly);
      if (myRankAfterPub >= 0 && myRankAfterPub < 3 && projectedWeekly > 0) {
        reachedPodium = true;
      }

      for (const rival of pubSortedBefore) {
        if (rival.uid === uid) continue;
        const rivalScore = rival.weekKey === currentWeekKey ? rival.weeklyXp : 0;
        if (rivalScore >= prevWeeklyXp && projectedWeekly > rivalScore && rivalScore > 0) {
          seenOvertook.add(rival.uid);
          passedNames.push(rival.nickname);
        }
      }
    }

    // Check private groups & emit group overtake feed events
    for (const bundle of groups) {
      const myRankAfterGrp = getSortedRankIndex(bundle.members, uid, currentWeekKey, projectedWeekly);
      if (myRankAfterGrp >= 0 && myRankAfterGrp < 3 && bundle.members.length >= 2 && projectedWeekly > 0) {
        reachedPodium = true;
      }

      for (const rival of bundle.members) {
        if (rival.uid === uid) continue;
        const rivalScore = rival.weekKey === currentWeekKey ? rival.weeklyXp : 0;
        if (rivalScore >= prevWeeklyXp && projectedWeekly > rivalScore && rivalScore > 0) {
          if (!seenOvertook.has(rival.uid)) {
            seenOvertook.add(rival.uid);
            passedNames.push(rival.nickname);
          }
          const feedId = createDocId('evt');
          const feedPayload = {
            id: feedId,
            groupId: bundle.group.id,
            type: 'passed' as const,
            actorUid: uid,
            actorName: getPlayerNickname(profile).slice(0, 60),
            targetUid: rival.uid,
            targetName: rival.nickname.slice(0, 60),
            message: `${getPlayerNickname(profile)} passou ${rival.nickname} no ranking semanal!`,
            weekKey: currentWeekKey,
            createdAt: serverTimestamp(),
          };
          void setDoc(doc(db, 'groups', bundle.group.id, 'events', feedId), feedPayload).catch(() => {});
        }
      }
    }

    addedOvertakeCount = seenOvertook.size;
    if (passedNames.length > 0) {
      const n = await createNotification(
        profile,
        'passed_ahead',
        'Você passou à frente!',
        `Você acabou de ultrapassar ${passedNames.join(', ')} no ranking semanal. Um passinho de cada vez!`
      );
      if (n) newNotifications.push(n);
    }
  }

  // 6) Achievements Evaluation
  const nextOvertakeCount = (profile.overtakeCount || 0) + addedOvertakeCount;
  const nextPodiumCount = (profile.podiumCount || 0) + (reachedPodium ? 1 : 0);
  const currentUnlocked = new Set(profile.unlockedAchievements || []);
  const unlockedAchievementToasts: { id: string; name: string; xp: number }[] = [];

  const evalStats = {
    longestStreak: nextLongestStreak,
    totalReadings:
      profile.totalReadingsCompleted + (action.type === 'reading' ? 1 : 0),
    totalCards:
      profile.totalCardsReviewed + (action.type === 'card_review' ? 1 : 0),
    totalConversations:
      profile.totalConversations + (action.type === 'conversation' ? 1 : 0),
    overtakeCount: nextOvertakeCount,
    podiumCount: nextPodiumCount,
  };

  for (const def of ACHIEVEMENTS) {
    if (currentUnlocked.has(def.id)) continue;
    let metricVal = 0;
    if (def.metric === 'longestStreak') metricVal = evalStats.longestStreak;
    else if (def.metric === 'totalReadings') metricVal = evalStats.totalReadings;
    else if (def.metric === 'totalCards') metricVal = evalStats.totalCards;
    else if (def.metric === 'totalConversations') metricVal = evalStats.totalConversations;
    else if (def.metric === 'overtakeCount') metricVal = evalStats.overtakeCount;
    else if (def.metric === 'podiumCount') metricVal = evalStats.podiumCount;

    if (metricVal >= def.target) {
      const achRef = doc(db, 'users', uid, 'achievements', def.id);
      const achSnap = await getDoc(achRef);
      if (!achSnap.exists()) {
        const achPayload = {
          id: def.id,
          userId: uid,
          achievementId: def.id,
          xpAwarded: def.xpReward,
          unlockedAt: serverTimestamp(),
        };
        await setDoc(achRef, achPayload);
        newAchievements.push({ ...achPayload, unlockedAt: Date.now() });
        currentUnlocked.add(def.id);

        const ev = await tryAwardXpEvent(
          uid,
          `ac_${def.id}`,
          'achievement',
          def.xpReward,
          `Conquista: ${def.name}`,
          todayKey,
          currentWeekKey
        );
        if (ev) {
          newXpEvents.push(ev);
          xpDelta += ev.amount;
        }
        unlockedAchievementToasts.push({ id: def.id, name: def.name, xp: def.xpReward });

        const n = await createNotification(
          profile,
          'achievement',
          `Medalha desbloqueada: ${def.name}`,
          `${def.description} (+${def.xpReward} XP)`
        );
        if (n) newNotifications.push(n);
      } else {
        currentUnlocked.add(def.id);
      }
    }
  }

  // 7) Persist DailyActivity + UserProfile totals + Leaderboard + Group Members
  nextActivity.xpEarnedToday = Math.min(5000, (nextActivity.xpEarnedToday || 0) + xpDelta);
  const dailyWritePayload = {
    dateKey: todayKey,
    userId: uid,
    readingsCompleted: nextActivity.readingsCompleted,
    cardsReviewed: nextActivity.cardsReviewed,
    cardXpEarned: nextActivity.cardXpEarned,
    reviewedCardIds: nextActivity.reviewedCardIds.slice(0, 200),
    conversationsCompleted: nextActivity.conversationsCompleted,
    qualifyingConversationDone: nextActivity.qualifyingConversationDone,
    qualifiedForStreak: nextActivity.qualifiedForStreak,
    missionsCompleted: nextActivity.missionsCompleted.slice(0, 3),
    allMissionsBonusClaimed: nextActivity.allMissionsBonusClaimed,
    xpEarnedToday: nextActivity.xpEarnedToday,
    updatedAt: serverTimestamp(),
  };
  await setDoc(todayRef, dailyWritePayload);

  const nextTotalXp = prevTotalXp + xpDelta;
  const nextWeeklyXp = prevWeeklyXp + xpDelta;
  const nextLevelInfo = getLevelInfoForXp(nextTotalXp);

  let leveledUpTo: XpRewardToast['leveledUpTo'];
  if (nextLevelInfo.current.level > prevLevel) {
    leveledUpTo = {
      level: nextLevelInfo.current.level,
      title: nextLevelInfo.current.title,
      message: nextLevelInfo.current.evolutionMessage,
    };
    const n = await createNotification(
      profile,
      'level_up',
      `Subiu para ${nextLevelInfo.current.title}!`,
      nextLevelInfo.current.evolutionMessage
    );
    if (n) newNotifications.push(n);

    for (const bundle of groups) {
      const feedId = createDocId('evt');
      void setDoc(doc(db, 'groups', bundle.group.id, 'events', feedId), {
        id: feedId,
        groupId: bundle.group.id,
        type: 'level_up',
        actorUid: uid,
        actorName: getPlayerNickname(profile).slice(0, 60),
        message: `${getPlayerNickname(profile)} evoluiu para ${nextLevelInfo.current.title}!`,
        weekKey: currentWeekKey,
        createdAt: serverTimestamp(),
      }).catch(() => {});
    }
  }

  const profileProgressPatch: Parameters<typeof updateUserProgress>[1] = {
    totalXp: nextTotalXp,
    weeklyXp: nextWeeklyXp,
    weekKey: currentWeekKey,
    fluumiLevel: nextLevelInfo.current.level,
    fluumiTitle: nextLevelInfo.current.title,
    currentStreak: nextStreak,
    longestStreak: nextLongestStreak,
    overtakeCount: nextOvertakeCount,
    podiumCount: nextPodiumCount,
    unlockedAchievements: Array.from(currentUnlocked).slice(0, 50),
  };
  if (nextLastQualifyingDate) {
    profileProgressPatch.lastQualifyingDate = nextLastQualifyingDate;
  }

  await updateUserProgress(uid, profileProgressPatch);

  const updatedProfile: UserProfile = {
    ...profile,
    ...profileProgressPatch,
    totalReadingsCompleted: evalStats.totalReadings,
    totalCardsReviewed: evalStats.totalCards,
    totalConversations: evalStats.totalConversations,
  };

  await syncPublicLeaderboardAndGroups(updatedProfile);

  const toast: XpRewardToast | null =
    xpDelta > 0 || leveledUpTo || unlockedAchievementToasts.length > 0 || passedNames.length > 0 || streakUpdatedTo
      ? {
          id: createDocId('tst'),
          amount: xpDelta,
          reason: reasonParts.slice(0, 2).join(' + ') || 'Momentinho registrado',
          leveledUpTo,
          unlockedAchievements: unlockedAchievementToasts.length > 0 ? unlockedAchievementToasts : undefined,
          passedNames: passedNames.length > 0 ? passedNames : undefined,
          streakUpdatedTo,
        }
      : null;

  return {
    updatedProfile,
    updatedActivity: nextActivity,
    newXpEvents,
    newAchievements,
    newNotifications,
    toast,
  };
}

// Notifications
export async function markNotificationRead(uid: string, notificationId: string) {
  await updateDoc(doc(db, 'users', uid, 'notifications', notificationId), { read: true });
}

export async function markAllNotificationsRead(uid: string, notifications: AppNotification[]) {
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return;
  const batch = writeBatch(db);
  unread.forEach((n) => {
    batch.update(doc(db, 'users', uid, 'notifications', n.id), { read: true });
  });
  await batch.commit();
}

// Private Competition Groups & Duels
function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export async function createCompetitionGroup(
  profile: UserProfile,
  name: string,
  description: string
): Promise<{ bundle: GroupBundle; updatedGroupIds: string[] }> {
  const cleanName = name.trim().slice(0, 80);
  if (!cleanName) throw new Error('Informe o nome do grupo.');

  const groupId = createDocId('grp');
  let inviteCode = generateInviteCode();
  const codeSnap = await getDoc(doc(db, 'inviteCodes', inviteCode));
  if (codeSnap.exists()) {
    inviteCode = generateInviteCode();
  }

  const tz = getUserTimezone(profile);
  const currentWeekKey = getIsoWeekKey(new Date(), tz);
  const nextGroupIds = Array.from(new Set([...(profile.activeGroupIds || []), groupId])).slice(0, 20);

  const memberPayload: Record<string, unknown> = {
    uid: profile.uid,
    groupId,
    nickname: getPlayerNickname(profile).slice(0, 60) || 'Você',
    avatarId: (profile.avatarId || 'fluumi_pink').slice(0, 40),
    fluumiLevel: Math.min(7, Math.max(1, profile.fluumiLevel || 1)),
    fluumiTitle: (profile.fluumiTitle || 'Semente').slice(0, 60),
    totalXp: Math.max(0, Math.floor(profile.totalXp || 0)),
    weeklyXp: computeEffectiveWeeklyXp(profile, currentWeekKey),
    weekKey: currentWeekKey,
    currentStreak: Math.max(0, Math.floor(profile.currentStreak || 0)),
    totalReadingsCompleted: Math.max(0, Math.floor(profile.totalReadingsCompleted || 0)),
    totalCardsReviewed: Math.max(0, Math.floor(profile.totalCardsReviewed || 0)),
    totalConversations: Math.max(0, Math.floor(profile.totalConversations || 0)),
    role: 'owner',
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (profile.photoURL) {
    memberPayload.photoURL = profile.photoURL.slice(0, 500);
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'groups', groupId), {
    id: groupId,
    name: cleanName,
    description: description.trim().slice(0, 240),
    inviteCode,
    ownerId: profile.uid,
    memberCount: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'inviteCodes', inviteCode), {
    code: inviteCode,
    groupId,
    groupName: cleanName,
    ownerId: profile.uid,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'groups', groupId, 'members', profile.uid), memberPayload);
  batch.update(doc(db, 'users', profile.uid), {
    activeGroupIds: nextGroupIds,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();

  const bundle = await fetchGroupBundle(groupId);
  if (!bundle) throw new Error('Grupo criado, mas não foi possível carregá-lo.');
  return { bundle, updatedGroupIds: nextGroupIds };
}

export async function joinGroupByInviteCode(
  profile: UserProfile,
  rawCode: string
): Promise<{ bundle: GroupBundle; updatedGroupIds: string[] }> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 6 || code.length > 12) {
    throw new Error('Código de convite inválido. Use o código de 6 caracteres.');
  }

  const codeSnap = await getDoc(doc(db, 'inviteCodes', code));
  if (!codeSnap.exists()) {
    throw new Error('Nenhum grupo encontrado com esse código.');
  }
  const codeData = codeSnap.data() as { groupId: string; groupName: string };
  const groupId = codeData.groupId;

  if ((profile.activeGroupIds || []).includes(groupId)) {
    const existingBundle = await fetchGroupBundle(groupId);
    if (existingBundle) {
      return { bundle: existingBundle, updatedGroupIds: profile.activeGroupIds || [groupId] };
    }
  }

  const tz = getUserTimezone(profile);
  const currentWeekKey = getIsoWeekKey(new Date(), tz);
  const nextGroupIds = Array.from(new Set([...(profile.activeGroupIds || []), groupId])).slice(0, 20);

  const memberPayload: Record<string, unknown> = {
    uid: profile.uid,
    groupId,
    nickname: getPlayerNickname(profile).slice(0, 60) || 'Você',
    avatarId: (profile.avatarId || 'fluumi_pink').slice(0, 40),
    fluumiLevel: Math.min(7, Math.max(1, profile.fluumiLevel || 1)),
    fluumiTitle: (profile.fluumiTitle || 'Semente').slice(0, 60),
    totalXp: Math.max(0, Math.floor(profile.totalXp || 0)),
    weeklyXp: computeEffectiveWeeklyXp(profile, currentWeekKey),
    weekKey: currentWeekKey,
    currentStreak: Math.max(0, Math.floor(profile.currentStreak || 0)),
    totalReadingsCompleted: Math.max(0, Math.floor(profile.totalReadingsCompleted || 0)),
    totalCardsReviewed: Math.max(0, Math.floor(profile.totalCardsReviewed || 0)),
    totalConversations: Math.max(0, Math.floor(profile.totalConversations || 0)),
    role: 'member',
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (profile.photoURL) {
    memberPayload.photoURL = profile.photoURL.slice(0, 500);
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'groups', groupId, 'members', profile.uid), memberPayload);
  batch.update(doc(db, 'groups', groupId), {
    memberCount: increment(1),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'users', profile.uid), {
    activeGroupIds: nextGroupIds,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();

  // Post joined event after membership is active
  const eventId = createDocId('evt');
  await setDoc(doc(db, 'groups', groupId, 'events', eventId), {
    id: eventId,
    groupId,
    type: 'joined',
    actorUid: profile.uid,
    actorName: getPlayerNickname(profile).slice(0, 60),
    message: `${getPlayerNickname(profile)} entrou no grupo!`,
    weekKey: currentWeekKey,
    createdAt: serverTimestamp(),
  });

  const bundle = await fetchGroupBundle(groupId);
  if (!bundle) throw new Error('Não foi possível carregar o grupo após entrar.');
  return { bundle, updatedGroupIds: nextGroupIds };
}

export async function leaveCompetitionGroup(
  profile: UserProfile,
  group: CompetitionGroup
): Promise<string[]> {
  const nextGroupIds = (profile.activeGroupIds || []).filter((id) => id !== group.id);
  const isOwner = group.ownerId === profile.uid;

  if (isOwner && group.memberCount <= 1) {
    await deleteDoc(doc(db, 'groups', group.id, 'members', profile.uid));
    await deleteDoc(doc(db, 'inviteCodes', group.inviteCode)).catch(() => {});
    await deleteDoc(doc(db, 'groups', group.id));
    await updateUserProgress(profile.uid, { activeGroupIds: nextGroupIds });
    return nextGroupIds;
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'groups', group.id), {
    memberCount: increment(-1),
    updatedAt: serverTimestamp(),
  });
  batch.delete(doc(db, 'groups', group.id, 'members', profile.uid));
  batch.update(doc(db, 'users', profile.uid), {
    activeGroupIds: nextGroupIds,
    updatedAt: serverTimestamp(),
  });
  await batch.commit();
  return nextGroupIds;
}

export async function createGroupDuel(
  groupId: string,
  profile: UserProfile,
  goalType: GroupDuel['goalType'],
  goalTarget: number,
  rewardXp = 50
): Promise<GroupDuel> {
  const id = createDocId('dul');
  const tz = getUserTimezone(profile);
  const weekKey = getIsoWeekKey(new Date(), tz);
  const payload = {
    id,
    groupId,
    creatorId: profile.uid,
    creatorName: getPlayerNickname(profile).slice(0, 60),
    goalType,
    goalTarget: Math.min(1000, Math.max(1, Math.round(goalTarget))),
    creatorProgress: 0,
    opponentProgress: 0,
    rewardXp: Math.min(200, Math.max(10, Math.round(rewardXp))),
    weekKey,
    status: 'open' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'groups', groupId, 'duels', id), payload);
  return { ...payload, createdAt: Date.now(), updatedAt: Date.now() };
}

export async function acceptGroupDuel(
  groupId: string,
  duelId: string,
  profile: UserProfile
): Promise<void> {
  await updateDoc(doc(db, 'groups', groupId, 'duels', duelId), {
    opponentId: profile.uid,
    opponentName: getPlayerNickname(profile).slice(0, 60),
    status: 'active',
    updatedAt: serverTimestamp(),
  });
}

export async function syncActiveGroupDuels(
  profile: UserProfile,
  activities: DailyActivity[],
  groups: GroupBundle[]
): Promise<{ bonusXpEarned: number }> {
  const tz = getUserTimezone(profile);
  const currentWeekKey = getIsoWeekKey(new Date(), tz);
  const weekKeys = getWeekDateKeys(currentWeekKey);
  const weekActs = activities.filter((a) => weekKeys.includes(a.dateKey));
  const todayKey = getDateKeyInTz(new Date(), tz);

  const metrics: Record<GroupDuel['goalType'], number> = {
    readings: weekActs.reduce((acc, a) => acc + (a.readingsCompleted || 0), 0),
    cards: weekActs.reduce((acc, a) => acc + (a.cardsReviewed || 0), 0),
    conversations: weekActs.reduce((acc, a) => acc + (a.qualifyingConversationDone ? 1 : 0), 0),
    xp: computeEffectiveWeeklyXp(profile, currentWeekKey),
  };

  let bonusXpEarned = 0;

  for (const bundle of groups) {
    for (const duel of bundle.duels) {
      if (duel.status !== 'active' || duel.weekKey !== currentWeekKey) continue;
      const isCreator = duel.creatorId === profile.uid;
      const isOpponent = duel.opponentId === profile.uid;
      if (!isCreator && !isOpponent) continue;

      const myVal = metrics[duel.goalType];
      const currentStored = isCreator ? duel.creatorProgress : duel.opponentProgress;
      if (myVal <= currentStored) continue;

      const reachedTarget = myVal >= duel.goalTarget;
      const updatePayload: Record<string, unknown> = {
        [isCreator ? 'creatorProgress' : 'opponentProgress']: myVal,
        updatedAt: serverTimestamp(),
      };

      if (reachedTarget) {
        updatePayload.status = 'completed';
        updatePayload.winnerId = profile.uid;
      }

      try {
        await updateDoc(doc(db, 'groups', bundle.group.id, 'duels', duel.id), updatePayload);
        if (reachedTarget) {
          const ev = await tryAwardXpEvent(
            profile.uid,
            `dl_${duel.id}`,
            'challenge',
            duel.rewardXp,
            `Desafio concluído em ${bundle.group.name}`,
            todayKey,
            currentWeekKey
          );
          if (ev) {
            bonusXpEarned += ev.amount;
            const feedId = createDocId('evt');
            await setDoc(doc(db, 'groups', bundle.group.id, 'events', feedId), {
              id: feedId,
              groupId: bundle.group.id,
              type: 'duel_won',
              actorUid: profile.uid,
              actorName: getPlayerNickname(profile).slice(0, 60),
              targetUid: isCreator ? duel.opponentId : duel.creatorId,
              targetName: (isCreator ? duel.opponentName : duel.creatorName)?.slice(0, 60),
              message: `${getPlayerNickname(profile)} concluiu o desafio e ganhou +${ev.amount} XP!`,
              weekKey: currentWeekKey,
              createdAt: serverTimestamp(),
            }).catch(() => {});
          }
        }
      } catch {
        // Skip if opponent already completed simultaneously
      }
    }
  }

  if (bonusXpEarned > 0) {
    const nextTotalXp = Math.max(0, profile.totalXp || 0) + bonusXpEarned;
    const nextWeeklyXp = computeEffectiveWeeklyXp(profile, currentWeekKey) + bonusXpEarned;
    const lvlInfo = getLevelInfoForXp(nextTotalXp);
    await updateUserProgress(profile.uid, {
      totalXp: nextTotalXp,
      weeklyXp: nextWeeklyXp,
      weekKey: currentWeekKey,
      fluumiLevel: lvlInfo.current.level,
      fluumiTitle: lvlInfo.current.title,
    });
    const updatedProfile: UserProfile = {
      ...profile,
      totalXp: nextTotalXp,
      weeklyXp: nextWeeklyXp,
      weekKey: currentWeekKey,
      fluumiLevel: lvlInfo.current.level,
      fluumiTitle: lvlInfo.current.title,
    };
    await syncPublicLeaderboardAndGroups(updatedProfile);
  }

  return { bonusXpEarned };
}
