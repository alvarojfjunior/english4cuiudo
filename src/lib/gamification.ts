import type {
  DailyActivity,
  NotificationPrefs,
  UserProfile,
} from '../types';

import heroImg from '../assets/images/cuiudo_trainer_hero_1797451950906.jpg';
import pointImg from '../assets/images/cuiudo_welcome_point_1797451951738.jpg';
import headsetImg from '../assets/images/cuiudo_voice_headset_1797451950717.jpg';
import crownImg from '../assets/images/cuiudo_champion_crown_1797451952373.jpg';
import bustImg from '../assets/images/cuiudo_avatar_bust_1797451952939.jpg';

export const CUIUDO_MEDIA = {
  hero: heroImg,
  pointing: pointImg,
  headset: headsetImg,
  crown: crownImg,
  avatarBust: bustImg,
} as const;

export const AVATAR_OPTIONS = [
  { id: 'cuiudo_bust', label: 'Escudo Cuiudo', image: bustImg },
  { id: 'cuiudo_hero', label: 'Treinador Brabo', image: heroImg },
  { id: 'cuiudo_point', label: 'Foco Total', image: pointImg },
  { id: 'cuiudo_crown', label: 'Rei do Pódio', image: crownImg },
  { id: 'cuiudo_headset', label: 'Voz Lendária', image: headsetImg },
] as const;

export function getAvatarUrl(avatarId?: string, photoURL?: string): string {
  if (avatarId === 'google' && photoURL) return photoURL;
  const found = AVATAR_OPTIONS.find((a) => a.id === avatarId);
  return found ? found.image : bustImg;
}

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

export interface CuiudoLevelDef {
  level: number;
  title: string;
  minXp: number;
  maxXp: number | null;
  badgeCode: string;
  accentColor: string;
  evolutionMessage: string;
}

export const CUIUDO_LEVELS: CuiudoLevelDef[] = [
  {
    level: 1,
    title: 'Recruta',
    minXp: 0,
    maxXp: 149,
    badgeCode: 'NV 01',
    accentColor: '#9CA3AF',
    evolutionMessage: 'Bem-vindo à arena, Recruta. Menos desculpa, mais inglês!',
  },
  {
    level: 2,
    title: 'Cuiudinho',
    minXp: 150,
    maxXp: 399,
    badgeCode: 'NV 02',
    accentColor: '#FF8A00',
    evolutionMessage: 'Agora você é oficialmente um Cuiudinho. O chifre começou a apontar!',
  },
  {
    level: 3,
    title: 'Aprendiz de Cuiudo',
    minXp: 400,
    maxXp: 899,
    badgeCode: 'NV 03',
    accentColor: '#FF8A00',
    evolutionMessage: 'Aprendiz de Cuiudo! Tá pegando ritmo na leitura e na conversa.',
  },
  {
    level: 4,
    title: 'Cuiudo Intermediário',
    minXp: 900,
    maxXp: 1799,
    badgeCode: 'NV 04',
    accentColor: '#FFC043',
    evolutionMessage: 'Cuiudo Intermediário! Já tá dando trabalho no grupo, cabra.',
  },
  {
    level: 5,
    title: 'Cuiudo Avançado',
    minXp: 1800,
    maxXp: 3199,
    badgeCode: 'NV 05',
    accentColor: '#FFC043',
    evolutionMessage: 'Cuiudo Avançado! Agora você tá em outro patamar, cabra!',
  },
  {
    level: 6,
    title: 'Cuiudo Supremo',
    minXp: 3200,
    maxXp: 5499,
    badgeCode: 'NV 06',
    accentColor: '#DAAF37',
    evolutionMessage: 'Cuiudo Supremo! Poucos chegam nesse peso pesado do inglês.',
  },
  {
    level: 7,
    title: 'Cuiudo Lendário',
    minXp: 5500,
    maxXp: null,
    badgeCode: 'LENDA',
    accentColor: '#DAAF37',
    evolutionMessage: 'CUIUDO LENDÁRIO! Você zerou a disciplina e honrou o Professor Cuiudo!',
  },
];

