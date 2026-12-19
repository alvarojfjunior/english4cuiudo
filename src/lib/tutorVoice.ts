import type { CefrLevel, TutorVoice, UserLevelChoice, UserProfile } from '../types';

export const DEFAULT_TUTOR_VOICE: TutorVoice = 'longanlufeng';

/** Maps legacy Gemini voice ids and unknown values to the Token Plan voice. */
export function normalizeTutorVoice(_voice: unknown): TutorVoice {
  return DEFAULT_TUTOR_VOICE;
}

/**
 * Per-level tutor speaking defaults. Mirrors LEVEL_LIVE_PRESETS in
 * api/_lib/token-plan/live.ts — keep the two in sync.
 * `speechRate` maps to the native Qwen APIs (realtime `speech_rate`,
 * TTS `input.rate`, both 0.5–2.0). `silenceMs` is the server VAD pause
 * tolerated before the tutor resumes — beginners need more thinking time.
 */
export const LEVEL_TUTOR_PRESETS: Record<
  CefrLevel | 'unknown',
  { speechRate: number; silenceMs: number }
> = {
  A1: { speechRate: 0.75, silenceMs: 2000 },
  A2: { speechRate: 0.85, silenceMs: 1500 },
  B1: { speechRate: 0.95, silenceMs: 1000 },
  B2: { speechRate: 1.0, silenceMs: 800 },
  C1: { speechRate: 1.0, silenceMs: 800 },
  C2: { speechRate: 1.05, silenceMs: 800 },
  unknown: { speechRate: 0.85, silenceMs: 1500 },
};

export const TUTOR_SPEED_MIN = 0.6;
export const TUTOR_SPEED_MAX = 1.3;

export function clampTutorSpeed(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.min(TUTOR_SPEED_MAX, Math.max(TUTOR_SPEED_MIN, Math.round(n * 100) / 100));
}

export function effectiveLevelKey(
  level: UserLevelChoice | undefined,
  estimatedLevel?: CefrLevel
): CefrLevel | 'unknown' {
  if (level && level !== 'unknown') return level;
  return estimatedLevel ?? 'unknown';
}

/** The speed the tutor should use: explicit user preference wins, else level default. */
export function resolveTutorSpeed(
  profile: Pick<UserProfile, 'level' | 'estimatedLevel' | 'tutorSpeed'>
): number {
  if (typeof profile.tutorSpeed === 'number' && Number.isFinite(profile.tutorSpeed)) {
    return clampTutorSpeed(profile.tutorSpeed);
  }
  return LEVEL_TUTOR_PRESETS[effectiveLevelKey(profile.level, profile.estimatedLevel)].speechRate;
}

export function tutorSpeedLabel(speed: number): string {
  if (speed <= 0.8) return 'Devagar';
  if (speed <= 0.92) return 'Calmo';
  if (speed <= 1.08) return 'Natural';
  return 'Rápido';
}
