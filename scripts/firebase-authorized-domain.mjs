#!/usr/bin/env node
/**
 * Lista/adiciona domínios autorizados do Firebase Authentication
 * (Identity Platform API v2, projects.updateConfig) usando o login
 * já feito no Firebase CLI (`firebase login`) — sem precisar abrir
 * o Firebase Console.
 *
 * Uso:
 *   node scripts/firebase-authorized-domain.mjs                 # lista os atuais
 *   node scripts/firebase-authorized-domain.mjs --add <dominio> # adiciona um domínio
 *   node scripts/firebase-authorized-domain.mjs --project <id> --add <dominio>
 *
 * Ex.:
 *   npm run firebase:domain -- --add english-for-cuiudo.vercel.app
 *
 * Sem o domínio na lista, o login com Google em produção falha com
 * `auth/unauthorized-domain` (nenhum código contorna essa checagem
 * do Firebase — o domínio precisa estar autorizado no projeto certo).
 * O padrão do projeto é lido de .firebaserc (`projects.default`).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);

function argValue(flag) {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : undefined;
}

function readProjectIdFromFirebaserc() {
  try {
    const rc = JSON.parse(readFileSync(join(process.cwd(), '.firebaserc'), 'utf8'));
    return rc?.projects?.default ?? undefined;
  } catch {
    return undefined;
  }
}

const projectId = argValue('--project') ?? readProjectIdFromFirebaserc() ?? 'english4cuiudo';
const addIndex = args.indexOf('--add');
const domainToAdd =
  addIndex >= 0 ? args[addIndex + 1] : args.find((a) => !a.startsWith('--') && a !== projectId);

function firebaseConfigPath() {
  const xdg = process.env.XDG_CONFIG_HOME;
  const candidates = [
    xdg ? join(xdg, 'configstore', 'firebase-tools.json') : undefined,
    join(homedir(), '.config', 'configstore', 'firebase-tools.json'),
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) ?? candidates[0];
}

function readAccessToken() {
  const path = firebaseConfigPath();
  if (!existsSync(path)) {
    throw new Error(
      `Não encontrei o login do Firebase CLI em ${path}. Rode \`firebase login\` antes.`
    );
  }
  const cfg = JSON.parse(readFileSync(path, 'utf8'));
  const tokens = cfg.tokens ?? {};
  const expired = tokens.expires_at && tokens.expires_at < Date.now();
  if (!tokens.access_token || expired) {
    // Qualquer comando do CLI renova o access_token salvo no configstore.
    try {
      execFileSync('firebase', ['projects:list'], { stdio: 'ignore', timeout: 60_000 });
    } catch {
      // segue para a mensagem de erro abaixo com o token atual
    }
    const refreshed = JSON.parse(readFileSync(path, 'utf8')).tokens ?? {};
    if (!refreshed.access_token || (refreshed.expires_at && refreshed.expires_at < Date.now())) {
      throw new Error(
        'Token do Firebase CLI expirado. Rode `firebase login` (ou `firebase projects:list`) e tente de novo.'
      );
    }
    return refreshed.access_token;
  }
  return tokens.access_token;
}

function normalizeDomain(raw) {
  const domain = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
  if (!/^[a-z0-9*-]+(\.[a-z0-9*-]+)+$/.test(domain) || domain.includes('..')) {
    throw new Error(`Domínio inválido: "${raw}". Use só o host, ex.: english-for-cuiudo.vercel.app`);
  }
  return domain;
}

async function identityToolkit(token, method, pathWithQuery, body) {
  const res = await fetch(`https://identitytoolkit.googleapis.com/admin/v2/projects/${projectId}/config${pathWithQuery}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'X-Goog-User-Project': projectId,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      `Identity Platform API respondeu ${res.status}: ${JSON.stringify(data.error?.message ?? data)}`
    );
  }
  return data;
}

const token = readAccessToken();
const current = (await identityToolkit(token, 'GET', '')).authorizedDomains ?? [];
console.log(`Projeto ${projectId} — domínios autorizados atuais:`);
for (const d of current) console.log(`  - ${d}`);

if (addIndex >= 0) {
  if (!domainToAdd) throw new Error('Uso: --add <dominio> (ex.: --add english-for-cuiudo.vercel.app)');
  const domain = normalizeDomain(domainToAdd);
  if (current.includes(domain)) {
    console.log(`\n"${domain}" já está autorizado. Nada a fazer.`);
  } else {
    const updated = await identityToolkit(token, 'PATCH', '?updateMask=authorizedDomains', {
      authorizedDomains: [...current, domain],
    });
    console.log(`\n"${domain}" adicionado. Lista atual: ${(updated.authorizedDomains ?? []).join(', ')}`);
  }
} else if (domainToAdd) {
  console.log(`\nPara adicionar "${domainToAdd}", rode: npm run firebase:domain -- --add ${domainToAdd}`);
}
