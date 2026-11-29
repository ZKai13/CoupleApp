# Our Little Nest · 我们的小窝

A private app for two: a mobile-first PWA that my girlfriend and I use every day on our iPhones. It holds shared notes, a joint expense ledger, a food tracker with AI calorie estimates, photo memories, countdowns, wish lists and more. Everything syncs in real time between our two phones.

[中文说明](docs/README.zh-CN.md)

![Four screens of the app: home, food, wishes and the daily photo wall](docs/screenshots/cover.jpg)

> The screenshots use demo data (names "Leo" and "Mia"). The live app is invite-only, so there is no public demo login.

## Highlights

- **Installable PWA that behaves like a native iOS app.** Home-screen icon, splash screens, safe-area layout, an unread badge on the app icon, haptics (via the iOS 18 switch-input trick) and **Web Push notifications** sent from a Supabase Edge Function.
- **Real-time for two.** Postgres changes and broadcast channels (Supabase Realtime) keep both phones in sync. Presence powers an "online now" dot, and broadcast powers a typing indicator.
- **Security in the database, not the UI.** Every table has **Row Level Security**. Rules such as "you can only see your partner's answer after you've answered", "surprises stay hidden until their date (Malaysia time)" and "you can only edit your own entries" are enforced by Postgres policies and `SECURITY DEFINER` functions. Photos live in private storage buckets and are served through short-lived signed URLs.
- **AI food logging.** Snap a meal and a Supabase Edge Function asks **Gemini** to estimate each item's grams, calories and macros. A fast model goes first, with fallbacks and timeouts. You then adjust portions (½ / 1 / 1½ / 2) before saving.
- **A joint ledger built for real life.** "Ours / mine / theirs" books, split or treat, settle-up, recurring bills, 20 categories, monthly analysis, and TNG-style cents entry (typing `1348` gives `13.48`). An **iOS Shortcut** can push an Apple Pay transaction or a payment screenshot into a "to confirm" inbox.
- **Designed, not just built.** A small design system ("暮色 / Dusk": warm paper, ink, a single rouge accent) lives in [`DESIGN.md`](DESIGN.md). It uses CSS custom properties for every colour, automatic dark mode, and hand-drawn SVG elements such as a red thread joining two avatars, stamps, envelopes and polaroids.
- **Motion with restraint.** Motion is limited to what helps: transforms and opacity only, durations under 300 ms, a shared easing curve, and `prefers-reduced-motion` honoured everywhere. Deletions blur away while the items below slide up to fill the gap (FLIP).
- **Tested.** 75 unit tests (`node --test`) cover ledger maths, nutrition, timelines and more. 113 Playwright end-to-end tests run against a mocked Supabase on an emulated iPhone, opening every page in light and dark mode with worst-case data (very long names, seven-figure amounts) and checking for errors and horizontal overflow. GitHub Actions runs lint, unit tests, build and e2e on every pull request.

## Screens

| Home | Notes | Ledger | Analysis |
| :-: | :-: | :-: | :-: |
| ![Home](docs/screenshots/light-home.jpg) | ![Notes](docs/screenshots/light-notes.jpg) | ![Ledger](docs/screenshots/light-expenses.jpg) | ![Analysis](docs/screenshots/light-analysis.jpg) |
| **Food** | **Savings** | **Anniversaries** | **Wishes** |
| ![Food](docs/screenshots/light-food.jpg) | ![Savings](docs/screenshots/light-savings.jpg) | ![Anniversaries](docs/screenshots/light-anniversary.jpg) | ![Wishes](docs/screenshots/light-wishes.jpg) |
| **Daily photo wall** | **Time capsule** | **Memories** | **Dark mode** |
| ![Daily photos](docs/screenshots/light-daily.jpg) | ![Letters](docs/screenshots/light-letters.jpg) | ![Memories](docs/screenshots/light-memories.jpg) | ![Dark home](docs/screenshots/dark-home.jpg) |

## Features

| Area | What it does |
| --- | --- |
| Home | Days together, next anniversary, both partners' status for today, a "miss you" button with a live counter, quick actions, and a "today" feed. The order changes between morning and evening. |
| Daily question & quiz | A question every day, where your partner's answer unlocks only after you answer. A couples quiz with a bank of 300 questions. |
| Notes | Chat-style notes with read receipts, a typing indicator and long-press reactions. |
| Ledger & analysis | Shared and private books, settle-up, recurring bills, category and payment-method analysis, month-over-month comparison. |
| Food | Gemini photo estimates, daily calorie and macro rings, and a shared "our table" photo wall. |
| Fitness | Workout check-ins by body part, week streaks, and a calendar split between the two of you. |
| Savings | Shared goals with a two-colour progress ring and a "full by…" projection. |
| Anniversaries & surprises | A countdown card and a story timeline. Surprises and a long letter can be scheduled for a future date. A Wrapped-style recap of "our first N days". |
| Wishes · eat & watch · map | Personal wish cards your partner can grant (with a stamp). A shared restaurant and movie list. A map of places you've been. |
| Daily photo · memories · time capsule | One photo each per day on a polaroid wall, a monthly photo album, and letters sealed until a chosen date. |

## Tech stack

- **Frontend:** React 19, Vite, React Router, plain CSS with custom properties, Leaflet / Google Maps
- **Backend:** Supabase (Postgres + RLS, Auth, Realtime, Storage, Edge Functions in Deno, pg_cron reminders)
- **AI:** Google Gemini (REST API), called only from an Edge Function, so the key never reaches the client
- **Hosting:** Vercel, deployed automatically from `main`
- **Testing / CI:** `node --test`, Playwright, oxlint, GitHub Actions

```
src/
  pages/        one .jsx + .css per screen
  components/   shared pieces (tab bar, sheets, avatar, Graphics.jsx SVG elements…)
  lib/          pure logic (dates, ledger maths, nutrition, timelines…) and small hooks (motion, realtime, haptics)
supabase/
  *.sql         idempotent schema + RLS policies, one file per feature
  functions/    Edge Functions: notify (Web Push), food-estimate (Gemini), quick-expense (iOS Shortcut)
e2e/            Playwright tests with a mocked Supabase (e2e/mock.js)
tests/          unit tests
```

## Running it locally

```bash
npm install
```

Create `.env.local` with your own Supabase project's URL and anon key:

```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

```bash
npm run dev
```

The tests need no keys:

```bash
npm test
```

```bash
npx playwright install chromium
```

```bash
npm run e2e
```

Database setup (which SQL file to run for each feature), Web Push, the iOS Shortcut and Google Maps are documented in Chinese in [`docs/`](docs/).

## How it was built

I built this as a beginner, pairing with an AI coding assistant (Claude Code). The project instructions it follows are in [`.claude/CLAUDE.md`](.claude/CLAUDE.md). For each feature, the flow was: draw designs on a canvas, pick one, implement it, cover it with unit and end-to-end tests, then merge through a pull request once CI passes.
