import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card,
  type Grade,
} from 'ts-fsrs';
import type { VocabCard } from '../types';

const params = generatorParameters({
  enable_fuzz: true,
  enable_short_term: true,
});

const scheduler = fsrs(params);

export type FsrsRatingKey = 'again' | 'hard' | 'good' | 'easy';

export const RATING_MAP: Record<FsrsRatingKey, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
};

export function normalizeTerm(term: string): string {
  return term
    .trim()
    .toLowerCase()
    .replace(/[.,!?;:"'()[\]]+/g, '')
    .replace(/\s+/g, ' ');
}

export function buildNewVocabCardPayload(input: {
  term: string;
  translation: string;
  contextMeaning?: string;
  example: string;
  pronunciation?: string;
  partOfSpeech?: string;
  sourceLessonId?: string;
  sourceLessonTitle?: string;
}): Omit<VocabCard, 'id' | 'userId' | 'createdAt' | 'updatedAt'> {
  const now = new Date();
  const empty = createEmptyCard(now);
  return {
    term: input.term.trim(),
    normalizedTerm: normalizeTerm(input.term),
    translation: input.translation.trim(),
    contextMeaning: input.contextMeaning?.trim() || undefined,
    example: input.example.trim(),
    pronunciation: input.pronunciation?.trim() || undefined,
    partOfSpeech: input.partOfSpeech?.trim() || undefined,
    sourceLessonId: input.sourceLessonId,
    sourceLessonTitle: input.sourceLessonTitle,
    dueAt: empty.due.getTime(),
    fsrsState: empty.state,
    stability: empty.stability,
    difficulty: empty.difficulty,
    elapsedDays: 0,
    scheduledDays: empty.scheduled_days,
    learningSteps: empty.learning_steps,
    reps: empty.reps,
    lapses: empty.lapses,
    isHardFlag: false,
  };
}

export function toTsFsrsCard(card: VocabCard): Card {
  return {
    due: new Date(card.dueAt),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduled_days: card.scheduledDays,
    learning_steps: card.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.fsrsState as State,
    last_review: card.lastReviewAt ? new Date(card.lastReviewAt) : undefined,
  };
}

export function scheduleVocabCard(card: VocabCard, ratingKey: FsrsRatingKey, now = new Date()) {
  const fsrsCard = toTsFsrsCard(card);
  const grade = RATING_MAP[ratingKey];
  const record = scheduler.next(fsrsCard, now, grade);
  const next = record.card;

  const isHardFlag =
    ratingKey === 'again' ||
    ratingKey === 'hard' ||
    next.lapses > card.lapses ||
    next.difficulty >= 7.5;

  const elapsedDays = card.lastReviewAt
    ? Math.max(0, Math.floor((now.getTime() - card.lastReviewAt) / 86400000))
    : 0;

  return {
    nextFsrs: {
      dueAt: next.due.getTime(),
      lastReviewAt: now.getTime(),
      fsrsState: Number(next.state),
      stability: Number(next.stability.toFixed(4)),
      difficulty: Number(next.difficulty.toFixed(4)),
      elapsedDays,
      scheduledDays: Math.max(0, Math.round(next.scheduled_days)),
      learningSteps: Math.max(0, Math.round(next.learning_steps)),
      reps: Math.max(0, Math.round(next.reps)),
      lapses: Math.max(0, Math.round(next.lapses)),
      isHardFlag: ratingKey === 'easy' ? false : isHardFlag,
    },
    reviewLog: {
      rating: Number(grade),
      stateBefore: Number(card.fsrsState),
      stateAfter: Number(next.state),
      scheduledDays: Math.max(0, Math.round(next.scheduled_days)),
    },
  };
}

export function previewIntervals(card: VocabCard, now = new Date()): Record<FsrsRatingKey, string> {
  const fsrsCard = toTsFsrsCard(card);
  const out = scheduler.repeat(fsrsCard, now);
  return {
    again: formatIntervalPt(now.getTime(), out[Rating.Again].card.due.getTime()),
    hard: formatIntervalPt(now.getTime(), out[Rating.Hard].card.due.getTime()),
    good: formatIntervalPt(now.getTime(), out[Rating.Good].card.due.getTime()),
    easy: formatIntervalPt(now.getTime(), out[Rating.Easy].card.due.getTime()),
  };
}

export function formatIntervalPt(fromMs: number, toMs: number): string {
  const diffMin = Math.max(1, Math.round((toMs - fromMs) / 60000));
  if (diffMin < 60) return `${diffMin} min`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) return `${diffHours} h`;
  const diffDays = Math.round(diffHours / 24);
  if (diffDays === 1) return '1 dia';
  if (diffDays < 30) return `${diffDays} dias`;
  const diffMonths = Math.round(diffDays / 30);
  return diffMonths === 1 ? '1 mês' : `${diffMonths} meses`;
}

export function formatDueDatePt(dueAt: number, now = Date.now()): string {
  if (dueAt <= now) return 'Vencido agora';
  const diffMin = Math.round((dueAt - now) / 60000);
  if (diffMin < 60) return `Em ${diffMin} min`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) return `Em ${diffHours} h`;
  const diffDays = Math.round(diffHours / 24);
  if (diffDays === 1) return 'Amanhã';
  return `Em ${diffDays} dias`;
}

export function getCardStatusLabel(card: VocabCard, now = Date.now()): string {
  if (card.fsrsState === State.New) return 'Novo';
  if (card.dueAt <= now) return 'Para revisar';
  if (card.fsrsState === State.Learning || card.fsrsState === State.Relearning) return 'Aprendendo';
  if (card.scheduledDays >= 14) return 'Dominado';
  return 'Em revisão';
}

export function isCardDue(card: VocabCard, now = Date.now()): boolean {
  return card.fsrsState === State.New || card.dueAt <= now;
}
