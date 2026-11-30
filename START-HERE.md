# FoodLens — How to run this on your computer

This is NOT a plain-HTML website, so the "Live Server" button in VS Code will show a blank page. This app is built with React and needs its own tiny server that comes with the project. Follow these steps once — it takes about 3 minutes.

## Step 1 — Extract
Unzip this folder anywhere (for example `Desktop/foodlens`).

## Step 2 — Open it
- **VS Code:** File → Open Folder → pick the `foodlens` folder.
- Or just open the folder in any terminal.

## Step 3 — Install once
Open the terminal in VS Code (menu: Terminal → New Terminal) and run:

```
npm install
```

Wait until it finishes (1–2 minutes).

## Step 4 — Start the app
Run one of these (or double-click the matching start file in the folder):

- Windows: double-click `start-windows.bat`
- Mac/Linux: run `./start-mac-linux.sh`
- Or in the terminal: `npm run dev`

## Step 5 — Open it in your browser
The terminal will show a line like:

```
Local: http://localhost:8080/
```

Ctrl+Click (or Cmd+Click) that link — FoodLens opens. Sign in with Google, email, or phone, then open **Scan** and upload a food photo.

## To stop
Press `Ctrl + C` in the terminal. To start it again later, just do Step 4 again (no need to repeat Step 3).

---

## What's inside
- `src/` — all the app code (pages, components, AI food analysis)
- `supabase/` — database setup the backend uses
- `.env` — connection settings for the backend (safe to share, no secret keys)
- `start-windows.bat` / `start-mac-linux.sh` — one-double-click starters

## Still not finished (kept as a to-do list)
See `roadmap.md` — comments on posts, daily goals/streaks, and final polish.
