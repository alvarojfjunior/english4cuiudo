import type {
  DailyActivity,
  NotificationPrefs,
  UserProfile,
} from '../types';
import type { FluumiVariant } from '../components/FluumiBlob';

export const AVATAR_OPTIONS: { id: string; label: string; variant: FluumiVariant }[] = [
  { id: 'fluumi_pink', label: 'Fluumi rosa', variant: 'pink' },
  { id: 'fluumi_olive', label: 'Fluumi menta', variant: 'olive' },
  { id: 'fluumi_blue', label: 'Fluumi lavanda', variant: 'blue' },
  { id: 'fluumi_forest', label: 'Fluumi manteiga', variant: 'forest' },
  { id: 'fluumi_cream', label: 'Fluumi creme', variant: 'cream' },
];

// Centralized XP & Anti-Farming Rules
export const XP_CONFIG = {
  READING_COMPLETED: 25,
  CARD_REVIEW: 1,
  CARD_DAILY_XP_CAP: 25, // Max XP/day from card reviews (max 1 XP per distinct card per day)
  CONVERSATION_ELIGIBLE: 20,
  CONVERSATION_MIN_SECONDS: 180, // 3 minutes
  CONVERSATION_MIN_USER_TURNS: 5,
  DAILY_MISSION: 10,
  ALL_DAILY_MISSIONS_BONUS: 15,
  WEEKLY_CHALLENGE_DEFAULT: 50,
} as const;

export interface FluumiLevelDef {
  level: number;
  title: string;
  minXp: number;
  maxXp: number | null;
  badgeCode: string;
  accentColor: string;
  evolutionMessage: string;
}

export const FLUUMI_LEVELS: FluumiLevelDef[] = [
  {
    level: 1,
    title: 'Semente',
    minXp: 0,
    maxXp: 149,
    badgeCode: '01',
    accentColor: '#7B61C9',
    evolutionMessage: 'Bem-vindo! Você plantou a primeira palavrinha. O Fluumi vai cuidar dela com você.',
  },
  {
    level: 2,
    title: 'Broto',
    minXp: 150,
    maxXp: 399,
    badgeCode: '02',
    accentColor: '#55803F',
    evolutionMessage: 'Olha só: já está brotando ritmo. Um passinho de cada vez, sem pressa.',
  },
  {
    level: 3,
    title: 'Bolinha',
    minXp: 400,
    maxXp: 899,
    badgeCode: '03',
    accentColor: '#BE185D',
    evolutionMessage: 'Pequena ainda, mas já tem forma de conversa. Você está indo muito bem.',
  },
  {
    level: 4,
    title: 'Fluumi',
    minXp: 900,
    maxXp: 1799,
    badgeCode: '04',
    accentColor: '#C2185B',
    evolutionMessage: 'Você já conversa de verdade! O Fluumi tem orgulho dessa fase.',
  },
  {
    level: 5,
    title: 'Confiante',
    minXp: 1800,
    maxXp: 3199,
    badgeCode: '05',
    accentColor: '#B0527A',
    evolutionMessage: 'Sua voz já sai sem pedir desculpa. Continua assim, no seu ritmo.',
  },
  {
    level: 6,
    title: 'Fluente',
    minXp: 3200,
    maxXp: 5499,
    badgeCode: '06',
    accentColor: '#2B1F24',
    evolutionMessage: 'As palavras vêm no seu tempo, do seu jeito. Que bonito de ver.',
  },
  {
    level: 7,
    title: 'Natural',
    minXp: 5500,
    maxXp: null,
    badgeCode: '07',
    accentColor: '#A8741A',
    evolutionMessage: 'Inglês com gosto de você! Parabéns por cada passinho até aqui.',
  },
];

export function getLevelInfoForXp(totalXp: number): {
  current: FluumiLevelDef;
  next: FluumiLevelDef | null;
  xpIntoLevel: number;
  xpNeededForNext: number;
  progressPercent: number;
} {
  const safeXp = Math.max(0, Math.floor(totalXp));
  let current = FLUUMI_LEVELS[0];
  for (const lvl of FLUUMI_LEVELS) {
    if (safeXp >= lvl.minXp) {
      current = lvl;
    }
  }
  const next = FLUUMI_LEVELS.find((l) => l.level === current.level + 1) || null;
  if (!next) {
    return {
      current,
      next: null,
      xpIntoLevel: safeXp - current.minXp,
      xpNeededForNext: 0,
      progressPercent: 100,
    };
  }
  const span = next.minXp - current.minXp;
  const xpIntoLevel = safeXp - current.minXp;
  const progressPercent = Math.min(100, Math.max(0, Math.round((xpIntoLevel / span) * 100)));
  return {
    current,
    next,
    xpIntoLevel,
    xpNeededForNext: Math.max(0, next.minXp - safeXp),
    progressPercent,
  };
}

export interface DailyMissionDef {
  id: 'reading' | 'deck' | 'voice';
  title: string;
  description: string;
  target: number;
  xp: number;
}

