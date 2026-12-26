# FEE Operations Portal

React + Vite + Tailwind CSS + Supabase (PostgreSQL) web app for Field Experience Executives (FEEs) and Managers.

## Features
- **Daily Report Form:** Unified 6-section report with same-screen `FEE Name` → assigned outlet filtering, `Week Off` / `Store Closed` short-circuit, live total units counter, and `localStorage` draft saving.
- **Onboarding & Auto-Assign:** Single-screen forms to onboard new FEEs and Outlets, with automatic City/Zone assignment when no FEE is manually selected.
- **Progress Dashboard:** Executive KPI cards, FEE scorecard leaderboard (`fee_scorecard` SQL view), and latest daily reports log.

## Quick Setup
1. Run `supabase/schema.sql` in your Supabase SQL Editor.
2. Copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Install dependencies and start the dev server:
   ```bash
   npm install
   npm run dev
   ```
4. Deploy to Vercel by importing the repo and adding `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Environment Variables.
