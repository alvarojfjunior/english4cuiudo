import { SERVER_XP_RULES } from "../gamification-server.js";
import { ApiError, ensureApiKey, toApiError } from "./config.js";
import { chatJson } from "./chat.js";

type Body = Record<string, unknown>;

export async function generateReading(body: Body) {
  ensureApiKey();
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
    } = body ?? {};

    const effectiveLevel = level === "unknown" ? estimatedLevel || "B1" : level;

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

    return await chatJson({
      system:
        "You are an expert English editor and language coach creating engaging, natural reading materials calibrated to CEFR levels.",
      user: prompt,
      schemaName: "reading_passage",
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
    });
  } catch (err) {
    throw toApiError(err);
  }
}

export async function explainWord(body: Body) {
  ensureApiKey();
  try {
    const {
      selection,
      sentenceContext = "",
      articleTitle = "",
      userLevel = "B1",
    } = body ?? {};

    if (!selection || typeof selection !== "string") {
      throw new ApiError(400, "Selecione uma palavra ou expressão.");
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

    return await chatJson({
      system: "You help Brazilian learners understand English vocabulary in context. Reply in the JSON schema only.",
      user: prompt,
      schemaName: "word_explanation",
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
    });
  } catch (err) {
    throw toApiError(err);
  }
}

export async function summarizeConversation(body: Body) {
  ensureApiKey();
  try {
    const {
      mode = "free",
      lessonTitle = "",
      durationSeconds = 0,
      transcript = [],
      userLevel = "unknown",
      targetVocab = [],
    } = body ?? {};

    const safeDuration = Math.max(0, Math.round(Number(durationSeconds) || 0));
    const userTurns = Array.isArray(transcript)
      ? transcript.filter(
          (t: { role?: string; text?: string }) =>
            t.role === "user" && String(t.text || "").trim().length > 0
        ).length
      : 0;
    const eligibleForXp =
      safeDuration >= SERVER_XP_RULES.CONVERSATION_MIN_SECONDS &&
      userTurns >= SERVER_XP_RULES.CONVERSATION_MIN_USER_TURNS;

    const transcriptText = Array.isArray(transcript)
      ? transcript
          .map((t: { role?: string; text?: string }) =>
            `${t.role === "user" ? "Student" : "Fluumi"}: ${String(t.text || "")}`
          )
          .join("\n")
          .slice(0, 12000)
      : "";

    if (!transcriptText.trim()) {
      return {
        topics: [lessonTitle || "Um oi rapidinho"],
        practicedVocabulary: [],
        corrections: [],
        improvements: ["Nossa conversa foi curtinha dessa vez — sem problema nenhum."],
        nextSuggestions: [
          "Quando quiser, converse com o Fluumi por uns 3 minutinhos (5+ falas) para valer XP e manter seu ritmo.",
        ],
        summaryText:
          "Nossa conversa foi curtinha dessa vez, e está tudo bem! Quando você quiser, a gente bate um papo mais longo, sem pressa nenhuma.",
        eligibleForXp: false,
        userTurns,
      };
    }

    const prompt = `Analyze this English voice conversation between a Brazilian learner (declared level: ${userLevel}) and Fluumi (their warm, friendly little blob companion who teaches English gently and playfully).
Mode: ${mode === "lesson" ? `Based on reading "${lessonTitle}"` : "Free conversation"}
Duration: ${safeDuration} seconds
User turns: ${userTurns}
Target vocabulary from deck/lesson: ${Array.isArray(targetVocab) ? targetVocab.slice(0, 15).join(", ") : ""}

Transcript:
${transcriptText}

Produce a helpful summary in Brazilian Portuguese keeping Fluumi's voice (warm, kind, gently playful and encouraging, never demeaning or pressuring):
- "topics": 1 to 4 short topics discussed (in Portuguese).
- "practicedVocabulary": up to 10 English words/expressions the student actively used or practiced.
- "corrections": up to 5 most important, high-impact language corrections from the student's speech (each with "original" in English, "corrected" in natural English, and "explanationPt" concisely in Brazilian Portuguese).
- "improvements": 2 to 3 constructive points to improve (in Portuguese, kind companion tone).
- "nextSuggestions": 2 to 3 concrete suggestions for the next conversation (in Portuguese).
- "summaryText": a concise 2-3 sentence note from Fluumi in Portuguese capturing what was discussed and celebrating the effort — warm and gentle, especially if the call was super short.`;

    const parsed = (await chatJson({
      system: "You are Fluumi, a warm and friendly companion summarizing a voice English conversation for a Brazilian learner.",
      user: prompt,
      schemaName: "conversation_summary",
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
    })) as Record<string, unknown>;

    return {
      ...parsed,
      eligibleForXp,
      userTurns,
    };
  } catch (err) {
    throw toApiError(err);
  }
}

export async function recommend(body: Body) {
  ensureApiKey();
  try {
    const {
      level = "B1",
      estimatedLevel,
      interests = [],
      dueCardsCount = 0,
      lastLesson = null,
      recentSummaries = [],
    } = body ?? {};

    const effectiveLevel = level === "unknown" ? estimatedLevel || "B1" : level;
    const prompt = `You are Fluumi, a warm, friendly little blob companion who helps a Brazilian learner practice English gently. Suggest the single best next little activity for your friend right now.
- Level: ${effectiveLevel}
- Interests: ${Array.isArray(interests) ? interests.join(", ") : "geral"}
- Pending FSRS cards due: ${dueCardsCount}
- Last lesson: ${lastLesson ? `"${(lastLesson as { title?: string }).title}" (readingDone=${(lastLesson as { readingCompleted?: boolean }).readingCompleted}, vocabDone=${(lastLesson as { vocabPracticed?: boolean }).vocabPracticed}, voiceDone=${(lastLesson as { conversationCompleted?: boolean }).conversationCompleted})` : "None yet"}
- Recent conversation notes: ${Array.isArray(recentSummaries) ? recentSummaries.slice(0, 2).join(" | ") : "None"}

Respond in Brazilian Portuguese with Fluumi's warm, gentle and encouraging tone (never pressuring):
- "actionType": "reading" | "vocab" | "conversation"
- "headline": short kind action headline (max 8 words, e.g. "Que tal uma historinha curtinha?")
- "reason": 1 reassuring sentence explaining why this is a lovely next step right now
- "suggestedTopic": a fresh, specific English topic idea if they pick reading or free conversation.`;

    return await chatJson({
      system: "You are Fluumi, a warm and friendly English companion for Brazilian learners.",
      user: prompt,
      schemaName: "training_recommendation",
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
    });
  } catch (err) {
    throw toApiError(err);
  }
}