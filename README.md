# Relay — 6-Store Product Transfer Tracker (`meadtransfer`)

Real-time, desktop & mobile friendly web app for tracking products across **6 stores**, including **original location**, **current location**, **target location**, **ship/target dates**, **pinned summary notes**, and **timestamped team notes & activity history**.

## Folder Structure

- `docs/` — Ready for **GitHub Pages** (wired for **Supabase Realtime Postgres + Presence**, with automatic Local Demo fallback before keys are added).
- `supabase/schema.sql` — One-shot SQL setup script that creates `stores`, `products`, and `notes` tables, enables Realtime, sets RLS policies, and seeds all 6 stores + sample transfers.
- `server.js` & `public/` — Optional local Node.js server (`npm start`) for offline LAN use without Supabase.

---

## Setup: GitHub Pages + Supabase (Free Real-Time Multi-User Sync)

### 1. Create a free Supabase project
1. Sign up at [supabase.com](https://supabase.com) (free tier, no credit card needed).
2. Click **New Project** and wait ~1 minute for it to provision.
3. Open **SQL Editor → New Query**, paste the contents of [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
   - This creates the `stores`, `products`, and `notes` tables, turns on Realtime broadcasts, and inserts the 6 stores + initial demo transfers.

### 2. Add your Supabase keys to `docs/config.js`
1. In Supabase, go to **Project Settings → API** and copy:
   - **Project URL** (`https://xxxx.supabase.co`)
   - **Publishable / `anon` key**
2. Paste them into `docs/config.js`:
   ```js
   window.RELAY_CONFIG = {
     SUPABASE_URL: 'https://xxxx.supabase.co',
     SUPABASE_ANON_KEY: 'your-anon-key-here'
   };
   ```
   *(You can also test keys directly in the browser by clicking the **Demo / Live** pill in the top bar → **Cloud Sync (Supabase)** → **Connect**.)*

### 3. Enable GitHub Pages on `meadtransfer`
1. Push this repo to GitHub (`meadtransfer`).
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, branch **`main`**, folder **`/docs`**, and click **Save**.
4. Your live app will be available at `https://<your-username>.github.io/meadtransfer/` on every phone and computer, syncing live in real time across all 6 stores!

> **Security note:** The default RLS policies in `supabase/schema.sql` allow open read/write with the public `anon` key for fast setup. If you store sensitive inventory publicly, enable **Supabase Auth** and tighten the policies in `supabase/schema.sql` to require authenticated staff.

---

## Optional: Run Locally With Node.js (No Supabase Needed)
```bash
npm start
```
Runs at `http://localhost:3000` with Server-Sent Events (SSE) and atomic JSON persistence (`data/db.json`).
