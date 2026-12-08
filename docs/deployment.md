# Deployment

## Target Stack

- TanStack Start root app on Vercel/Lovable
- Supabase for auth, profile, and database-backed surfaces
- Offline Python builders for Jolpica and OpenF1, legacy FastF1 evidence, Race Week, strategy modeling, analytics/Compare, representative telemetry traces, and Analysis product views

## Vercel Setup

Recommended project settings:

- `Framework Preset`: Vite / Other
- `Root Directory`: repository root
- `Install Command`: `npm install`
- `Build Command`: `npm run build`

Required environment variables:

- `NEXT_PUBLIC_APP_URL`
- `NEXT_PUBLIC_PRIVACY_CONTACT_EMAIL`
- `VITE_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY` or `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

`SUPABASE_SERVICE_ROLE_KEY` must remain server-side only.

## Generated Data Expectations

The app consumes Supabase product views and a compact bundled fallback. Keep
the statically imported manifests, quality reports, segment map, compressed
comparison session assets, and representative trace assets in Git. Raw archives, staged data, canonical
tables, bulk analytics/analysis CSVs, and telemetry parquet stay local.

For a full offline data rebuild, run the relevant builders before validation
and Supabase loading:

```bash
python build_canonical_sessions.py --start-season 2020 --end-season 2026
python build_telemetry_features.py --start-season 2020 --end-season 2026
python data/build_strategy_lab_layers.py
python data/build_race_week_layers.py
python data/build_analytics_views.py
python data/build_analytics_indexes.py
python data/build_analytics_telemetry_traces.py
python data/build_race_analysis_views.py
python validate_canonical_sessions.py
python validate_telemetry_features.py
python validate_analytics_views.py
python data/validate_analytics_runtime_assets.py
python validate_analytics_telemetry_traces.py
python validate_race_analysis_views.py
python build_product_manifest.py
python validate_product_manifest.py
python build_season_state.py
python validate_season_state.py
python check_generated_artifacts.py
```

For a data release, validate the rebuilt tables and load them into Supabase
before publishing new coverage. `data/season_state.json` is the source of truth
for the current release claim.

## Runtime Boundaries

- The active UI is the root TanStack Start app. `apps/web` is archived and its scripts intentionally fail.
- Server functions and route loaders should read product views only.
- Compare detail modes should use session-scoped indexed shards.
- Compare representative traces should come from offline trace artifacts only.
- Raw telemetry processing belongs in offline Python builders.
- Energy deployment is a proxy, not true battery or ERS telemetry.
- Segment IDs are approximate until manually refined circuit maps exist.
- Same-team Compare colors are visual aids and do not change source-derived constructor labels.

## Supabase Heartbeat

Free-tier Supabase projects can pause after inactivity. The repo includes a lightweight scheduled heartbeat in `.github/workflows/supabase-heartbeat.yml`.

Configure the GitHub repository variable:

```text
F1_INSIGHTX_HEARTBEAT_URL=https://<production-domain>/api/health/supabase
```

The endpoint performs one anon-key read against `public.races` and does not touch heavyweight product routes. See `docs/SUPABASE_HEARTBEAT.md`.

## Release Checks

```bash
npm run lint
npm run build
python check_generated_artifacts.py
```

For a data publication, also run the affected validators from
[the data guide](../data/README.md), then validate the product manifest and
season state before loading Supabase.

## Privacy Baseline

The app ships legal/privacy/cookie surfaces and Supabase session cookies. Before public launch, confirm the privacy contact address, data retention behavior, and any analytics or monitoring additions match the published policy.
