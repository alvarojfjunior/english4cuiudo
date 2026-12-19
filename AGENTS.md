# AGENTS.md — Fluumi (infra ainda em english4cuiudo)

App de inglês **Fluumi** (rebrand completo: sem marca/tema do nome antigo; mascote blob,
identidade rosa definitiva — rosa Fluumi `#FF6EB4` + creme `#FFF7EF` + carvão
`#2B1F24`, com lavanda/menta/manteiga de apoio e Plus Jakarta Sans em tudo;
tokens em `src/index.css`, mascote em `src/components/FluumiBlob.tsx`;
claro creme como padrão; escuro opcional em carvão quente).
Mecânica de prática inalterada (historinhas, palavras FSRS, voz ao vivo,
XP/ritmo, comunidade/grupos). O domínio migrou pra `fluumi.lexify.tech`
(o antigo redireciona 301); projeto Firebase (`english4cuiudo`), serviço e
paths na VPS foram mantidos.

App de inglês: React 19 + Vite + Tailwind, Firebase Auth (Google) +
Firestore, IA via Alibaba Cloud Token Plan (`api/_lib/token-plan/`):
texto (`qwen3.8-flash`), TTS (`qwen-audio-3.0-tts-plus`), voz ao vivo
(`qwen-audio-3.0-realtime-plus` / WebSocket upstream), leitura,
recomendação, gamificação/FSRS.

## Produção (desde 16/12/2026; renomeado pra fluumi em 19/12/2026)

- **URL:** https://fluumi.lexify.tech (o domínio antigo
  `english4cuiudo.lexify.tech` redireciona 301 pra cá)
- **Onde:** VPS Oracle `live-server` (conta `fariasmariliammo`,
  137.131.129.22, Ubuntu 22.04, 1 OCPU / 1 GB RAM). SSH: alias `vps-tvmr`.
- **Como roda:** sem Docker. Node 24 (`/usr/local/bin/node`) + Caddy
  (`/usr/local/bin/caddy`, HTTPS automático), systemd:
  `english4cuiudo.service` (app na porta 3000, usuário `e4c`,
  arquivos em `/opt/english4cuiudo`) e `caddy.service` (proxy 443 → 3000).
- **Infra versionada** no repo privado `lexifytech/vps`,
  `hosts/fluumi/` (Caddyfile, units, README de operação).
  DNS A `fluumi.lexify.tech` → 137.131.129.22 na Cloudflare,
  proxy desligado.
- **Não é mais Vercel.** `vercel.json` e as funções serverless em `api/`
  são legado — não deployar por lá. Em produção quem serve tudo é o
  `server.local.ts` empacotado (`NODE_ENV=production`): `dist/` estático
  + `/api/*` + WebSocket `/api/live`, num processo só (~80 MB RSS).
  Os handlers de `api/` só importam de `api/_lib/`; a lógica mora lá.

## Deploy de uma versão nova

Build **sempre local** (a VPS não aguenta o Vite; 1 GB de RAM e o
`warp-svc` já usa ~400 MB). Nunca buildar nem rodar `npm install` na VPS.

```bash
git pull
# .env local SOMENTE com VITE_FIREBASE_* (config do Web App do projeto
# Firebase english4cuiudo; esses valores vão embutidos no build).
# Não colocar TOKEN_PLAN_API_KEY no .env local de build (só na VPS/dev).
npm install
npm run build
npx esbuild server.local.ts --bundle --platform=node --format=cjs \
  --target=node22 --outfile=server.cjs \
  --external:vite --external:bufferutil --external:utf-8-validate
# testar o pacote antes de subir:
NODE_ENV=production PORT=3100 node server.cjs &
curl http://127.0.0.1:3100/api/health   # {"ok":true,...}
rsync -az -e ssh dist server.cjs vps-tvmr:/tmp/e4c-upload/
ssh vps-tvmr 'sudo rm -rf /opt/english4cuiudo/dist /opt/english4cuiudo/server.cjs \
  && sudo cp -r /tmp/e4c-upload/dist /opt/english4cuiudo/dist \
  && sudo cp /tmp/e4c-upload/server.cjs /opt/english4cuiudo/server.cjs \
  && sudo chown -R e4c:e4c /opt/english4cuiudo \
  && sudo systemctl restart english4cuiudo'
curl https://fluumi.lexify.tech/api/health  # {"ok":true,"hasKey":true}
```

Rollback: repetir o rsync com o `dist/` + `server.cjs` da versão anterior
e reiniciar o serviço. Não há banco local — dados ficam no Firestore.

## Segredos e configuração

- `TOKEN_PLAN_API_KEY`: chave `sk-sp-...`, **só** no `/opt/english4cuiudo/.env`
  da VPS (600, dono `e4c`, junto de `NODE_ENV=production`, `PORT=3000`,
  `APP_URL=https://fluumi.lexify.tech`). Opcional:
  `TOKEN_PLAN_BASE_URL` (default Singapore Token Plan). Nunca commitar,
  nunca colar em chat/log. Trocar a chave = editar esse arquivo na VPS
  e `sudo systemctl restart english4cuiudo`.
- `VITE_FIREBASE_*`: config pública do Web App, embutida no build.
  Projeto Firebase `english4cuiudo`, na conta **alvarojfjunior@gmail.com**.
- Login Google exige o domínio em Firebase Console → Authentication →
  Settings → Authorized domains (`fluumi.lexify.tech` já está lá).
  Pra listar/adicionar via CLI: `npm run firebase:domain -- --add <dominio>`
  (usa o `firebase login` local).

## Operação

```bash
ssh vps-tvmr 'systemctl status english4cuiudo caddy --no-pager'
ssh vps-tvmr 'sudo journalctl -u english4cuiudo -f'   # logs do app
ssh vps-tvmr 'sudo journalctl -u caddy -f'            # logs/certificado
curl https://fluumi.lexify.tech/api/health   # saúde + chave carregada
```

Armadilhas conhecidas:

- A imagem Ubuntu da Oracle bloqueia 80/443 no iptables do host
  (só 22 aberto). Já liberado e persistido (`netfilter-persistent`);
  se o HTTPS parar de responder de fora, conferir
  `sudo iptables -L INPUT -n` antes de culpar o Caddy/DNS.
- Bundle do servidor precisa ser **CJS** (`--format=cjs`); ESM quebra
  com "Dynamic require is not supported" (express/ws).
- `tsx` é devDependency: em produção roda o `server.cjs` empacotado,
  não `npm start`.

## Segurança dos endpoints de IA (19/12/2026)

`/api/reading/*`, `/api/tts`, `/api/conversation/summary`, `/api/recommend`
e o WebSocket `/api/live` exigem login Firebase. O front manda o ID token
(`Authorization: Bearer` nas chamadas, `?token=` no WS) e o servidor valida
em `api/_lib/auth.ts` contra os certificados públicos do Google (sem
service account; projeto via `FIREBASE_PROJECT_ID`, default
`english4cuiudo`). Rate limit em memória: 60/min por usuário e 180/min por
IP nas rotas HTTP, 10 connects/min por usuário no WS. Sem token ou token
inválido: 401. `/api/health` e `/api/gamification/config` são públicos.
