import {
  ApiError,
  authHeaders,
  DEFAULT_TUTOR_VOICE,
  ensureApiKey,
  MODELS,
  resolveTutorVoice,
  toApiError,
  ttsUrl,
} from "./config.js";

type Body = Record<string, unknown>;

export async function synthesizeSpeech(body: Body) {
  ensureApiKey();
  try {
    const { text, voice, rate, speechRate } = body ?? {};
    if (!text || typeof text !== "string" || !text.trim()) {
      throw new ApiError(400, "Texto para narração inválido.");
    }

    const safeVoice = resolveTutorVoice(voice) || DEFAULT_TUTOR_VOICE;
    const cleanText = text.trim().slice(0, 3000);
    // Native Qwen TTS speaking rate (0.5-2.0), pitch-preserving — unlike client playbackRate.
    const rawRate = typeof rate === "number" ? rate : speechRate;
    const safeRate =
      typeof rawRate === "number" && Number.isFinite(rawRate)
        ? Math.min(2, Math.max(0.5, Math.round(rawRate * 100) / 100))
        : undefined;

    const formats: { format: string; mimeType: string }[] = [
      { format: "wav", mimeType: "audio/wav" },
      { format: "mp3", mimeType: "audio/mpeg" },
    ];

    let lastError: string | null = null;

    for (const { format, mimeType } of formats) {
      const res = await fetch(ttsUrl(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders(),
        },
        body: JSON.stringify({
          model: MODELS.tts,
          input: {
            text: cleanText,
            voice: safeVoice,
            format,
            sample_rate: 22050,
            ...(safeRate !== undefined ? { rate: safeRate } : {}),
          },
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        message?: string;
        code?: string;
        output?: { audio?: { url?: string } };
      };

      if (!res.ok) {
        lastError = payload.message || res.statusText;
        continue;
      }

      const audioUrl = payload.output?.audio?.url;
      if (!audioUrl) {
        lastError = "URL de áudio ausente na resposta.";
        continue;
      }

      const audioRes = await fetch(audioUrl);
      if (!audioRes.ok) {
        lastError = "Falha ao baixar o áudio gerado.";
        continue;
      }

      const buffer = Buffer.from(await audioRes.arrayBuffer());
      return {
        audioBase64: buffer.toString("base64"),
        mimeType,
      };
    }

    throw new ApiError(502, lastError || "Não foi possível gerar o áudio da narração.");
  } catch (err) {
    throw toApiError(err);
  }
}