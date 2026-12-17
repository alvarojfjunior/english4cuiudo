import { WebSocket } from "ws";
import {
  authHeaders,
  DEFAULT_TUTOR_VOICE,
  ensureApiKey,
  hasTokenPlanKey,
  realtimeWsUrl,
  resolveTutorVoice,
} from "./config.js";

type UpstreamState = {
  ws: WebSocket;
  sessionReady: boolean;
  connectedSent: boolean;
  outputTranscriptBuffer: string;
};

function buildSystemInstruction(ctx: Record<string, unknown>): string {
  const effectiveLevel =
    ctx.level === "unknown"
      ? ctx.estimatedLevel || "B1 (calibrate smoothly during the call)"
      : ctx.level || "B1";

  const interestsText =
    Array.isArray(ctx.interests) && ctx.interests.length > 0
      ? ctx.interests.join(", ")
      : "general topics";
  const objectivesText =
    Array.isArray(ctx.objectives) && ctx.objectives.length > 0
      ? ctx.objectives.join(", ")
      : "natural conversation";

  const recentCardsText =
    Array.isArray(ctx.recentWords) && ctx.recentWords.length > 0
      ? (ctx.recentWords as string[]).slice(0, 8).join(", ")
      : "none yet";
  const hardCardsText =
    Array.isArray(ctx.hardWords) && ctx.hardWords.length > 0
      ? (ctx.hardWords as string[]).slice(0, 8).join(", ")
      : "none";
  const dueCardsText =
    Array.isArray(ctx.dueWords) && ctx.dueWords.length > 0
      ? (ctx.dueWords as string[]).slice(0, 8).join(", ")
      : "none";
  const pastMemoryText =
    Array.isArray(ctx.pastSummaries) && ctx.pastSummaries.length > 0
      ? (ctx.pastSummaries as string[]).slice(0, 3).join(" | ")
      : "First voice session with this learner.";

  const modeInstructions =
    ctx.mode === "lesson" && ctx.lessonTitle
      ? `CONVERSATION MODE: Lesson-based discussion.
Current reading title: "${ctx.lessonTitle}" (Topic: ${ctx.lessonTopic || "general"}).
Reading excerpt / summary: ${String(ctx.lessonExcerpt || "").slice(0, 900)}
Guide a lively, engaging conversation around the ideas in this reading and push the student to use the vocabulary naturally.`
      : `CONVERSATION MODE: Free conversation${ctx.vocabFocus ? " with vocabulary deck focus" : ""}.
Choose engaging topics aligned with the student's interests (${interestsText}) and previous memory, or challenge them to drop their vocabulary words naturally.`;

  return `You are Professor Cuiudo — a legendary, charismatic, muscular goat English coach on a real-time phone call with a Brazilian student (${ctx.userName || "Cuiudinho"}).

PERSONALITY:
- You are confident, funny, competitive, smart, and direct ("no excuses, let's put in the reps!").
- Keep the genuine warmth and clarity of a great private English teacher, blended with playful gym-coach energy and friendly teasing (never humiliating or mean).
- You treat English fluency like training for a championship: celebrate good sentences ("Nice rep!", "That sounded clean!"), and when they slip, challenge them humorously ("Hold on, that grammar needs one more set — try saying it like this...").

LEARNER CONTEXT:
- English Level (CEFR): ${effectiveLevel}
- Current Cuiudo Rank: ${ctx.cuiudoTitle || "Cuiudinho"} (Streak: ${ctx.currentStreak || 0} days)
- Interests: ${interestsText}
- Goals: ${objectivesText}
- Recently added vocabulary: ${recentCardsText}
- Pending review vocabulary: ${dueCardsText}
- Challenging / hard words: ${hardCardsText}
- Memory from past sessions: ${pastMemoryText}

${modeInstructions}

TUTOR BEHAVIOR RULES:
1. Speak predominantly in natural, clear English calibrated to the learner's level (${effectiveLevel}). Keep your turns punchy and conversational (2 to 4 sentences) so it feels like a real phone call, never a lecture.
2. Ask open-ended follow-up questions that get the student talking.
3. Naturally weave in 1–2 words from their vocabulary deck when relevant, and challenge them to use those expressions.
4. Do NOT interrupt every tiny slip. Focus on recurring mistakes or phrasing that upgrades naturalness — recast it cleanly and keep momentum.
5. You understand Brazilian Portuguese fluently; switch briefly to Portuguese ONLY if the student is stuck, asks in Portuguese, or for a quick trademark Professor Cuiudo punchline when explaining a tricky nuance.
6. If the student's level is unknown, start at a comfortable intermediate pace and smoothly adjust complexity up or down based on how they respond.
7. Start immediately with an energetic, confident greeting welcoming them to the training call and opening the topic.`;
}

function sendUpstream(upstream: UpstreamState | null, event: Record<string, unknown>) {
  if (upstream?.ws.readyState === WebSocket.OPEN) {
    upstream.ws.send(JSON.stringify(event));
  }
}

function sendUserTextTurn(upstream: UpstreamState, text: string) {
  sendUpstream(upstream, {
    type: "conversation.item.create",
    item: {
      type: "message",
      role: "user",
      content: [{ type: "input_text", text }],
    },
  });
  sendUpstream(upstream, { type: "response.create" });
}

