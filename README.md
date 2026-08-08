# The Shaadi Season Board

A shared calendar for your group to book wedding function dates and see overlaps live.

## What you need (all free)
- A Google account (for Firebase)
- A GitHub account
- A Vercel account (sign in with GitHub)

---

## Step 1 — Create the free Firebase database (5 min)

1. Go to https://console.firebase.google.com and click **Add project**.
2. Name it anything (e.g. `shaadi-season-2026`). Disable Google Analytics (not needed) and click **Create project**.
3. In the left sidebar, click **Build > Realtime Database**.
4. Click **Create Database**. Choose any region close to India. Start in **test mode** for now (we'll lock it down in Step 2).
5. In the left sidebar, click the **gear icon > Project settings**.
6. Scroll to "Your apps" and click the **</> (Web)** icon to register a new web app. Name it anything, click **Register app**.
7. You'll see a `firebaseConfig` object like this:
   ```js
   const firebaseConfig = {
     apiKey: "AIza...",
     authDomain: "shaadi-season-2026.firebaseapp.com",
     databaseURL: "https://shaadi-season-2026-default-rtdb.firebaseio.com",
     projectId: "shaadi-season-2026",
     storageBucket: "shaadi-season-2026.appspot.com",
     messagingSenderId: "123456789",
     appId: "1:123456789:web:abcdef123456"
   };
   ```
   **Keep this tab open — you'll need these values in Step 3.**

## Step 2 — Lock down the database rules (2 min)

By default "test mode" allows anyone to read/write for 30 days, then locks everyone out — including your app. Set permanent rules instead:

1. In Firebase Console, go to **Realtime Database > Rules** tab.
2. Replace the rules with:
   ```json
   {
     "rules": {
       "bookings": {
         ".read": true,
         ".write": true
       }
     }
   }
   ```
3. Click **Publish**.

   > This allows anyone with your site's link to read and write bookings — fine for a trusted friend group with no login (Phase 1). If you add authentication later (Phase 2), tighten these rules to check `auth != null`.

## Step 3 — Set up the project locally (optional but recommended to test first)

1. Download this whole project folder.
2. Open a terminal in the folder and run:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
4. Open `.env` and paste in the values from your `firebaseConfig` (Step 1.7) — matching each key, e.g. `apiKey` → `VITE_FIREBASE_API_KEY`.
5. Run it locally:
   ```bash
   npm run dev
   ```
6. Open the URL it prints (usually `http://localhost:5173`). Try booking a date — check it appears instantly in Firebase Console under **Realtime Database > Data**.

## Step 4 — Push to GitHub

1. Go to https://github.com/new, create a new repository (e.g. `shaadi-season-board`). Keep it **Public** or **Private**, your choice.
2. In your project folder, run:
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/shaadi-season-board.git
   git push -u origin main
   ```
   (Replace `YOUR_USERNAME` with your GitHub username.)

   Note: `.env` is in `.gitignore`, so your Firebase keys will **not** be pushed to GitHub. Good — you'll add them directly in Vercel instead.

## Step 5 — Deploy to Vercel (5 min)

1. Go to https://vercel.com and sign in with GitHub.
2. Click **Add New > Project**.
3. Select your `shaadi-season-board` repo and click **Import**.
4. Vercel auto-detects it's a Vite project — leave build settings as default.
5. Before clicking Deploy, expand **Environment Variables** and add each one from your `.env` file:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_DATABASE_URL`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
6. Click **Deploy**. Wait ~1 minute.
7. You'll get a live URL like `https://shaadi-season-board.vercel.app` — that's your real, shareable link.

## Step 6 — Share it on WhatsApp

Just paste the Vercel URL into your group chat. Anyone who opens it can browse the calendar and book dates — no app, no login, no account needed.

Tip: you can also set a custom domain for free in Vercel's project settings if you want something like `oursister2026wedding.com` (you'd need to buy the domain separately, ~₹700–1000/year from a registrar, then point it at Vercel).

---

## Updating the site later

Any time you want to change something (colors, add a feature), edit the code, then:
```bash
git add .
git commit -m "describe your change"
git push
```
Vercel auto-redeploys within a minute of every push — no manual redeploy needed.
