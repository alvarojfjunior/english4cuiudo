import type {
  AiRecommendation,
  CefrLevel,
  ConversationCorrection,
  TranscriptEntry,
  TutorVoice,
  WordExplanation,
} from '../types';
import { auth } from './firebase';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Faça login para usar a IA.');
  }
  const idToken = await user.getIdToken();
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erro na requisição (${res.status})`);
  }
  return data as T;
}

export interface GeneratedReadingResponse {
  title: string;
  topic: string;
  level: CefrLevel;
  estimatedMinutes: number;
  paragraphs: string[];
  vocabularyHighlights: string[];
}

export function generateReading(payload: {
  level: string;
  estimatedLevel?: string;
  interests: string[];
  objectives: string[];
  customObjective?: string;
  customTopic?: string;
  recentTitles: string[];
  learningWords: string[];
}) {
  return postJson<GeneratedReadingResponse>('/api/reading/generate', payload);
}

export function explainWordInContext(payload: {
  selection: string;
  sentenceContext: string;
  articleTitle: string;
  userLevel: string;
}) {
  return postJson<WordExplanation>('/api/reading/explain', payload);
}

export function synthesizeSpeech(payload: { text: string; voice: TutorVoice; rate?: number }) {
  return postJson<{ audioBase64: string; mimeType: string }>('/api/tts', payload);
}

/** Plays a short tutor sample at the given native speaking rate. Falls back to SpeechSynthesis. */
export async function playTutorSample(text: string, voice: TutorVoice, rate: number): Promise<void> {
  try {
    const res = await synthesizeSpeech({ text, voice, rate });
    const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
    await audio.play();
  } catch {
    if ('speechSynthesis' in window) {
      const utt = new SpeechSynthesisUtterance(text);
      utt.lang = 'en-US';
      utt.rate = rate;
      window.speechSynthesis.speak(utt);
    }
  }
}

export interface ConversationSummaryResponse {
  topics: string[];
  practicedVocabulary: string[];
  corrections: ConversationCorrection[];
  improvements: string[];
  nextSuggestions: string[];
  summaryText: string;
  estimatedCefrLevel?: CefrLevel;
  eligibleForXp?: boolean;
  userTurns?: number;
}

export function generateConversationSummary(payload: {
  mode: 'lesson' | 'free';
  lessonTitle?: string;
  durationSeconds: number;
  transcript: TranscriptEntry[];
  userLevel: string;
  targetVocab: string[];
}) {
  return postJson<ConversationSummaryResponse>('/api/conversation/summary', payload);
}

export function fetchRecommendation(payload: {
  level: string;
  estimatedLevel?: string;
  interests: string[];
  dueCardsCount: number;
  lastLesson: {
    title: string;
    readingCompleted: boolean;
    vocabPracticed: boolean;
    conversationCompleted: boolean;
  } | null;
  recentSummaries: string[];
}) {
  return postJson<AiRecommendation>('/api/recommend', payload);
}
