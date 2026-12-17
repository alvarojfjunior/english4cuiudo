export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const MODELS = {
  text: "qwen3.8-flash",
  tts: "qwen-audio-3.0-tts-plus",
  realtime: "qwen-audio-3.0-realtime-plus",
} as const;

export const DEFAULT_TUTOR_VOICE = "longanlufeng";

/** Maps legacy Gemini voice ids to the single supported Token Plan voice. */
export function resolveTutorVoice(_voice: unknown): string {
  return DEFAULT_TUTOR_VOICE;
}

export function tokenPlanBaseUrl(): string {
  return (
    process.env.TOKEN_PLAN_BASE_URL?.replace(/\/$/, "") ||
    "https://token-plan.ap-southeast-1.maas.aliyuncs.com"
  );
}

export function chatCompletionsUrl(): string {
  return `${tokenPlanBaseUrl()}/compatible-mode/v1/chat/completions`;
}

export function ttsUrl(): string {
  return `${tokenPlanBaseUrl()}/api/v1/services/audio/tts/SpeechSynthesizer`;
}

export function realtimeWsUrl(): string {
  const base = tokenPlanBaseUrl().replace(/^http/, "ws");
  return `${base}/api-ws/v1/realtime?model=${encodeURIComponent(MODELS.realtime)}`;
}

export function hasTokenPlanKey(): boolean {
  return Boolean(process.env.TOKEN_PLAN_API_KEY?.trim());
}

export function ensureApiKey(): void {
  if (!hasTokenPlanKey()) {
    throw new ApiError(500, "Chave TOKEN_PLAN_API_KEY não configurada no servidor.");
  }
}

export function authHeaders(): Record<string, string> {
  return {
    Authorization: `Bearer ${process.env.TOKEN_PLAN_API_KEY || ""}`,
  };
}

export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  if (
    msg.includes("401") ||
    msg.includes("403") ||
    msg.includes("InvalidApiKey") ||
    msg.includes("invalid_api_key")
  ) {
    return new ApiError(
      403,
      "Erro de autenticação com a API Token Plan. Verifique TOKEN_PLAN_API_KEY no servidor."
    );
  }
  if (msg.includes("429") || msg.includes("rate limit")) {
    return new ApiError(
      429,
      "Limite temporário da API Token Plan atingido. Tente novamente em instantes."
    );
  }
  return new ApiError(500, msg || "Erro interno ao processar requisição com IA.");
}