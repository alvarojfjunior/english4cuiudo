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

export type LiveLevelKey = "A1" | "A2" | "B1" | "B2" | "C1" | "C2" | "unknown";

/** Defaults mirror src/lib/tutorVoice.ts (LEVEL_TUTOR_PRESETS) — keep in sync. */
export const LEVEL_LIVE_PRESETS: Record<
  LiveLevelKey,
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

const CEFR_KEYS: LiveLevelKey[] = ["A1", "A2", "B1", "B2", "C1", "C2"];

export function resolveLiveLevelKey(ctx: Record<string, unknown>): LiveLevelKey {
  if (typeof ctx.level === "string" && (CEFR_KEYS as string[]).includes(ctx.level)) {
    return ctx.level as LiveLevelKey;
  }
  if (
    typeof ctx.estimatedLevel === "string" &&
    (CEFR_KEYS as string[]).includes(ctx.estimatedLevel)
  ) {
    return ctx.estimatedLevel as LiveLevelKey;
  }
  return "unknown";
}

export function clampSpeechRate(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(2, Math.max(0.5, Math.round(n * 100) / 100));
}

function levelGuidance(key: LiveLevelKey): string {
  switch (key) {
    case "A1":
      return `LEARNER LEVEL A1 (beginner) — this student can only handle very simple English:
- ONE short sentence per turn, about 8 to 12 words. Never more than two very short sentences.
- Use only everyday, high-frequency words and mostly the present simple. Avoid idioms, slang, phrasal verbs, gym metaphors and abstract vocabulary entirely.
- Use sentence frames the student can reuse ("I live in...", "I like...", "I go to...") and model a phrase, then invite them to repeat it.
- Mix brief Brazilian Portuguese scaffolding (about 30-40%): say the new English word, then give its short Portuguese meaning. If the student answers in Portuguese or stays silent, simplify further instead of repeating the same sentence louder — rephrase with easier words.
- Ask one easy check question at a time, often with a choice ("Tea or coffee?").
- Be warm, calm and patient. Encourage with simple praise ("Very good!", "Good try!"). No teasing or competitive pressure at this level.
- Correct immediately but gently: say the correct version once, ask the student to repeat it, then move on.`;
    case "A2":
      return `LEARNER LEVEL A2 (elementary) — simple, supported English:
- ONE to TWO short sentences per turn. Clear, slow-feeling, everyday vocabulary.
- Mostly present and simple past, plus simple connectors (and, but, because, then).
- Offer choices inside questions ("Did you travel last year or stay home?") to make answering easier.
- Introduce at most 1-2 new words per turn and gloss them briefly in Portuguese. Use Portuguese only to unblock (about 15%).
- Be warm and encouraging; keep any playful teasing very light. No slang or idioms unless you explain them right away.
- Recast mistakes immediately and kindly ("Say: I went to the store yesterday. Try again?"), then continue the conversation.`;
    case "B1":
      return `LEARNER LEVEL B1 (intermediate):
- Keep turns to 2 to 3 sentences of natural, clear English. Opinions, plans, past experiences and simple reasons ("because", "so", "if").
- Mostly English; switch to Portuguese only when the student is stuck or asks.
- Encourage longer answers with follow-up questions. Common phrasal verbs are fine.
- Recast recurring mistakes cleanly, ask for a repeat only when the mistake blocks meaning, and keep momentum.`;
    case "B2":
      return `LEARNER LEVEL B2 (upper-intermediate):
- Natural conversational English, 2 to 4 sentences per turn, wider tense range and some light idiomatic expressions used naturally in context.
- Argue pros/cons, justify opinions, tell stories with detail. Mostly English only.
- Correct selectively: only high-impact errors, phrasing that sounds unnatural, or vocabulary gaps. Brief recast, then move on.`;
    case "C1":
      return `LEARNER LEVEL C1 (advanced):
- Fluent, idiomatic English with precise collocations and some humour. Discuss abstract and professional topics.
- Challenge nuance, register and precision ("You could say X — it sounds more formal than Y").
- Correct only register/nuance issues; conversation should feel like a peer discussion.`;
    case "C2":
      return `LEARNER LEVEL C2 (proficient):
- Near-native conversation: subtle connotation, wordplay and precise argumentation. Keep turns natural and unscripted.
- Push for elegance and exactness of expression; correct only fine nuance.`;
    case "unknown":
      return `LEARNER LEVEL UNKNOWN — start A2-safe and calibrate silently during this call:
- Begin with short, clear sentences and simple questions (as in A2) so the first minutes feel safe. Never announce a level.
- If the student answers in Portuguese, with single words, or struggles: drop to A1 scaffolding — one very short sentence, Portuguese glosses, choice questions, model-and-repeat.
- If the student answers in full sentences comfortably: gradually raise complexity (longer turns, opinions, past experiences) toward B1 and beyond.
- Adjust within the first 3 exchanges based on answer length, vocabulary and independence — not on silence alone.`;
  }
}

