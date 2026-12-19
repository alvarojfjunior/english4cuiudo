import { useEffect } from 'react';
import { HomeView } from './components/HomeView';
import { DeckView } from './components/DeckView';
import { ReadingView } from './components/ReadingView';
import { VoiceCallView } from './components/VoiceCallView';
import { RankingView } from './components/RankingView';
import { ProfileView } from './components/ProfileView';
import { LoginScreen } from './components/LoginScreen';
import { OnboardingScreen } from './components/OnboardingScreen';
import { DEFAULT_NOTIFICATION_PREFS } from './lib/gamification';
import type { LeaderboardEntry, Lesson, UserProfile, VocabCard } from './types';

const profile: UserProfile = {
  uid: 'u1',
  displayName: 'Marina Duarte',
  nickname: 'Marina',
  avatarId: 'fluumi_pink',
  email: 'marina@exemplo.com',
  level: 'B1',
  interests: ['Viagens e turismo', 'Filmes e séries'],
  objectives: ['Viagens internacionais'],
  onboardingCompleted: true,
  preferredVoice: 'longanlufeng',
  tutorSpeed: 0.95,
  theme: 'light',
  totalReadingsCompleted: 12,
  totalConversations: 7,
  totalCardsReviewed: 240,
  totalXp: 2450,
  weeklyXp: 320,
  weekKey: '2026-W51',
  fluumiLevel: 5,
  fluumiTitle: 'Confiante',
  currentStreak: 9,
  longestStreak: 21,
  timezone: 'America/Sao_Paulo',
  overtakeCount: 4,
  podiumCount: 1,
  unlockedAchievements: ['streak_7', 'readings_10'],
  soundEnabled: true,
  soundVolume: 0.6,
  notificationPrefs: DEFAULT_NOTIFICATION_PREFS,
  publicLeaderboardOptIn: true,
  activeGroupIds: [],
};

const card = (term: string, translation: string, dueAt: number): VocabCard => ({
  id: `c_${term}`,
  userId: 'u1',
  term,
  normalizedTerm: term.toLowerCase(),
  translation,
  example: `We can ${term} together on the trip.`,
  pronunciation: '/test/',
  dueAt,
  fsrsState: 1,
  stability: 2,
  difficulty: 5,
  elapsedDays: 1,
  scheduledDays: 1,
  learningSteps: 0,
  reps: 2,
  lapses: 0,
  isHardFlag: false,
  createdAt: Date.now(),
  updatedAt: Date.now(),
});

const cards: VocabCard[] = [
  card('figuring out', 'descobrindo, entendendo', Date.now() - 1000),
  card('on the way', 'a caminho', Date.now() - 2000),
  card('scenic', 'com vista bonita', Date.now() + 86400000),
];

const lesson: Lesson = {
  id: 'l1',
  userId: 'u1',
  title: 'A slow train through the mountains',
  topic: 'Viagens de trem',
  level: 'B1',
  estimatedMinutes: 4,
  paragraphs: [
    'The little train climbed slowly through the green mountains, and nobody in the carriage seemed to hurry. Marina watched the valleys while sipping coffee from a paper cup.',
    'Somewhere between two tunnels, the conductor announced that the next stop was a village known for its cheese and its quiet streets. Everyone smiled, as if the journey had already given them a gift.',
  ],
  vocabularyHighlights: ['on the way', 'scenic'],
  readingCompleted: false,
  vocabPracticed: false,
  conversationCompleted: false,
  createdAt: Date.now(),
  updatedAt: Date.now(),
};

const leaderboard: LeaderboardEntry[] = [
  { uid: 'u2', nickname: 'Rafa', avatarId: 'fluumi_blue', fluumiLevel: 6, fluumiTitle: 'Fluente', totalXp: 3100, weeklyXp: 410, weekKey: '2026-W51', currentStreak: 12, longestStreak: 20, totalReadingsCompleted: 15, totalCardsReviewed: 300, totalConversations: 9, overtakeCount: 5, isPublic: true },
  { uid: 'u1', nickname: 'Marina', avatarId: 'fluumi_pink', fluumiLevel: 5, fluumiTitle: 'Confiante', totalXp: 2450, weeklyXp: 320, weekKey: '2026-W51', currentStreak: 9, longestStreak: 21, totalReadingsCompleted: 12, totalCardsReviewed: 240, totalConversations: 7, overtakeCount: 4, isPublic: true },
  { uid: 'u3', nickname: 'Lu', avatarId: 'fluumi_olive', fluumiLevel: 4, fluumiTitle: 'Fluumi', totalXp: 1900, weeklyXp: 210, weekKey: '2026-W51', currentStreak: 5, longestStreak: 11, totalReadingsCompleted: 8, totalCardsReviewed: 140, totalConversations: 4, overtakeCount: 1, isPublic: true },
];

const noop = async () => undefined as never;

export default function Preview() {
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view') || 'home';
  const dark = params.get('theme') === 'dark';
  useEffect(() => {
    document.documentElement.classList.toggle('light', !dark);
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  const shell = (children: React.ReactNode) => (
    <div className="min-h-screen bg-[#0B0B0B] text-white">
      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-16">{children}</main>
    </div>
  );

  switch (view) {
    case 'deck':
      return shell(
        <DeckView cards={cards} preferredVoice="longanlufeng" tutorSpeed={0.95} cardXpToday={3} initialSubMode="spaced" onAddCard={noop} onUpdateCardContent={noop} onReviewCard={noop} onDeleteCard={noop} />
      );
    case 'readings':
      return shell(
        <ReadingView profile={profile} lessons={[lesson]} cards={cards} activeLessonId="l1" onSelectLesson={() => {}} onCreateLesson={noop} onUpdateLessonProgress={noop} onDeleteLesson={noop} onAddCard={noop} onStartVoiceForLesson={() => {}} onGoToDeck={() => {}} />
      );
    case 'voice':
      return shell(
        <VoiceCallView profile={profile} lessons={[lesson]} cards={cards} conversations={[]} presetLesson={null} onClearPreset={() => {}} onSaveConversation={noop} onTutorSpeedChange={() => {}} />
      );
    case 'ranking':
      return shell(
        <RankingView profile={profile} activities={[]} publicLeaderboard={leaderboard} groups={[]} onCreateGroup={noop} onJoinGroup={noop} onLeaveGroup={noop} onCreateDuel={noop} onAcceptDuel={noop} onOpenAchievements={() => {}} />
      );
    case 'profile':
      return shell(
        <ProfileView profile={profile} onUpdatePreferences={noop} onOpenAchievements={() => {}} onExportData={() => {}} onSignOut={noop} onDeleteAccountData={noop} />
      );
    case 'onboarding':
      return <OnboardingScreen userName="Marina Duarte" onComplete={noop} />;
    case 'login':
      return <LoginScreen />;
    default:
      return shell(
        <HomeView profile={profile} lessons={[lesson]} cards={cards} conversations={[]} activities={[]} publicLeaderboard={leaderboard} groups={[]} unreadNotifications={2} onOpenNotifications={() => {}} onOpenStreak={() => {}} onOpenRanking={() => {}} onOpenAchievements={() => {}} onOpenLesson={() => {}} onGenerateTopicReading={() => {}} onOpenDeck={() => {}} onStartVoice={() => {}} />
      );
  }
}