export const DAILY_MISSIONS: DailyMissionDef[] = [
  {
    id: 'reading',
    title: 'Uma historinha',
    description: 'Leia um texto curtinho em inglês',
    target: 1,
    xp: XP_CONFIG.DAILY_MISSION,
  },
  {
    id: 'deck',
    title: 'Palavrinhas do dia',
    description: 'Revise 5 palavras guardadas',
    target: 5,
    xp: XP_CONFIG.DAILY_MISSION,
  },
  {
    id: 'voice',
    title: 'Uma conversinha',
    description: 'Converse com o Fluumi por 3+ min (5+ falas)',
    target: 1,
    xp: XP_CONFIG.DAILY_MISSION,
  },
];

export interface WeeklyChallengeDef {
  id: string;
  title: string;
  description: string;
  metric: 'readings' | 'cards' | 'conversations' | 'activeDays';
  target: number;
  xpReward: number;
}

export const WEEKLY_CHALLENGES: WeeklyChallengeDef[] = [
  {
    id: 'wc_readings_5',
    title: 'Semana de histórias',
    description: 'Conclua 5 historinhas nesta semana',
    metric: 'readings',
    target: 5,
    xpReward: 60,
  },
  {
    id: 'wc_cards_50',
    title: 'Memória afiada',
    description: 'Revise 50 palavras guardadas nesta semana',
    metric: 'cards',
    target: 50,
    xpReward: 50,
  },
  {
    id: 'wc_voice_3',
    title: 'Conversas que ficam',
    description: 'Faça 3 conversas com o Fluumi nesta semana',
    metric: 'conversations',
    target: 3,
    xpReward: 70,
  },
  {
    id: 'wc_days_5',
    title: 'De dia em dia',
    description: 'Pratique inglês em 5 dias diferentes da semana',
    metric: 'activeDays',
    target: 5,
    xpReward: 80,
  },
];

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  category: 'streak' | 'reading' | 'deck' | 'voice' | 'ranking';
  rarity: 'comum' | 'rara' | 'lendaria';
  xpReward: number;
  target: number;
  metric:
    | 'longestStreak'
    | 'totalReadings'
    | 'totalCards'
    | 'totalConversations'
    | 'overtakeCount'
    | 'podiumCount';
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'streak_3',
    name: 'Primeiros dias',
    description: 'Mantenha 3 dias consecutivos de prática.',
    category: 'streak',
    rarity: 'comum',
    xpReward: 15,
    target: 3,
    metric: 'longestStreak',
  },
  {
    id: 'streak_7',
    name: 'Uma semana juntos',
    description: 'Complete 7 dias consecutivos de prática.',
    category: 'streak',
    rarity: 'rara',
    xpReward: 35,
    target: 7,
    metric: 'longestStreak',
  },
  {
    id: 'streak_14',
    name: 'Ritmo constante',
    description: 'Complete 14 dias seguidos, no seu ritmo.',
    category: 'streak',
    rarity: 'rara',
    xpReward: 60,
    target: 14,
    metric: 'longestStreak',
  },
  {
    id: 'streak_30',
    name: 'Dia após dia',
    description: 'Complete 30 dias seguidos de prática real.',
    category: 'streak',
    rarity: 'lendaria',
    xpReward: 120,
    target: 30,
    metric: 'longestStreak',
  },
  {
    id: 'streak_60',
    name: 'Hábitos que ficam',
    description: 'Complete 60 dias consecutivos de prática.',
    category: 'streak',
    rarity: 'lendaria',
    xpReward: 200,
    target: 60,
    metric: 'longestStreak',
  },
  {
    id: 'streak_100',
    name: 'Cem dias de você',
    description: 'Complete 100 dias seguidos de prática gentil.',
    category: 'streak',
    rarity: 'lendaria',
    xpReward: 350,
    target: 100,
    metric: 'longestStreak',
  },
  {
    id: 'readings_10',
    name: 'Grande leitor',
    description: 'Conclua 10 historinhas em inglês.',
    category: 'reading',
    rarity: 'rara',
    xpReward: 50,
    target: 10,
    metric: 'totalReadings',
  },
  {
    id: 'cards_100',
    name: 'Colecionador de palavras',
    description: 'Revise 100 palavras guardadas.',
    category: 'deck',
    rarity: 'rara',
    xpReward: 50,
    target: 100,
    metric: 'totalCards',
  },
  {
    id: 'voice_5',
    name: 'Voz solta',
    description: 'Complete 5 conversas com o Fluumi.',
    category: 'voice',
    rarity: 'rara',
    xpReward: 60,
    target: 5,
    metric: 'totalConversations',
  },
  {
    id: 'ahead_3',
    name: 'Passando à frente',
    description: 'Ultrapasse 3 pessoas no ranking semanal.',
    category: 'ranking',
    rarity: 'rara',
    xpReward: 45,
    target: 3,
    metric: 'overtakeCount',
  },
  {
    id: 'podium_top3',
    name: 'No pódio',
    description: 'Chegue ao top 3 do ranking com pontos válidos.',
    category: 'ranking',
    rarity: 'lendaria',
    xpReward: 100,
    target: 1,
    metric: 'podiumCount',
  },
];

