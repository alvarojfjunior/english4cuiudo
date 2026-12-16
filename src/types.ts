export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export type UserLevelChoice = CefrLevel | 'unknown';
export type ThemePreference = 'light' | 'dark' | 'system';
export type TutorVoice = 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';

export const PRESET_INTERESTS = [
  'Tecnologia e inteligência artificial',
  'Negócios e empreendedorismo',
  'Viagens e turismo',
  'Filmes e séries',
  'Jogos e entretenimento',
  'Esportes',
  'Ciência',
  'Cultura e história',
  'Relacionamentos e vida cotidiana',
  'Gastronomia',
  'Finanças e investimentos',
] as const;

export const PRESET_OBJECTIVES = [
  'Trabalho e carreira',
  'Viagens internacionais',
  'Conversação no dia a dia',
  'Desenvolvimento pessoal',
  'Consumo de conteúdo em inglês',
  'Estudos e certificações',
] as const;

export const TUTOR_VOICES: { id: TutorVoice; label: string; description: string }[] = [
  { id: 'Fenrir', label: 'Fenrir', description: 'Firme, energético e direto ao ponto (estilo Cuiudo)' },
  { id: 'Charon', label: 'Charon', description: 'Grave, confiante e pausado' },
  { id: 'Puck', label: 'Puck', description: 'Expressivo, leve e dinâmico' },
  { id: 'Zephyr', label: 'Zephyr', description: 'Natural, equilibrado e claro' },
  { id: 'Kore', label: 'Kore', description: 'Calmo, articulado e didático' },
];

export const LEVEL_LABELS: Record<UserLevelChoice, { code: string; title: string; subtitle: string }> = {
  A1: { code: 'A1', title: 'Iniciante', subtitle: 'Frases simples e vocabulário básico do cotidiano' },
  A2: { code: 'A2', title: 'Básico', subtitle: 'Comunicação direta sobre rotinas e temas familiares' },
  B1: { code: 'B1', title: 'Intermediário', subtitle: 'Opiniões, experiências e textos de interesse pessoal' },
  B2: { code: 'B2', title: 'Intermediário avançado', subtitle: 'Fluência natural em discussões e artigos complexos' },
  C1: { code: 'C1', title: 'Avançado', subtitle: 'Nuances idiomáticas, argumentos e linguagem profissional' },
  C2: { code: 'C2', title: 'Proficiente', subtitle: 'Domínio amplo, sutil e espontâneo do idioma' },
  unknown: {
    code: '?',
    title: 'Não sei identificar meu nível',
    subtitle: 'O Professor Cuiudo calibra a dificuldade conforme você pratica',
  },
};

