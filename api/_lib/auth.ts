import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";

/**
 * Autenticação dos endpoints de IA: valida o ID token do Firebase Auth
 * (RS256 contra os certificados públicos do Google), sem service account.
 * Sem isso, qualquer um com a URL gasta a cota do Token Plan.
 */

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "english4cuiudo";
const CERTS_URL =
  process.env.FIREBASE_CERTS_URL ||
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

let certCache: { certs: Record<string, string>; expiresAt: number } | null = null;

async function fetchCerts(): Promise<Record<string, string>> {
  if (certCache && Date.now() < certCache.expiresAt) return certCache.certs;
  const res = await fetch(CERTS_URL);
  if (!res.ok) throw new Error(`Falha ao buscar certificados (${res.status})`);
  const certs = (await res.json()) as Record<string, string>;
  const maxAge = /max-age=(\d+)/.exec(res.headers.get("cache-control") || "");
  const ttlMs = maxAge ? Number(maxAge[1]) * 1000 : 3_600_000;
  certCache = { certs, expiresAt: Date.now() + ttlMs };
  return certs;
}

function decodeJson(part: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
}

export async function verifyFirebaseIdToken(token: string): Promise<{ uid: string }> {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Token malformado");
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeJson(headerB64);
  if (header.alg !== "RS256" || typeof header.kid !== "string") {
    throw new Error("Token com algoritmo/kid inválido");
  }
  const certs = await fetchCerts();
  const cert = certs[header.kid];
  if (!cert) throw new Error("Token com kid desconhecido");
  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  if (!verifier.verify(cert, Buffer.from(signatureB64, "base64url"))) {
    throw new Error("Assinatura inválida");
  }
  const payload = decodeJson(payloadB64);
  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== PROJECT_ID) throw new Error("aud inválido");
  if (payload.iss !== `https://securetoken.google.com/${PROJECT_ID}`) {
    throw new Error("iss inválido");
  }
  if (typeof payload.exp !== "number" || payload.exp <= now) throw new Error("Token expirado");
  if (typeof payload.iat !== "number" || payload.iat > now + 300) throw new Error("iat inválido");
  if (typeof payload.sub !== "string" || !payload.sub) throw new Error("sub ausente");
  return { uid: payload.sub };
}

/** Rate limit de janela fixa em memória. Retorna true se estourou o limite. */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimitHit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || now >= bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  bucket.count += 1;
  return bucket.count > limit;
}

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (now >= bucket.resetAt) buckets.delete(key);
  }
}, 60_000).unref();

export interface AuthedRequest extends Request {
  uid?: string;
}

/** Middleware: exige login Firebase + rate limit (60/min por usuário, 180/min por IP). */
export async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) {
    res.status(401).json({ error: "Faça login para usar a IA." });
    return;
  }
  try {
    const { uid } = await verifyFirebaseIdToken(token);
    req.uid = uid;
  } catch {
    res.status(401).json({ error: "Sessão inválida ou expirada. Faça login novamente." });
    return;
  }
  if (rateLimitHit(`uid:${req.uid}`, 60, 60_000) || rateLimitHit(`ip:${req.ip}`, 180, 60_000)) {
    res.status(429).json({ error: "Muitas requisições. Aguarde um minuto e tente de novo." });
    return;
  }
  next();
}
