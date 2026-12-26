# CONTEXT.md

## Domain Context
This application is the **Fragrance Experience Portal** for an FMCG Perfume/Fragrance company's field team:
- **Fragrance Experience Experts (FEEs):** Field staff assigned to retail outlets who conduct staff fragrance training, customer scent trials, consultations, and track daily pack-mix sales (`18ml`, `30ml`, `75ml`, `100ml`, `Deo 150ml`, `Gift Pack 18ml`).
- **Admins (Managers):** Operations managers who onboard employees, upload the Outlet Master CSV, link outlets to FEEs, publish custom Activity Forms, post Announcements, and monitor organization-wide performance.

## Tech Stack
- **Frontend:** React `^18.3.1`, Vite `^5.4.1`, Tailwind CSS `^4.0.0` (`@tailwindcss/vite`)
- **Backend:** Supabase (`@supabase/supabase-js` `^2.45.0`) — PostgreSQL, Supabase Auth, RLS, and Edge Functions (`employee-auth`).

## Key Files
- `src/App.jsx` — Role-gated shell, navigation, and `AnnouncementBoard`
- `src/context/AuthContext.jsx` — Session management, `employee-auth` Bizom ID login/activation, and `fees` profile linking
- `src/components/AuthScreen.jsx` — Employee Login (Bizom ID), First-Time Activation (optional email), and Admin Access portal
- `src/components/DailyReportForm.jsx` — 5-card daily report stepper with GPS geofencing and WhatsApp summary
- `src/components/KnowMyOutlet.jsx` — Outlet search, Outlet Master details, embedded Google Maps location, and visit history
- `src/components/Dashboard.jsx` — Date-filtered Full Dashboard (Admin) and My Progress (Employee) via `get_fee_scorecard` RPC
- `src/components/AdminPanel.jsx` — Employee onboarding/CSV, Outlet Master CSV replacement & linking, Activity Forms builder, and Announcements
- `src/components/ActivityFormsPanel.jsx` — Employee view for submitting Admin-created activity forms with WhatsApp summary
- `src/components/AnnouncementBoard.jsx` — Zone-targeted announcement banner
- `src/components/PerfumeLoader.jsx` — Animated perfume flacon & mist loading indicator
- `src/lib/geo.js` — Browser geolocation & 200m Haversine geofence (`In Outlet` / `Outside Outlet`)
- `src/lib/whatsappSummary.js` — `*Evening Report Format*` and Activity WhatsApp summary builders
- `src/lib/outletCsvImport.js` — Parser for `OutletMasterReport*.csv`
- `src/lib/employeeCsvImport.js` — Parser for Employee Master CSV (`FEE ID`, `FEE Name`, `Phone / Email`, `City`, `Zone`, `Status`)
- `supabase/schema.sql` — Base database schema

## Supabase Objects
- **Project Ref:** `qtpekvzifxmiwgwxienk` (`ap-south-1`)
- **Tables:** `public.fees`, `public.outlets`, `public.daily_reports`, `public.announcements`, `public.activity_forms`, `public.activity_responses`
- **Views & RPCs:** `public.fee_scorecard` (`security_invoker = true`), `public.get_fee_scorecard(p_from, p_to)`, `public.has_active_admin()`, `public.bootstrap_first_admin()`, `public.create_fee_profile()`, `public.claim_fee_profile()`
- **Edge Functions:** `employee-auth` (`login` and `activate` by Bizom ID)
