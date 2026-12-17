/**
 * Smoke-test Token Plan text, TTS, and realtime models (reads .env).
 * Usage: bun scripts/verify-token-plan.mjs
 */
import "dotenv/config";
import { WebSocket } from "ws";
import {
  recommend,
  generateReading,
  explainWord,
  summarizeConversation,
  synthesizeSpeech,
} from "../api/_lib/token-plan/index.js";
import { MODELS, realtimeWsUrl, authHeaders } from "../api/_lib/token-plan/config.js";

const results = [];

function record(name, ok, detail) {
  results.push({ name, ok, detail });
  const mark = ok ? "OK" : "FAIL";
  console.log(`[${mark}] ${name}${detail ? ` — ${detail}` : ""}`);
}

async function testTextRoutes() {
  try {
    const rec = await recommend({
      level: "B1",
      interests: ["tech"],
      dueCardsCount: 0,
      recentSummaries: [],
    });
    const ok =
      rec &&
      typeof rec === "object" &&
      ["reading", "vocab", "conversation"].includes(rec.actionType);
    record(`text/${MODELS.text} → recommend`, ok, ok ? rec.actionType : JSON.stringify(rec));
  } catch (e) {
    record(`text/${MODELS.text} → recommend`, false, e.message);
  }

  try {
    const reading = await generateReading({
      level: "B1",
      interests: ["coffee"],
      objectives: ["travel"],
      recentTitles: [],
      learningWords: [],
      customTopic: "a short piece about morning routines",
    });
    const ok =
      reading?.title &&
      Array.isArray(reading.paragraphs) &&
      reading.paragraphs.length >= 2;
    record(
      `text/${MODELS.text} → reading/generate`,
      ok,
      ok ? `"${String(reading.title).slice(0, 40)}…"` : ""
    );
  } catch (e) {
    record(`text/${MODELS.text} → reading/generate`, false, e.message);
  }

  try {
    const exp = await explainWord({
      selection: "grind",
      sentenceContext: "I grind my coffee beans every morning.",
      articleTitle: "Morning habits",
      userLevel: "B1",
    });
    const ok = exp?.translation && exp?.definitionEn;
    record(`text/${MODELS.text} → reading/explain`, ok, ok ? exp.translation?.slice(0, 50) : "");
  } catch (e) {
    record(`text/${MODELS.text} → reading/explain`, false, e.message);
  }

  try {
    const sum = await summarizeConversation({
      mode: "free",
      durationSeconds: 200,
      userLevel: "B1",
      targetVocab: ["routine"],
      transcript: [
        { role: "tutor", text: "How was your morning?" },
        { role: "user", text: "I woke up early and made coffee." },
        { role: "tutor", text: "Nice! Did you exercise too?" },
        { role: "user", text: "Yes I went for a short run." },
      ],
    });
    const ok = sum?.summaryText && Array.isArray(sum.topics);
    record(
      `text/${MODELS.text} → conversation/summary`,
      ok,
      ok ? sum.summaryText.slice(0, 60) + "…" : ""
    );
  } catch (e) {
    record(`text/${MODELS.text} → conversation/summary`, false, e.message);
  }
}

async function testTts() {
  try {
    const out = await synthesizeSpeech({
      text: "Good morning. Ready for training?",
      voice: "longanlufeng",
    });
    const ok =
      out?.audioBase64 &&
      out.audioBase64.length > 500 &&
      typeof out.mimeType === "string";
    record(
      `tts/${MODELS.tts}`,
      ok,
      ok ? `${out.mimeType}, ${out.audioBase64.length} b64 chars` : ""
    );
  } catch (e) {
    record(`tts/${MODELS.tts}`, false, e.message);
  }
}

function testRealtime() {
  return new Promise((resolve) => {
    const url = realtimeWsUrl();
    const ws = new WebSocket(url, { headers: authHeaders() });
    let sessionUpdated = false;
    const timeout = setTimeout(() => {
      ws.close();
      record(`realtime/${MODELS.realtime}`, sessionUpdated, sessionUpdated ? "session.updated" : "timeout");
      resolve();
    }, 15000);

    ws.on("message", (raw) => {
      try {
        const ev = JSON.parse(raw.toString());
        if (ev.type === "session.created") {
          ws.send(
            JSON.stringify({
              type: "session.update",
              session: {
                modalities: ["text", "audio"],
                voice: "longanlufeng",
                instructions: "Say hi in one short English sentence.",
                turn_detection: { type: "server_vad", threshold: 0.5, silence_duration_ms: 800 },
                output_audio: { language: "en" },
              },
            })
          );
        }
        if (ev.type === "session.updated") {
          sessionUpdated = true;
          clearTimeout(timeout);
          ws.close();
          record(`realtime/${MODELS.realtime}`, true, "session.updated");
          resolve();
        }
        if (ev.type === "error") {
          clearTimeout(timeout);
          const msg = ev.error?.message || ev.message || JSON.stringify(ev);
          record(`realtime/${MODELS.realtime}`, false, msg);
          ws.close();
          resolve();
        }
      } catch {
        // ignore
      }
    });

    ws.on("error", () => {
      clearTimeout(timeout);
      record(`realtime/${MODELS.realtime}`, false, "WebSocket error (often auth or model id)");
      resolve();
    });
  });
}

async function testLocalHttp() {
  const base = "http://127.0.0.1:3000";
  try {
    const health = await fetch(`${base}/api/health`).then((r) => r.json());
    const rec = await fetch(`${base}/api/recommend`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ level: "B1", interests: [], dueCardsCount: 0 }),
    });
    const recOk = rec.ok;
    const recBody = await rec.json().catch(() => ({}));
    record(
      "http://localhost:3000 (servidor em execução)",
      recOk,
      recOk
        ? "recommend OK — .env carregado no processo"
        : `recommend ${rec.status}: ${recBody.error || "reinicie bun dev se acabou de trocar a chave"}`
    );
    if (!health?.hasKey) {
      record("local /api/health hasKey", false, "sem chave no processo");
    }
  } catch {
    record("http://localhost:3000", false, "servidor não está rodando (opcional)");
  }
}

console.log("Token Plan verify — base:", process.env.TOKEN_PLAN_BASE_URL || "(default Singapore)");
console.log("Models:", MODELS);
console.log("---");

await testTextRoutes();
await testTts();
await testRealtime();
await testLocalHttp();

console.log("---");
const failed = results.filter((r) => !r.ok);
if (failed.length === 0) {
  console.log(`Todos os ${results.length} testes passaram.`);
  process.exit(0);
} else {
  console.log(`${failed.length}/${results.length} falharam.`);
  process.exit(1);
}