export function getLevelInfoForXp(totalXp: number): {
  current: CuiudoLevelDef;
  next: CuiudoLevelDef | null;
  xpIntoLevel: number;
  xpNeededForNext: number;
  progressPercent: number;
} {
  const safeXp = Math.max(0, Math.floor(totalXp));
  let current = CUIUDO_LEVELS[0];
  for (const lvl of CUIUDO_LEVELS) {
    if (safeXp >= lvl.minXp) {
      current = lvl;
    }
  }
  const next = CUIUDO_LEVELS.find((l) => l.level === current.level + 1) || null;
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
    title: 'Leitor Brabo',
    description: 'Conclua 1 leitura em inglês',
    target: 1,
    xp: XP_CONFIG.DAILY_MISSION,
  },
  {
    id: 'deck',
    title: 'Deck em Dia',
    description: 'Revise 5 flashcards',
    target: 5,
    xp: XP_CONFIG.DAILY_MISSION,
  },
  {
    id: 'voice',
    title: 'Papo Reto',
    description: 'Converse por 3+ min (5+ falas)',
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
    title: 'Maratona de Leitura',
    description: 'Conclua 5 leituras nesta semana',
    metric: 'readings',
    target: 5,
    xpReward: 60,
  },
  {
    id: 'wc_cards_50',
    title: 'Memória de Ferro',
    description: 'Revise 50 flashcards nesta semana',
    metric: 'cards',
    target: 50,
    xpReward: 50,
  },
  {
    id: 'wc_voice_3',
    title: 'Trocação Franca',
    description: 'Faça 3 conversas válidas com o Professor Cuiudo',
    metric: 'conversations',
    target: 3,
    xpReward: 70,
  },
  {
    id: 'wc_days_5',
    title: 'Semana Sem Arregar',
    description: 'Treine inglês em 5 dias diferentes da semana',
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
    | 'mogCount'
    | 'podiumCount';
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'streak_3',
    name: 'Aquecimento Feito',
    description: 'Mantenha 3 dias consecutivos de treinamento.',
    category: 'streak',
    rarity: 'comum',
    xpReward: 15,
    target: 3,
    metric: 'longestStreak',
  },
  {
    id: 'streak_7',
    name: 'Sequência de Guerra',
    description: 'Complete 7 dias consecutivos de treinamento.',
    category: 'streak',
    rarity: 'rara',
    xpReward: 35,
    target: 7,
    metric: 'longestStreak',
  },
  {
    id: 'streak_14',
    name: 'Chifre Afiado',
    description: 'Complete 14 dias seguidos sem falhar.',
    category: 'streak',
    rarity: 'rara',
    xpReward: 60,
    target: 14,
    metric: 'longestStreak',
  },
  {
    id: 'streak_30',
    name: 'Cuiudo Consistente',
    description: 'Complete 30 dias seguidos de prática real.',
    category: 'streak',
    rarity: 'lendaria',
    xpReward: 120,
    target: 30,
    metric: 'longestStreak',
  },
  {
    id: 'streak_60',
    name: 'Disciplina de Ferro',
    description: 'Complete 60 dias consecutivos de treinamento.',
    category: 'streak',
    rarity: 'lendaria',
    xpReward: 200,
    target: 60,
    metric: 'longestStreak',
  },
  {
    id: 'streak_100',
    name: 'Lenda Imbatível',
    description: 'Complete 100 dias seguidos sem perder a sequência.',
    category: 'streak',
    rarity: 'lendaria',
    xpReward: 350,
    target: 100,
    metric: 'longestStreak',
  },
  {
    id: 'readings_10',
    name: 'Leitor Brabo',
    description: 'Conclua 10 leituras em inglês.',
    category: 'reading',
    rarity: 'rara',
    xpReward: 50,
    target: 10,
    metric: 'totalReadings',
  },
  {
    id: 'cards_100',
    name: 'Dono do Deck',
    description: 'Revise 100 flashcards no sistema FSRS.',
    category: 'deck',
    rarity: 'rara',
    xpReward: 50,
    target: 100,
    metric: 'totalCards',
  },
  {
    id: 'voice_5',
    name: 'Voz de Cuiudo',
    description: 'Complete 5 conversações com o Professor Cuiudo.',
    category: 'voice',
    rarity: 'rara',
    xpReward: 60,
    target: 5,
    metric: 'totalConversations',
  },
  {
    id: 'mog_3',
    name: 'Mogador',
    description: 'Ultrapasse 3 concorrentes no ranking.',
    category: 'ranking',
    rarity: 'rara',
    xpReward: 45,
    target: 3,
    metric: 'mogCount',
  },
  {
    id: 'podium_top3',
    name: 'Rei do Pódio',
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

export const PROFESSOR_QUOTES = {
  homeGreetings: [
    'Fala, cuiudinho. Bora treinar?',
    'Papo reto: menos desculpa, mais inglês.',
    'A barra não se levanta sozinha. Qual é o treino de hoje?',
    'Chegou na arena! Hora de deixar seu inglês pesado.',
  ],
  streakAlive: [
    'Seu streak tá vivo, cabra. Não deixa esfriar!',
    'Constância é o que separa o recruta do Cuiudo Lendário.',
    'Mais um dia pago na conta do cuiudismo.',
  ],
  overtakePrompt: (name: string, diff: number) =>
    `Faltam apenas ${diff} XP para você mogar ${name}. Vai deixar?`,
  readingDone: [
    'Boa, cabra! Leitura devorada. Mais vocabulário na veia.',
    'Aí sim! Leu até o fim sem pular série.',
  ],
  voiceLobby: [
    'Papo reto: seu inglês ainda precisa de academia. Liga aí e bora conversar!',
    'Sem medo de errar, cuiudinho. Errou aqui, acertou na vida real.',
  ],
  deckDone: [
    'Deck zerado! Memória blindada no FSRS.',
    'Essa pronúncia e esse vocabulário já estão subindo de carga.',
  ],
  emptyRanking: 'Chama a galera pro grupo, cabra! Treinar sozinho é fácil — quero ver segurar o pódio com os amigos.',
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
    mogCount: number;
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
    case 'mogCount':
      return stats.mogCount;
    case 'podiumCount':
      return stats.podiumCount;
  }
}

export function getPlayerNickname(profile: UserProfile): string {
  return (profile.nickname || profile.displayName || 'Cuiudinho').trim();
}