export interface NotificationPrefs {
  overtaken: boolean;
  challenges: boolean;
  achievements: boolean;
  streak: boolean;
  levelUp: boolean;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  nickname?: string;
  avatarId?: string;
  email: string;
  photoURL?: string;
  level: UserLevelChoice;
  estimatedLevel?: CefrLevel;
  interests: string[];
  objectives: string[];
  customObjective?: string;
  onboardingCompleted: boolean;
  preferredVoice: TutorVoice;
  theme: ThemePreference;
  lastLessonId?: string;
  totalReadingsCompleted: number;
  totalConversations: number;
  totalCardsReviewed: number;
  // Gamification & progression
  totalXp?: number;
  weeklyXp?: number;
  weekKey?: string;
  cuiudoLevel?: number;
  cuiudoTitle?: string;
  currentStreak?: number;
  longestStreak?: number;
  lastQualifyingDate?: string;
  timezone?: string;
  mogCount?: number;
  podiumCount?: number;
  unlockedAchievements?: string[];
  soundEnabled?: boolean;
  soundVolume?: number;
  notificationPrefs?: NotificationPrefs;
  publicLeaderboardOptIn?: boolean;
  activeGroupIds?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Lesson {
  id: string;
  userId: string;
  title: string;
  topic: string;
  level: CefrLevel;
  estimatedMinutes: number;
  paragraphs: string[];
  vocabularyHighlights: string[];
  readingCompleted: boolean;
  vocabPracticed: boolean;
  conversationCompleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VocabCard {
  id: string;
  userId: string;
  term: string;
  normalizedTerm: string;
  translation: string;
  contextMeaning?: string;
  example: string;
  pronunciation?: string;
  partOfSpeech?: string;
  sourceLessonId?: string;
  sourceLessonTitle?: string;
  dueAt: number;
  lastReviewAt?: number;
  fsrsState: number;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  isHardFlag: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ConversationCorrection {
  original: string;
  corrected: string;
  explanationPt: string;
}

export interface TranscriptEntry {
  role: 'user' | 'tutor';
  text: string;
}

export interface ConversationSession {
  id: string;
  userId: string;
  mode: 'lesson' | 'free';
  lessonId?: string;
  lessonTitle?: string;
  durationSeconds: number;
  topics: string[];
  practicedVocabulary: string[];
  corrections: ConversationCorrection[];
  improvements: string[];
  nextSuggestions: string[];
  summaryText: string;
  transcript: TranscriptEntry[];
  createdAt?: unknown;
}

export interface WordExplanation {
  term: string;
  translation: string;
  contextMeaning: string;
  pronunciation: string;
  partOfSpeech: string;
  example: string;
}

export interface AiRecommendation {
  actionType: 'reading' | 'vocab' | 'conversation';
  headline: string;
  reason: string;
  suggestedTopic: string;
}

export interface DailyActivity {
  dateKey: string;
  userId: string;
  readingsCompleted: number;
  cardsReviewed: number;
  cardXpEarned: number;
  reviewedCardIds: string[];
  conversationsCompleted: number;
  qualifyingConversationDone: boolean;
  qualifiedForStreak: boolean;
  missionsCompleted: string[];
  allMissionsBonusClaimed: boolean;
  xpEarnedToday: number;
  updatedAt?: unknown;
}

export interface XpEvent {
  id: string;
  userId: string;
  source:
    | 'reading'
    | 'card_review'
    | 'conversation'
    | 'mission'
    | 'mission_bonus'
    | 'challenge'
    | 'achievement';
  amount: number;
  description: string;
  dateKey: string;
  weekKey: string;
  createdAt?: unknown;
}

export interface AchievementRecord {
  id: string;
  userId: string;
  achievementId: string;
  unlockedAt: unknown;
  xpAwarded: number;
}

export interface AppNotification {
  id: string;
  userId: string;
  type: 'mog_overtook' | 'mog_overtaken' | 'challenge' | 'achievement' | 'streak' | 'level_up';
  title: string;
  message: string;
  read: boolean;
  createdAt?: unknown;
}

export interface LeaderboardEntry {
  uid: string;
  nickname: string;
  avatarId: string;
  photoURL?: string;
  cuiudoLevel: number;
  cuiudoTitle: string;
  totalXp: number;
  weeklyXp: number;
  weekKey: string;
  currentStreak: number;
  longestStreak: number;
  totalReadingsCompleted: number;
  totalCardsReviewed: number;
  totalConversations: number;
  mogCount: number;
  isPublic: boolean;
  updatedAt?: unknown;
}

export interface CompetitionGroup {
  id: string;
  name: string;
  description: string;
  inviteCode: string;
  ownerId: string;
  memberCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GroupMember {
  uid: string;
  groupId: string;
  nickname: string;
  avatarId: string;
  photoURL?: string;
  cuiudoLevel: number;
  cuiudoTitle: string;
  totalXp: number;
  weeklyXp: number;
  weekKey: string;
  currentStreak: number;
  totalReadingsCompleted: number;
  totalCardsReviewed: number;
  totalConversations: number;
  role: 'owner' | 'member';
  joinedAt?: unknown;
  updatedAt?: unknown;
}

export interface GroupDuel {
  id: string;
  groupId: string;
  creatorId: string;
  creatorName: string;
  opponentId?: string;
  opponentName?: string;
  goalType: 'readings' | 'cards' | 'conversations' | 'xp';
  goalTarget: number;
  creatorProgress: number;
  opponentProgress: number;
  rewardXp: number;
  weekKey: string;
  status: 'open' | 'active' | 'completed';
  winnerId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GroupFeedEvent {
  id: string;
  groupId: string;
  type: 'mog' | 'level_up' | 'duel_won' | 'joined';
  actorUid: string;
  actorName: string;
  targetUid?: string;
  targetName?: string;
  message: string;
  weekKey: string;
  createdAt?: unknown;
}

export interface XpRewardToast {
  id: string;
  amount: number;
  reason: string;
  leveledUpTo?: { level: number; title: string; message: string };
  unlockedAchievements?: { id: string; name: string; xp: number }[];
  moggedNames?: string[];
  streakUpdatedTo?: number;
}

export type AppTab = 'home' | 'readings' | 'deck' | 'ranking' | 'voice' | 'profile';
