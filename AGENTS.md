# AGENTS.md

Instructions for AI coding agents working in `fee-portal`.

## Project Overview
**Fragrance Experience Portal** (`fee-portal`) is a React 18 + Vite + Tailwind CSS v4 + Supabase SPA for an FMCG Fragrance/Perfume company's **Fragrance Experience Experts (FEEs)** and **Admins**.

## Commands
- `npm install` — install dependencies
- `npm run dev` — start local Vite dev server (`http://localhost:5173/`)
- `npm run build` — production build (`dist/`)
- `npm run preview` — preview production build

## Environment Variables
Configured in `.env.local` (gitignored; template in `.env.example`):
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY` (publishable key)

Never commit `.env`, `.env.local`, or `service_role` keys.

## Architecture & Key Rules
- **Auth & Roles (`src/context/AuthContext.jsx`, `src/components/AuthScreen.jsx`):**
  - **Employees (`role = 'fee'`):** Sign in via **Bizom ID** (`fee_id`, e.g., `IBEL0100`) + password using the `employee-auth` Supabase Edge Function. Email is optional on **First-Time Activation**.
  - **Admins (`role = 'manager'`):** Sign in via email + password (`?admin=1` or **Admin Access →**). First admin can be bootstrapped via `public.bootstrap_first_admin` only when no active admin exists.
- **Role-Based UI (`src/App.jsx`):**
  - **Employees** see: `Daily Report`, `Activities`, `Know My Outlet`, `My Progress`.
  - **Admins** see only: `Full Dashboard` and `Admin Console` (no `Daily Report` or `Know My Outlet`).
  - Admin (`role = 'manager'`) accounts are excluded from `public.fee_scorecard`, `get_fee_scorecard()`, and dashboard report tables.
- **Daily Report (`src/components/DailyReportForm.jsx`):**
  - 5-card interactive stepper (`Shift & Location`, `Staff Training`, `Customer Trials`, `Sales & Pack Mix`, `LMS & Next Plan`), with `Week Off` / `Store Closed` short-circuit.
  - Captures browser GPS (`src/lib/geo.js`) and computes distance against the outlet's coordinates (`<= 200m` = `In Outlet`, `> 200m` = `Outside Outlet`) + `submitted_at` timestamp.
  - Generates a pre-filled WhatsApp `*Evening Report Format*` summary (`src/lib/whatsappSummary.js`) after submission.
- **Admin Console (`src/components/AdminPanel.jsx`):**
  - **Employees:** Onboard manually (with optional custom `FEE ID`) or bulk-upload via **Upload Employee CSV** (`src/lib/employeeCsvImport.js`).
  - **Store Onboarding & Linking:** Stores are onboarded exclusively via **Upload Outlet Master CSV** (`src/lib/outletCsvImport.js`), which **replaces all previous rows** in `public.outlets`. Link outlets to `role = 'fee'` employees inline.
  - **Activity Forms & Announcements:** Create dynamic custom activity forms and post zone-targeted announcements.
- **Database & RLS:**
  - All tables have RLS enabled (`public.fees`, `public.outlets`, `public.daily_reports`, `public.announcements`, `public.activity_forms`, `public.activity_responses`).
  - Helper functions `private.is_manager()` and `private.current_fee_id()` live in the unexposed `private` schema.
  - Keep `npm run build` passing after any UI or library changes.
