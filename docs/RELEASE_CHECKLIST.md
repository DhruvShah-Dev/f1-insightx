# Release Checklist

The root TanStack Start app deploys from Git. Keep its compact build imports tracked; publish bulk data through Supabase or a separate data artifact process.

## Repository Artifact Policy

| Keep in Git | Keep local or publish separately |
| --- | --- |
| App code, SQL, tests, docs, shipped images | Raw and staged provider downloads |
| `src/data` fallback snapshot, `data/season_state.json` | Canonical and telemetry-feature tables |
| Compact imported reports, analytics segment map, trace manifest and trace shards | Bulk analytics indexes, session shards, and race-analysis CSVs |
| Small curated, Race Week, Picks, and strategy CSVs needed for release | QA captures and Codex working context |

`check_generated_artifacts.py` rejects new bulk files. Untracking a generated file leaves its local copy in place; it does not remove earlier Git history.

## Runtime Dependencies

| Surface | Production source | Bundled fallback or required file |
| --- | --- | --- |
| Home, Race Week, Championship, Analysis, Picks | Supabase public product views when configured | `src/data` fallback snapshot and `data/season_state.json` |
| Vs | Supabase comparison views | Tracked segment map, representative trace manifest and shards; unavailable states when evidence is missing |
| Account | Supabase Auth and profile tables | None |
| Data release status | Product data freshness | Tracked compact manifest and quality reports |

The 2026 season state currently records Abu Dhabi, Round 23, as the latest completed race and no next race. Recheck `data/season_state.json` for each release.

## Rebuild Order

Use the [data platform guide](../data/README.md) for the current source,
canonical, telemetry, analytics, race-analysis, and loader commands. Run only
the builders affected by the release, then their validators. Refresh the
product manifest and season state last.

## Season-State Refresh Order

Season-state must be generated after every product surface it summarizes:

1. Refresh curated schedule/results.
2. Rebuild Race Week for the current next race.
3. Rebuild strategy-modeling views if the next race changed.
4. Rebuild analytics/Compare views if telemetry/product availability changed.
5. Rebuild Analysis views if a completed race was added.
6. Build and validate the product manifest.
7. Build and validate season state.

Expected commands:

```bash
python build_product_manifest.py
python validate_product_manifest.py
python build_season_state.py
python validate_season_state.py
```

Before public deployment, confirm:

- latest completed scheduled race is correct for the deployment date
- latest completed race with results is honest
- latest telemetry/product race is honest
- next race, if present, is actually in the future
- warnings are visible or operationally accepted

## Vercel Deployment Flow

Recommended Vercel settings:

- Root Directory: repository root
- Install Command: `npm install`
- Build Command: `npm run build`
- Node: 20+; Node 22 preferred

Required environment variables:

- `NEXT_PUBLIC_APP_URL`
- `NEXT_PUBLIC_PRIVACY_CONTACT_EMAIL`
- `VITE_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY` or `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

Use configured Supabase product views for current public data. Set
`F1_INSIGHTX_PUBLIC_DATA_SOURCE=local` only when intentionally testing the
bundled fallback. Keep the compact static imports in the repository for either
mode. Load large rebuilt product tables into Supabase before announcing new
race coverage.

## Supabase Migration and Grant Order

Apply the ordered base SQL under `data/sql/`, then the dated migrations under
`supabase/migrations/`. The full data loader reapplies the current migrations
after its base schema step.

Then verify:

- `public.races` is readable through anon for heartbeat.
- public product/reference tables are read-only for anon/authenticated.
- `user_profiles` has no anon access.
- `user_profiles` authenticated access is still constrained by RLS ownership.
- service role key exists only in server/Vercel env, never browser code.

## Heartbeat Verification

Configure GitHub repository variable:

```text
F1_INSIGHTX_HEARTBEAT_URL=https://<production-domain>/api/health/supabase
```

After deployment:

1. Open `/api/health/supabase`.
2. Confirm response contains `"ok": true` and `"source": "supabase"`.
3. Manually run the `Supabase Heartbeat` GitHub Actions workflow.
4. Confirm logs report `Supabase heartbeat OK`.

If heartbeat fails, check Supabase env vars, grants, RLS, `public.races` row
count, project pause/billing state, and production domain configuration.

## Pre-Deploy Checks

```bash
python check_generated_artifacts.py
npx tsc --noEmit
npm run lint
npm run build
```

For a data release, validate the product manifest and season state after the
affected builders. If the release changes Compare traces:

```bash
python validate_analytics_telemetry_traces.py
python data/validate_analytics_runtime_assets.py
```

If deployment includes Analysis:

```bash
python validate_race_analysis_views.py
```

## Post-Deploy QA Flow

Check these URLs on preview and production:

- `/`
- `/raceweek`
- `/championship`
- `/analysis`
- the latest available `/analysis/$slug` report
- `/vs`
- `/picks`
- `/account`
- `/privacy`
- `/terms`
- `/cookies`
- `/api/health`
- `/api/health/supabase`
- Supabase-backed auth/profile server functions

Viewport checks:

- desktop 1440
- laptop 1280
- tablet 768
- mobile 390

Public-access QA must confirm:

- no raw telemetry runtime reads
- no true ERS/battery claims
- approximate segment wording remains visible
- Race Week, Home, Compare, Analysis, Championship, and Picks agree on season state
- Compare same-team driver comparisons remain visually distinct and label comparison colors as a visual aid
- Native dropdown options are readable before hover, and scrollable rails expose a thin custom scrollbar
- Google auth errors degrade cleanly and email fallback is visible
- cookie preferences do not block core navigation after a user choice
- generated artifact gaps produce intentional unavailable states

## Release Decision Gates

Do not promote production if any P0 gate fails:

- build/test/TypeScript/lint fail
- generated artifact guard fails
- season state contradicts current schedule/results
- Supabase heartbeat fails with production env
- Google OAuth is suspended or misconfigured and email fallback is not working
- Compare flagship route lacks required runtime artifacts without a deliberate degraded-state decision
