import type { TutorVoice } from '../types';

export const DEFAULT_TUTOR_VOICE: TutorVoice = 'longanlufeng';

/** Maps legacy Gemini voice ids and unknown values to the Token Plan voice. */
export function normalizeTutorVoice(_voice: unknown): TutorVoice {
  return DEFAULT_TUTOR_VOICE;
}