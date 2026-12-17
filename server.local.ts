import "dotenv/config";
import express from "express";
import http from "http";
import path from "path";
import fs from "fs";
import { WebSocketServer } from "ws";
import { SERVER_XP_RULES } from "./api/_lib/gamification-server.js";
import {
  ApiError,
  explainWord,
  generateReading,
  handleLiveConnection,
  recommend,
  summarizeConversation,
  synthesizeSpeech,
} from "./api/_lib/token-plan/index.js";

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === "production";

function sendError(res: express.Response, err: unknown): void {
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Erro interno ao processar requisição com IA." });
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, hasKey: Boolean(process.env.TOKEN_PLAN_API_KEY) });
  });

  app.get("/api/gamification/config", (_req, res) => {
    res.json({ xpRules: SERVER_XP_RULES });
  });

  app.post("/api/reading/generate", async (req, res) => {
    try {
      res.json(await generateReading(req.body ?? {}));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/reading/explain", async (req, res) => {
    try {
      res.json(await explainWord(req.body ?? {}));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/tts", async (req, res) => {
    try {
      res.json(await synthesizeSpeech(req.body ?? {}));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/conversation/summary", async (req, res) => {
    try {
      res.json(await summarizeConversation(req.body ?? {}));
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post("/api/recommend", async (req, res) => {
    try {
      res.json(await recommend(req.body ?? {}));
    } catch (err) {
      sendError(res, err);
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

  // WebSocket bridge for Qwen realtime (/api/live)
  const wss = new WebSocketServer({ server, path: "/api/live" });
  wss.on("connection", handleLiveConnection);

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`ENGLISH 4 CUIUDO server running on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