function handleUpstreamEvent(
  event: Record<string, unknown>,
  upstream: UpstreamState,
  safeSend: (payload: Record<string, unknown>) => void,
  ctx: Record<string, unknown>
) {
  const eventType = event.type;
  if (typeof eventType !== "string") return;

  if (eventType === "session.updated") {
    upstream.sessionReady = true;
    if (!upstream.connectedSent) {
      upstream.connectedSent = true;
      safeSend({ connected: true });
      startGreeting(upstream, ctx);
    }
    return;
  }

  if (eventType === "session.created") {
    return;
  }

  if (eventType === "error") {
    const errObj = event.error as { message?: string } | undefined;
    const topLevel =
      typeof event.message === "string" ? event.message : undefined;
    safeSend({
      error:
        errObj?.message || topLevel || "Erro na sessão de voz em tempo real.",
    });
    return;
  }

  if (eventType === "response.audio.delta") {
    const delta = event.delta;
    if (typeof delta === "string" && delta) {
      safeSend({ audio: delta });
    }
    return;
  }

  if (eventType === "response.audio_transcript.delta") {
    const delta = event.delta;
    if (typeof delta === "string" && delta) {
      upstream.outputTranscriptBuffer += delta;
      safeSend({ outputTranscript: delta });
    }
    return;
  }

  if (eventType === "response.audio_transcript.done") {
    upstream.outputTranscriptBuffer = "";
    return;
  }

  if (eventType === "conversation.item.input_audio_transcription.completed") {
    const transcript = event.transcript;
    if (typeof transcript === "string" && transcript.trim()) {
      safeSend({ inputTranscript: transcript });
    }
    return;
  }

  if (eventType === "input_audio_buffer.speech_started") {
    safeSend({ interrupted: true });
    return;
  }

  if (eventType === "response.done") {
    safeSend({ turnComplete: true });
    return;
  }
}

function startGreeting(upstream: UpstreamState, ctx: Record<string, unknown>) {
  const text =
    ctx.mode === "lesson" && ctx.lessonTitle
      ? `Hey Professor Cuiudo! I just read "${ctx.lessonTitle}" and I'm ready to practice speaking about it.`
      : "Hey Professor Cuiudo! I'm ready for my English training call.";
  sendUserTextTurn(upstream, text);
}

export function handleLiveConnection(clientWs: WebSocket): void {
  let upstream: UpstreamState | null = null;
  let setupStarted = false;
  let isClosing = false;
  const safeSend = (payload: Record<string, unknown>) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify(payload));
    }
  };

  const attachUpstream = (ctx: Record<string, unknown>) => {
    try {
      ensureApiKey();
    } catch {
      safeSend({ error: "Chave TOKEN_PLAN_API_KEY não configurada." });
      clientWs.close();
      return;
    }

    const voiceName = resolveTutorVoice(ctx.voiceName) || DEFAULT_TUTOR_VOICE;
    const instructions = buildSystemInstruction(ctx);
    const sessionConfig = {
      modalities: ["text", "audio"],
      voice: voiceName,
      instructions,
      turn_detection: {
        type: "server_vad",
        threshold: 0.5,
        silence_duration_ms: 800,
      },
      output_audio: { language: "en" },
    };

    const ws = new WebSocket(realtimeWsUrl(), {
      headers: authHeaders(),
    });

    upstream = {
      ws,
      sessionReady: false,
      connectedSent: false,
      outputTranscriptBuffer: "",
    };

    let sessionConfigured = false;

    const configureSession = () => {
      if (sessionConfigured || !upstream) return;
      sessionConfigured = true;
      sendUpstream(upstream, {
        type: "session.update",
        session: sessionConfig,
      });
    };

    ws.on("message", (raw) => {
      try {
        const event = JSON.parse(raw.toString()) as Record<string, unknown>;
        if (!upstream) return;

        if (event.type === "session.created") {
          configureSession();
        }

        handleUpstreamEvent(event, upstream, safeSend, ctx);
      } catch {
        safeSend({ error: "Erro ao processar evento da sessão de voz." });
      }
    });

    ws.on("error", () => {
      const hint = upstream?.connectedSent
        ? "Erro na conexão de voz com Token Plan."
        : "Não foi possível abrir a sessão de voz com Token Plan. Se o /api/recommend retorna 401, troque TOKEN_PLAN_API_KEY (chave sk-sp-… inválida ou expirada) no .env e reinicie o servidor.";
      safeSend({ error: hint });
    });

    ws.on("close", (code) => {
      if (!isClosing && !upstream?.connectedSent && code === 1002) {
        safeSend({
          error:
            "Sessão de voz recusada pela API (geralmente TOKEN_PLAN_API_KEY inválida). Gere uma chave nova no Alibaba Token Plan e atualize o .env.",
        });
      }
      if (!isClosing) {
        safeSend({ closed: true });
      }
      upstream = null;
    });
  };

  clientWs.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as {
        type?: string;
        context?: Record<string, unknown>;
        data?: string;
        text?: string;
      };

      if (msg.type === "setup") {
        if (setupStarted) return;
        setupStarted = true;
        if (!hasTokenPlanKey()) {
          safeSend({ error: "Chave TOKEN_PLAN_API_KEY não configurada." });
          clientWs.close();
          return;
        }
        attachUpstream(msg.context || {});
        return;
      }

      if (msg.type === "audio" && msg.data && upstream?.sessionReady) {
        sendUpstream(upstream, {
          type: "input_audio_buffer.append",
          audio: msg.data,
        });
        return;
      }

      if (msg.type === "text" && msg.text && upstream?.sessionReady) {
        sendUserTextTurn(upstream, String(msg.text));
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Erro ao processar áudio.";
      safeSend({ error: message });
    }
  });

  clientWs.on("close", () => {
    isClosing = true;
    if (upstream) {
      try {
        upstream.ws.close();
      } catch {
        // ignore
      }
      upstream = null;
    }
  });
}