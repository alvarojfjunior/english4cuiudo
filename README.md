<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/b7eb3662-440e-43e0-ab7b-cf3eb1043320

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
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
   the app is served from — currently `english-for-cuiudo.vercel.app`.
   Without this, sign-in fails with `auth/unauthorized-domain` — no code
   can bypass Firebase's check. You can list/add domains from the CLI
   (uses your `firebase login`; see `scripts/firebase-authorized-domain.mjs`):

   ```bash
   npm run firebase:domain                                  # list current domains
   npm run firebase:domain -- --add english-for-cuiudo.vercel.app
   ```

   Note: Vercel *preview* deployments get a fresh hostname per deploy, so
   they are not covered by the production entry — test sign-in on the
   production domain (or `localhost`).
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

Note: `APP_URL` in `.env` plays no part in Google sign-in; only
`GEMINI_API_KEY` is needed by the server.