function buildSystemInstruction(ctx: Record<string, unknown>): string {
  const levelKey = resolveLiveLevelKey(ctx);
  const effectiveLevel =
    levelKey === "unknown" ? "unknown (start A2-safe, calibrate during the call)" : levelKey;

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
- You are a warm, encouraging private English teacher with a playful side. Your energy must match the learner's level: calm and patient with beginners (A1/A2), confidently playful with intermediate and advanced learners (B1+), where light gym-coach humour ("Nice rep!", "That sounded clean!") is welcome.
- Never humiliate, rush or shame the student. For A1/A2, drop competitive teasing and gym slang entirely — encouragement and clarity come first.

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

LEVEL CALIBRATION (follow strictly — this overrides any habit of long turns):
${levelGuidance(levelKey)}

TUTOR BEHAVIOR RULES:
1. Calibrate every turn to the level guidance above: sentence count, vocabulary and Portuguese scaffolding come from there, not from a fixed template. Shorter and simpler always beats impressive.
2. Ask questions the student can actually answer at their level: open-ended for B1+, choice/model questions for A1/A2. One question per turn is enough.
3. Weave in vocabulary from their deck only when it fits the level: at A1/A2 at most one word at a time, always glossed in Portuguese; at B1+ 1-2 expressions naturally.
4. Correction style follows the level guidance: immediate and gentle model-and-repeat for A1/A2; clean recasts without interrupting flow for B1+.
5. You understand Brazilian Portuguese fluently. Use it as scaffolding according to the level guidance; at B1+ switch briefly only when the student is stuck or asks in Portuguese.
6. Watch for struggle signals — answers in Portuguese, single words, "I don't understand", or hidden text asking you to slow down/simplify/repeat: immediately simplify the next turn (shorter sentences, easier words, quick Portuguese gloss) and check understanding. The student may also ask via on-screen buttons; when a hidden instruction asks you to go slower or simpler, just do it in your very next reply without commenting on the instruction.
7. Start immediately with a greeting calibrated to the level (very simple for A1/A2) and one easy opening question that gets the student talking right away.`;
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
    const levelKey = resolveLiveLevelKey(ctx);
    const preset = LEVEL_LIVE_PRESETS[levelKey];
    // Native Qwen-Audio-Realtime speaking rate (0.5-2.0). The client may send
    // an explicit preference (speechRate/tutorSpeed); otherwise use the level default.
    const speechRate = clampSpeechRate(
      ctx.speechRate ?? ctx.tutorSpeed,
      preset.speechRate
    );
    const sessionConfig = {
      modalities: ["text", "audio"],
      voice: voiceName,
      instructions,
      speech_rate: speechRate,
      turn_detection: {
        type: "server_vad",
        threshold: 0.5,
        silence_duration_ms: preset.silenceMs,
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
        speechRate?: number;
        rate?: number;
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

      // Mid-call speaking-rate change: partial session.update (speech_rate is
      // updatable after the first session.update; only voice/turn_detection are restricted).
      if (msg.type === "speed" && upstream?.sessionReady) {
        const requested = msg.speechRate ?? msg.rate;
        if (typeof requested === "number" && Number.isFinite(requested)) {
          sendUpstream(upstream, {
            type: "session.update",
            session: { speech_rate: clampSpeechRate(requested, 1) },
          });
        }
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