export const STREAK_MILESTONES = [3, 7, 14, 30, 60, 100] as const;

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  overtaken: true,
  challenges: true,
  achievements: true,
  streak: true,
  levelUp: true,
};

export const FLUUMI_QUOTES = {
  homeGreetings: [
    'Oi! Que bom te ver por aqui.',
    'Pronto para uma conversinha em inglês?',
    'Um passinho de cada vez — e você já está indo bem.',
    'O Fluumi guardou umas palavrinhas para você.',
  ],
  streakAlive: [
    'Sua sequência está viva. Um dia de cada vez.',
    'Constância gentil é o que faz a língua criar raiz.',
    'Mais um dia cuidando do seu inglês.',
  ],
  overtakePrompt: (name: string, diff: number) =>
    `Faltam só ${diff} XP para você passar ${name}. Uma historinha ou uma conversa rapidinha já chega lá!`,
  readingDone: [
    'Leitura terminada! Olha você entendendo tudo.',
    'Muito bem! Mais umas palavrinhas guardadas.',
  ],
  voiceLobby: [
    'Oi! Eu sou o Fluumi. Vamos conversar sem pressa nenhuma?',
    'Pode errar à vontade aqui comigo. É assim que a gente aprende.',
  ],
  deckDone: [
    'Tudo revisado por hoje. Sua memória agradece.',
    'Palavrinhas guardadas — e lembradas na hora certa.',
  ],
  emptyRanking:
    'Chame quem você gosta para um grupinho. Aprender junto deixa tudo mais leve — e os dias, mais divertidos.',
};

// Timezone-aware date & ISO week helpers
export function getUserTimezone(profile?: Partial<UserProfile> | null): string {
  if (profile?.timezone) return profile.timezone;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';
  } catch {
    return 'America/Sao_Paulo';
  }
}

export function getDateKeyInTz(date = new Date(), tz = getUserTimezone()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback below
  }
  return date.toISOString().slice(0, 10);
}

export function getPreviousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

export function getIsoWeekKey(date = new Date(), tz = getUserTimezone()): string {
  const dateKey = getDateKeyInTz(date, tz);
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getWeekDateKeys(weekKey: string): string[] {
  // Returns Mon..Sun YYYY-MM-DD keys for the given YYYY-Www
  const match = /^(\d{4})-W(\d{2})$/.exec(weekKey);
  if (!match) return [];
  const year = Number(match[1]);
  const week = Number(match[2]);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const mondayWeek1 = new Date(jan4);
  mondayWeek1.setUTCDate(jan4.getUTCDate() - jan4Day + 1);
  const targetMonday = new Date(mondayWeek1);
  targetMonday.setUTCDate(mondayWeek1.getUTCDate() + (week - 1) * 7);
  const keys: string[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(targetMonday);
    d.setUTCDate(targetMonday.getUTCDate() + i);
    keys.push(d.toISOString().slice(0, 10));
  }
  return keys;
}

export function computeEffectiveStreak(
  storedStreak: number,
  lastQualifyingDate: string | undefined,
  todayKey: string
): number {
  if (!lastQualifyingDate || storedStreak <= 0) return 0;
  if (lastQualifyingDate === todayKey) return storedStreak;
  const yesterdayKey = getPreviousDateKey(todayKey);
  if (lastQualifyingDate === yesterdayKey) return storedStreak;
  return 0;
}

export function computeEffectiveWeeklyXp(
  profile: Pick<UserProfile, 'weeklyXp' | 'weekKey'>,
  currentWeekKey: string
): number {
  if (!profile.weekKey || profile.weekKey !== currentWeekKey) return 0;
  return Math.max(0, profile.weeklyXp || 0);
}

export function isQualifyingActivity(activity: Partial<DailyActivity>): boolean {
  return (
    (activity.readingsCompleted || 0) >= 1 ||
    (activity.cardsReviewed || 0) >= 5 ||
    Boolean(activity.qualifyingConversationDone)
  );
}

export function getAchievementProgressValue(
  def: AchievementDef,
  stats: {
    longestStreak: number;
    totalReadings: number;
    totalCards: number;
    totalConversations: number;
    overtakeCount: number;
    podiumCount: number;
  }
): number {
  switch (def.metric) {
    case 'longestStreak':
      return stats.longestStreak;
    case 'totalReadings':
      return stats.totalReadings;
    case 'totalCards':
      return stats.totalCards;
    case 'totalConversations':
      return stats.totalConversations;
    case 'overtakeCount':
      return stats.overtakeCount;
    case 'podiumCount':
      return stats.podiumCount;
  }
}

export function getPlayerNickname(profile: UserProfile): string {
  return (profile.nickname || profile.displayName || 'Você').trim();
}
