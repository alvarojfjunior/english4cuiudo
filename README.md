<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Fluumi

**Fluumi** é o app de inglês com um amigo blob por perto: historinhas curtinhas no seu nível,
palavrinhas guardadas com repetição espaçada (FSRS) e conversas ao vivo — sempre no seu ritmo,
sem pressa e sem pressão. Tema creme/rosa/verde-oliva com o mascote Fluumi; a mecânica de prática
(leituras, deck FSRS, voz ao vivo, XP/ritmo, ranking e grupos) continua a mesma.

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/b7eb3662-440e-43e0-ab7b-cf3eb1043320

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set `TOKEN_PLAN_API_KEY` in `.env` (see [.env.example](.env.example)) for server-side AI
3. Run the app:
   `npm run dev`
4. Open http://localhost:3000 (use `localhost`, not `127.0.0.1`)

## Firebase setup (own project — required for Google sign-in)

The app no longer uses the AI Studio Firebase project. Point it at your own
project via the `VITE_FIREBASE_*` variables in `.env` (see `.env.example`);
`src/lib/firebase.ts` prefers them and only falls back to the legacy
`firebase-applet-config.json` while they are empty.

1. In the [Firebase Console](https://console.firebase.google.com/), create a
   project in **your** Google account (Google Analytics optional).
2. Register a **Web app** in the project and copy its config values into
   `.env`: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`,
   `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`,
   `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`.
   Leave `VITE_FIREBASE_FIRESTORE_DATABASE_ID` empty/`(default)` unless you
   created a named Firestore database.
3. **Authentication → Sign-in method:** enable the **Google** provider.
4. **Authentication → Settings → Authorized domains:** confirm `localhost`
   is listed (projects you own include it by default; add `127.0.0.1` only
   if you really open the app via that host) **and every production host**
   the app is served from — currently `fluumi.lexify.tech`
   (the old `english-for-cuiudo.vercel.app` is legacy; see Deploy below).
   Without this, sign-in fails with `auth/unauthorized-domain` — no code
   can bypass Firebase's check. You can list/add domains from the CLI
   (uses your `firebase login`; see `scripts/firebase-authorized-domain.mjs`):

   ```bash
   npm run firebase:domain                                  # list current domains
   npm run firebase:domain -- --add fluumi.lexify.tech
   ```
5. **Firestore Database:** create the database (production mode is fine —
   the shipped `firestore.rules` becomes the security boundary, step 6).
6. Deploy the security rules from this repo to the new project:

   ```bash
   npx -y firebase-tools login            # sign in with the NEW Google account
   npx -y firebase-tools use --add        # select the new project (creates .firebaserc)
   npx -y firebase-tools deploy --only firestore:rules
   ```

7. Restart `npm run dev` and open http://localhost:3000.

Switching projects starts fresh: users and data from the old project do not
migrate automatically.

Note: `APP_URL` in `.env` plays no part in Google sign-in; the server
needs `TOKEN_PLAN_API_KEY` for `/api/*` and `/api/live`.

## Deploy (produção)

**Produção não é mais na Vercel.** Desde 16/12/2026 o app roda numa VPS
Oracle própria (`live-server`, conta `fariasmariliammo`, 137.131.129.22),
sem Docker: Node 24 + Caddy (HTTPS automático) via systemd. Em 19/12/2026
o app foi renomeado pra **Fluumi** e passou a responder em
**https://fluumi.lexify.tech** (o domínio antigo redireciona 301 pra cá).
O `vercel.json` e as funções em `api/` são legado da época da Vercel — não
usar pra deploy. A infra (DNS, Caddyfile, units) é versionada no repo
privado `lexifytech/vps`, em `hosts/fluumi/`.

Como funciona: um único processo Node (`server.local.ts` empacotado)
serve o `dist/` do Vite, as rotas `/api/*` e o WebSocket `/api/live`
(Qwen realtime via Token Plan) na porta 3000; o Caddy faz o proxy HTTPS. O build é
**local** — a VPS tem 1 GB de RAM e não aguenta o Vite.

Deploy de uma versão nova (detalhes e cuidados em [`AGENTS.md`](AGENTS.md)):

```bash
# .env local só com VITE_FIREBASE_* (config do Web App; vai embutida no build)
npm install
npm run build
npx esbuild server.local.ts --bundle --platform=node --format=cjs \
  --target=node22 --outfile=server.cjs \
  --external:vite --external:bufferutil --external:utf-8-validate
rsync -az -e ssh dist server.cjs vps-tvmr:/tmp/e4c-upload/
ssh vps-tvmr 'sudo rm -rf /opt/english4cuiudo/dist /opt/english4cuiudo/server.cjs \
  && sudo cp -r /tmp/e4c-upload/dist /opt/english4cuiudo/dist \
  && sudo cp /tmp/e4c-upload/server.cjs /opt/english4cuiudo/server.cjs \
  && sudo chown -R e4c:e4c /opt/english4cuiudo \
  && sudo systemctl restart english4cuiudo'
curl https://fluumi.lexify.tech/api/health   # {"ok":true,"hasKey":true}
```

Segredos: `TOKEN_PLAN_API_KEY` fica **só** no `/opt/english4cuiudo/.env`
da VPS (600, dono `e4c`) — nunca commitar. Logs:
`ssh vps-tvmr 'sudo journalctl -u english4cuiudo -f'`.
