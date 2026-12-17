# Manual Audit Tasks

Updated: 2026-12-08

These checks need deployed access or source confirmation before a production data release.

- Confirm `/api/health/supabase` returns `ok: true` from the production domain.
- Add a rate-limit rule in the Vercel Firewall for server-function and `/api/` requests; the app has none of its own.
- Confirm service-role and database credentials are server/workflow-only and absent from client bundles and logs.
- Verify Google sign-in, sign-out, profile controls, account export, and account deletion on a deployed preview.
- Compare `data/season_state.json` with the official calendar and published results. The current snapshot ends at Abu Dhabi, Round 23, with no next 2026 race.
- Verify Home, Race Week, Analysis, Vs, Picks, Championship, and legal pages on desktop and mobile after deployment.
- Review any moderate dependency advisories from `npm audit --omit=dev --audit-level=high` before promotion.
