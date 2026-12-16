import "dotenv/config";
import express from "express";
import http from "http";
import path from "path";
import fs from "fs";
import { WebSocketServer, WebSocket } from "ws";
import { GoogleGenAI, Modality, type LiveServerMessage } from "@google/genai";

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

const apiKey = process.env.GEMINI_API_KEY || "";

const ai = new GoogleGenAI({
  apiKey,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const audioAi = new GoogleGenAI({
  apiKey,
  apiVersion: "v1beta",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const liveAi = new GoogleGenAI({
  apiKey,
  apiVersion: "v1beta",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } },
});

const SERVER_XP_RULES = {
  READING_COMPLETED: 25,
  CARD_REVIEW: 1,
  CARD_DAILY_XP_CAP: 25,
  CONVERSATION_ELIGIBLE: 20,
  CONVERSATION_MIN_SECONDS: 180,
  CONVERSATION_MIN_USER_TURNS: 5,
  DAILY_MISSION: 10,
  ALL_DAILY_MISSIONS_BONUS: 15,
};

function ensureApiKey(res: express.Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({
      error: "Chave GEMINI_API_KEY não configurada no servidor.",
    });
    return false;
  }
  return true;
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes("403") || msg.includes("PERMISSION_DENIED") || msg.includes("API_KEY_INVALID")) {
    return {
      status: 403,
      message: "Erro de autenticação com a API Gemini. Verifique sua chave em Settings > Secrets.",
    };
  }
  if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "Limite temporário da API Gemini atingido. Tente novamente em instantes.",
    };
  }
  return {
    status: 500,
    message: msg || "Erro interno ao processar requisição com IA.",
  };
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, hasKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.get("/api/gamification/config", (_req, res) => {
    res.json({ xpRules: SERVER_XP_RULES });
  });

  // 1. Generate personalized interactive English reading
  app.post("/api/reading/generate", async (req, res) => {
    if (!ensureApiKey(res)) return;
    try {
      const {
        level = "B1",
        estimatedLevel,
        interests = [],
        objectives = [],
        customObjective = "",
        customTopic = "",
        recentTitles = [],
        learningWords = [],
      } = req.body ?? {};

      const effectiveLevel =
        level === "unknown" ? estimatedLevel || "B1" : level;

      const interestStr =
        Array.isArray(interests) && interests.length > 0
          ? interests.join(", ")
          : "everyday life, fitness, culture, and technology";
      const objectiveStr =
        Array.isArray(objectives) && objectives.length > 0
          ? objectives.join(", ")
          : "general fluency";
      const avoidStr =
        Array.isArray(recentTitles) && recentTitles.length > 0
          ? `Avoid repeating these recent topics/titles: ${recentTitles.slice(0, 6).join("; ")}.`
          : "";
      const vocabStr =
        Array.isArray(learningWords) && learningWords.length > 0
          ? `If natural, organically weave 2 to 4 of these words the learner is studying into the text: ${learningWords.slice(0, 8).join(", ")}.`
          : "";

      const topicFocus = customTopic
        ? `Specific topic requested by the learner: "${String(customTopic).slice(0, 140)}".`
        : `Choose a compelling, specific angle inspired by the learner's interests (${interestStr}).`;

      const prompt = `Create an engaging, authentic, magazine-quality English reading passage tailored for a Brazilian learner.

Learner profile:
- Target CEFR level: ${effectiveLevel}
- Interests: ${interestStr}
- Goals: ${objectiveStr} ${customObjective ? `(${String(customObjective).slice(0, 200)})` : ""}
- ${topicFocus}
- ${avoidStr}
- ${vocabStr}

Writing guidelines:
- Write 4 to 6 cohesive, well-paced paragraphs in natural, idiomatic English appropriate for CEFR ${effectiveLevel}.
- Never sound like a dry school textbook or exercise sheet; write like a thoughtful modern essay, feature story, cultural chronicle, or practical real-world piece.
- Choose a crisp, memorable English title.
- Estimate realistic reading time in minutes (integer between 2 and 7).
- Pick 5 to 8 useful vocabulary words or multi-word expressions actually present in the text for vocabularyHighlights.`;

      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        input: prompt,
        system_instruction:
          "You are an expert English editor and language coach creating engaging, natural reading materials calibrated to CEFR levels.",
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              title: { type: "string" },
              topic: { type: "string" },
              level: {
                type: "string",
                enum: ["A1", "A2", "B1", "B2", "C1", "C2"],
              },
              estimatedMinutes: { type: "integer" },
              paragraphs: {
                type: "array",
                items: { type: "string" },
              },
              vocabularyHighlights: {
                type: "array",
                items: { type: "string" },
              },
            },
            required: [
              "title",
              "topic",
              "level",
              "estimatedMinutes",
              "paragraphs",
              "vocabularyHighlights",
            ],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text || "{}");
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 2. Contextual word/expression explanation in Brazilian Portuguese
  app.post("/api/reading/explain", async (req, res) => {
    if (!ensureApiKey(res)) return;
    try {
      const {
        selection,
        sentenceContext = "",
        articleTitle = "",
        userLevel = "B1",
      } = req.body ?? {};

      if (!selection || typeof selection !== "string") {
        res.status(400).json({ error: "Selecione uma palavra ou expressão." });
        return;
      }

      const cleanSelection = selection.trim().slice(0, 140);
      const cleanContext = String(sentenceContext).trim().slice(0, 600);

      const prompt = `Explain the English word or expression "${cleanSelection}" for a Brazilian Portuguese-speaking learner (CEFR ${userLevel}).
Article title: "${String(articleTitle).slice(0, 160)}"
Sentence context: "${cleanContext}"

Requirements:
- "term": clean base or surface form in English (preserve phrasal verbs or multi-word expressions if selected).
- "translation": natural, accurate Brazilian Portuguese translation specifically for how it is used in this sentence (avoid literal mistranslations).
- "contextMeaning": concise 1-2 sentence explanation in Brazilian Portuguese of the nuance/meaning inside this exact sentence.
- "pronunciation": IPA transcription plus a brief, intuitive pronunciation tip for Brazilians if helpful (e.g. "/ˈʃɛdjuːl/ (shé-djul)").
- "partOfSpeech": grammatical class in Portuguese when relevant (e.g. "Verbo frasal", "Substantivo", "Expressão idiomática", "Adjetivo").
- "example": one additional natural, practical English sentence using the same word/expression in a similar sense.`;

      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        input: prompt,
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              term: { type: "string" },
              translation: { type: "string" },
              contextMeaning: { type: "string" },
              pronunciation: { type: "string" },
              partOfSpeech: { type: "string" },
              example: { type: "string" },
            },
            required: [
              "term",
              "translation",
              "contextMeaning",
              "pronunciation",
              "partOfSpeech",
              "example",
            ],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text || "{}");
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. Gemini Text-to-Speech for natural English narration
  app.post("/api/tts", async (req, res) => {
    if (!ensureApiKey(res)) return;
    try {
      const { text, voice = "Fenrir" } = req.body ?? {};
      if (!text || typeof text !== "string" || !text.trim()) {
        res.status(400).json({ error: "Texto para narração inválido." });
        return;
      }

      const allowedVoices = ["Puck", "Charon", "Kore", "Fenrir", "Zephyr"];
      const safeVoice = allowedVoices.includes(voice) ? voice : "Fenrir";
      const cleanText = text.trim().slice(0, 3000);

      const interaction = await audioAi.interactions.create({
        model: "gemini-3.8-flash-lite-tts",
        input: [
          {
            type: "text",
            text: cleanText,
            annotations: [
              {
                type: "speech_metadata",
                style: "Natural, confident, clear English narrator with steady pacing",
              },
            ],
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [
            {
              language: "en-US",
              voice: safeVoice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: "Não foi possível gerar o áudio da narração." });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || "audio/wav",
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 4. Generate post-conversation summary and Professor Cuiudo feedback
  app.post("/api/conversation/summary", async (req, res) => {
    if (!ensureApiKey(res)) return;
    try {
      const {
        mode = "free",
        lessonTitle = "",
        durationSeconds = 0,
        transcript = [],
        userLevel = "unknown",
        targetVocab = [],
      } = req.body ?? {};

      const safeDuration = Math.max(0, Math.round(Number(durationSeconds) || 0));
      const userTurns = Array.isArray(transcript)
        ? transcript.filter((t: { role?: string; text?: string }) => t.role === "user" && String(t.text || "").trim().length > 0).length
        : 0;
      const eligibleForXp =
        safeDuration >= SERVER_XP_RULES.CONVERSATION_MIN_SECONDS &&
        userTurns >= SERVER_XP_RULES.CONVERSATION_MIN_USER_TURNS;

      const transcriptText = Array.isArray(transcript)
        ? transcript
            .map((t: { role?: string; text?: string }) =>
              `${t.role === "user" ? "Student" : "Professor Cuiudo"}: ${String(t.text || "")}`
            )
            .join("\n")
            .slice(0, 12000)
        : "";

      if (!transcriptText.trim()) {
        res.json({
          topics: [lessonTitle || "Aquecimento rápido"],
          practicedVocabulary: [],
          corrections: [],
          improvements: ["Sessão encerrada antes de registrar falas suficientes para análise."],
          nextSuggestions: ["Fale pelo menos 5 frases em 3 minutos na próxima chamada para garantir XP e streak."],
          summaryText:
            "Papo reto: você desligou antes mesmo de suar a camisa. Volta lá e manda pelo menos 3 minutos de conversa!",
          eligibleForXp: false,
          userTurns,
        });
        return;
      }

      const prompt = `Analyze this English voice training call between a Brazilian learner (declared level: ${userLevel}) and Professor Cuiudo (their confident, funny, direct, athletic goat English coach).
Mode: ${mode === "lesson" ? `Based on reading "${lessonTitle}"` : "Free conversation"}
Duration: ${safeDuration} seconds
User turns: ${userTurns}
Target vocabulary from deck/lesson: ${Array.isArray(targetVocab) ? targetVocab.slice(0, 15).join(", ") : ""}

Transcript:
${transcriptText}

Produce a helpful summary in Brazilian Portuguese keeping Professor Cuiudo's voice (confident, funny, direct, motivating like a gym coach, never demeaning):
- "topics": 1 to 4 short topics discussed (in Portuguese).
- "practicedVocabulary": up to 10 English words/expressions the student actively used or practiced.
- "corrections": up to 5 most important, high-impact language corrections from the student's speech (each with "original" in English, "corrected" in natural English, and "explanationPt" concisely in Brazilian Portuguese).
- "improvements": 2 to 3 constructive points to improve (in Portuguese, direct coach tone).
- "nextSuggestions": 2 to 3 concrete suggestions for the next training session (in Portuguese).
- "summaryText": a concise 2-3 sentence verdict from Professor Cuiudo in Portuguese capturing what was discussed, praising real effort, or teasing lightly if the call was super short.`;

      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        input: prompt,
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              topics: { type: "array", items: { type: "string" } },
              practicedVocabulary: { type: "array", items: { type: "string" } },
              corrections: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    original: { type: "string" },
                    corrected: { type: "string" },
                    explanationPt: { type: "string" },
                  },
                  required: ["original", "corrected", "explanationPt"],
                },
              },
              improvements: { type: "array", items: { type: "string" } },
              nextSuggestions: { type: "array", items: { type: "string" } },
              summaryText: { type: "string" },
              estimatedCefrLevel: {
                type: "string",
                enum: ["A1", "A2", "B1", "B2", "C1", "C2"],
              },
            },
            required: [
              "topics",
              "practicedVocabulary",
              "corrections",
              "improvements",
              "nextSuggestions",
              "summaryText",
              "estimatedCefrLevel",
            ],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text || "{}");
      res.json({
        ...parsed,
        eligibleForXp,
        userTurns,
      });
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // 5. Lightweight AI recommendation with Professor Cuiudo personality
  app.post("/api/recommend", async (req, res) => {
    if (!ensureApiKey(res)) return;
    try {
      const {
        level = "B1",
        estimatedLevel,
        interests = [],
        dueCardsCount = 0,
        lastLesson = null,
        recentSummaries = [],
      } = req.body ?? {};

      const effectiveLevel = level === "unknown" ? estimatedLevel || "B1" : level;
      const prompt = `You are Professor Cuiudo, a charismatic, funny, competitive muscular goat English coach. Suggest the single best next English training activity for your student right now.
- Level: ${effectiveLevel}
- Interests: ${Array.isArray(interests) ? interests.join(", ") : "geral"}
- Pending FSRS cards due: ${dueCardsCount}
- Last lesson: ${lastLesson ? `"${lastLesson.title}" (readingDone=${lastLesson.readingCompleted}, vocabDone=${lastLesson.vocabPracticed}, voiceDone=${lastLesson.conversationCompleted})` : "None yet"}
- Recent conversation notes: ${Array.isArray(recentSummaries) ? recentSummaries.slice(0, 2).join(" | ") : "None"}

Respond in Brazilian Portuguese with Professor Cuiudo's direct, punchy, witty coach tone (never insulting):
- "actionType": "reading" | "vocab" | "conversation"
- "headline": short motivating action headline (max 8 words, e.g. "Bora matar esse deck antes que esfrie")
- "reason": 1 punchy sentence explaining why this is the smart play right now
- "suggestedTopic": a fresh, specific English topic idea if they pick reading or free conversation.`;

      const interaction = await ai.interactions.create({
        model: "gemini-3.5-flash-lite",
        input: prompt,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              actionType: {
                type: "string",
                enum: ["reading", "vocab", "conversation"],
              },
              headline: { type: "string" },
              reason: { type: "string" },
              suggestedTopic: { type: "string" },
            },
            required: ["actionType", "headline", "reason", "suggestedTopic"],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text || "{}");
      res.json(parsed);
    } catch (err) {
      const { status, message } = formatGeminiError(err);
      res.status(status).json({ error: message });
    }
  });

  // Vite dev middleware or static dist serving
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexFile = path.join(distDir, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build not found");
      }
    });
  }

  const server = http.createServer(app);

  // WebSocket server for Gemini Live API (/api/live)
  const wss = new WebSocketServer({ server, path: "/api/live" });

  wss.on("connection", (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isClosing = false;

    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    clientWs.on("message", async (raw) => {
      try {
        const msg = JSON.parse(raw.toString());

        if (msg.type === "setup") {
          if (!process.env.GEMINI_API_KEY) {
            safeSend({ error: "Chave GEMINI_API_KEY não configurada." });
            clientWs.close();
            return;
          }

          const ctx = msg.context || {};
          const effectiveLevel =
            ctx.level === "unknown"
              ? ctx.estimatedLevel || "B1 (calibrate smoothly during the call)"
              : ctx.level || "B1";

          const allowedVoices = ["Puck", "Charon", "Kore", "Fenrir", "Zephyr"];
          const voiceName = allowedVoices.includes(ctx.voiceName) ? ctx.voiceName : "Fenrir";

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
              ? ctx.recentWords.slice(0, 8).join(", ")
              : "none yet";
          const hardCardsText =
            Array.isArray(ctx.hardWords) && ctx.hardWords.length > 0
              ? ctx.hardWords.slice(0, 8).join(", ")
              : "none";
          const dueCardsText =
            Array.isArray(ctx.dueWords) && ctx.dueWords.length > 0
              ? ctx.dueWords.slice(0, 8).join(", ")
              : "none";
          const pastMemoryText =
            Array.isArray(ctx.pastSummaries) && ctx.pastSummaries.length > 0
              ? ctx.pastSummaries.slice(0, 3).join(" | ")
              : "First voice session with this learner.";

          const modeInstructions =
            ctx.mode === "lesson" && ctx.lessonTitle
              ? `CONVERSATION MODE: Lesson-based discussion.
Current reading title: "${ctx.lessonTitle}" (Topic: ${ctx.lessonTopic || "general"}).
Reading excerpt / summary: ${String(ctx.lessonExcerpt || "").slice(0, 900)}
Guide a lively, engaging conversation around the ideas in this reading and push the student to use the vocabulary naturally.`
              : `CONVERSATION MODE: Free conversation${ctx.vocabFocus ? " with vocabulary deck focus" : ""}.
Choose engaging topics aligned with the student's interests (${interestsText}) and previous memory, or challenge them to drop their vocabulary words naturally.`;

          const systemInstruction = `You are Professor Cuiudo — a legendary, charismatic, muscular goat English coach on a real-time phone call with a Brazilian student (${ctx.userName || "Cuiudinho"}).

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

          liveSession = await liveAi.live.connect({
            model: "gemini-4-live",
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              systemInstruction,
            },
            callbacks: {
              onopen: () => {
                safeSend({ connected: true });
              },
              onmessage: (message: LiveServerMessage) => {
                const content = message.serverContent;
                if (!content) return;

                if (content.interrupted) {
                  safeSend({ interrupted: true });
                }

                if (content.inputTranscription?.text) {
                  safeSend({ inputTranscript: content.inputTranscription.text });
                }

                if (content.outputTranscription?.text) {
                  safeSend({ outputTranscript: content.outputTranscription.text });
                }

                for (const part of content.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    safeSend({ audio: part.inlineData.data });
                  }
                }

                if (content.turnComplete) {
                  safeSend({ turnComplete: true });
                }
              },
              onerror: (err: unknown) => {
                const msgText = err instanceof Error ? err.message : "Erro na sessão de voz Gemini Live.";
                safeSend({ error: msgText });
              },
              onclose: () => {
                if (!isClosing) {
                  safeSend({ closed: true });
                }
              },
            },
          });

          liveSession.sendRealtimeInput({
            text:
              ctx.mode === "lesson" && ctx.lessonTitle
                ? `Hey Professor Cuiudo! I just read "${ctx.lessonTitle}" and I'm ready to practice speaking about it.`
                : "Hey Professor Cuiudo! I'm ready for my English training call.",
          });
        } else if (msg.type === "audio" && msg.data && liveSession) {
          liveSession.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        } else if (msg.type === "text" && msg.text && liveSession) {
          liveSession.sendRealtimeInput({
            text: String(msg.text),
          });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Erro ao processar áudio.";
        safeSend({ error: message });
      }
    });

    clientWs.on("close", () => {
      isClosing = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore close errors
        }
        liveSession = null;
      }
    });
  });

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`ENGLISH 4 CUIUDO server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
