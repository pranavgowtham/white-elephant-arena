# 🎁 White Elephant Arena — Holiday Heist

A high-speed, live multiplayer web game designed specifically for **large office parties (40 to 150+ people)**.

Unlike traditional 1:1 Secret Santa where people don't know each other or sequential Yankee Swaps that take 4+ hours, **White Elephant Arena** runs in **under 45–50 minutes** with **zero awkwardness, 100% automated phone tracking, and guaranteed gifts for everyone**.

---

## 🌟 Key Features

1. **Scales to Any Crowd Size (40 to 150+):**
   * Works smoothly for even or odd numbers of attendees.
   * Every player claims their own wrapped box from the table upon entering.
   * Every single person leaves the party holding an unwrapped gift.

2. **Pre-Game Quiz & Challenge Builder:**
   * Organizers can set up company trivia, festive emoji decoders, or speed-tap races days before the event.
   * Load pre-made templates or customize inside-jokes in seconds.

3. **Optional Grand Sponsor Gifts:**
   * Toggle ON or OFF with one click.
   * If enabled, secretly tag box numbers that hold special prizes (e.g. AirPods, Vouchers).
   * The app generates live "Radar Scans" and secret elf whispers to players' phones!

4. **100% Automated Tracking (Zero Admin Stress):**
   * Players register their box number on their phones.
   * Quizzes are scored automatically in real-time.
   * Swaps are executed on players' phones — both colleagues get vibrating alerts and instructions to physically trade boxes.
   * The MC only needs to press `[Next Round]` and `[Grand Unwrap]`.

5. **Multi-Screen Experience:**
   * **`stage.html`**: Big screen projector view with 100-box visual vault, timers, swap feed, and countdowns.
   * **`index.html`**: Mobile player view optimized for touch screens.
   * **`admin.html`**: Organizer pre-game setup & live MC controller.

---

## 🚀 Quick Start (Instant Local Test / Rehearsal)

No server or database setup required to test! The game includes an instant local browser-sync engine using `BroadcastChannel` and `localStorage`:

1. Open `admin.html` in your browser.
2. Click **"Load Preset Office Questions"** and **"Save Pre-Game Setup"**.
3. Open `stage.html` in another tab (or on your projector/second monitor).
4. Open `index.html` on your mobile phone or an incognito tab.
5. In `admin.html`, click **"🤖 Add 10 Simulated Players"** to watch the projector box grid fill up live!
6. Click **"Launch Round Quiz"**, answer on mobile, and trigger **"Open 90s Swap Window"** to test swapping boxes!

---

## ☁️ Supabase Cloud Deployment (For Office Wi-Fi / Multi-Device Play)

When you are ready to play across real smartphones in the office:

1. Create a free Supabase project at [supabase.com](https://supabase.com).
2. Go to the SQL Editor and run `supabase/schema.sql`.
3. In `admin.html` -> **Tab 4 (Supabase Settings)**, paste your:
   * **Supabase Project URL**
   * **Supabase Anon / Public Key**
4. Deploy the folder to **GitHub Pages**, **Vercel**, or **Netlify** for free static hosting.

---

## 📁 Repository Structure

```
white-elephant-arena/
├── index.html            # Mobile Player Web App
├── stage.html            # Big Screen Projector / TV View
├── admin.html            # Organizer Pre-game Setup & Host Controller
├── css/
│   ├── mobile.css        # Mobile touch UI, haptics & alerts
│   ├── stage.css         # Projector cinema layout & box grid
│   └── admin.css         # Host dashboard styling
├── js/
│   ├── app.js            # Mobile client & quiz/swap logic
│   ├── stage.js          # Projector box grid & timer renderer
│   ├── admin.js          # Quiz builder & live phase controller
│   └── supabase-client.js# Realtime sync & offline demo engine
└── supabase/
    └── schema.sql        # Database schema for Supabase
```
