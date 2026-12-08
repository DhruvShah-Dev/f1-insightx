# F1 InsightX

Formula 1 race intelligence for the 2026 season: race reports, driver comparisons, telemetry context, championship standings, and fan picks.

[Live site](https://f1-insightx.vercel.app/) · [Documentation](docs/README.md) · [Data platform](data/README.md)

![2026 F1 InsightX champions home page](docs/screenshots/home.png)

## Product

| Page | Purpose |
| --- | --- |
| **Home** | Season leaders, recent races, and the next available event. |
| **Race Week** | Schedule, circuit, weather, and projections when a future weekend is available. |
| **Analysis** | Completed Grand Prix reports covering results, pace, tyres, strategy, and race evidence. |
| **Vs** | Session-based driver comparisons for gear, straights, corners, pit stops, and race dominance. |
| **Picks** | Qualifying, race, position, and speed picks with locks and completed-round scoring. |
| **Championship** | Driver and constructor standings, wins, and season rankings. |

| Analysis | Driver comparison |
| --- | --- |
| ![2026 race analysis index with Abu Dhabi Grand Prix](docs/screenshots/race-analysis.png) | ![Max Verstappen and Oscar Piastri comparison](docs/screenshots/driver-comparison.png) |

| Picks | Championship |
| --- | --- |
| ![2026 picks board after Abu Dhabi](docs/screenshots/picks.png) | ![2026 final driver and constructor standings](docs/screenshots/championship.png) |

Screenshots captured from the live site on **8 December 2026**. The validated local [season state](data/season_state.json) covers Round 23, Abu Dhabi; there is no upcoming 2026 race. Screenshots are point-in-time views, not a freshness guarantee.

## Stack and data

The active app is **TanStack Start + React + TypeScript** at the repository root. Supabase provides account services and optional public product reads. Validated offline builders combine **OpenF1** session data with **Jolpica** reference results; FastF1 remains historical evidence. Public routes can use a bundled fallback snapshot when Supabase product data is unavailable. Raw telemetry is never a browser payload.

Picks editing requires sign-in. Picks are saved in browser storage for the signed-in account and do not sync across devices. See the [data guide](data/README.md) for coverage, quality reports, and refresh steps.

## Run locally

Requirements: Node.js 20+, npm 10+. Python 3.11+ is needed only for data pipeline work.

```sh
npm install
cp .env.example .env.local
npm run dev
```

Open `http://127.0.0.1:8080`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local` for Supabase reads and sign-in. Without them, public data routes use the bundled fallback. Keep server keys out of client variables and Git.

```sh
npm run lint
npm run build
python check_generated_artifacts.py
```

## Repository guide

| Path | Purpose |
| --- | --- |
| [src/routes](src/routes/README.md) | Active product pages |
| [src/components](src/components) | Shared UI and report views |
| [src/lib](src/lib) | Server functions, data access, and fallbacks |
| [public/assets](public/assets) | Shipped images, logos, and circuit assets |
| [data](data/README.md) | Offline builders, validators, compact release views |
| [docs](docs/README.md) | Architecture, development, deployment, operations |

`apps/web` is an archived Next.js application. Raw and staged downloads and bulk generated datasets stay local; compact files imported by the active app remain tracked for CI and deployments. Pushes to `main` sync with Lovable, so published Git history must remain intact.

**Topics:** Formula 1 · F1 analytics · race telemetry · driver comparison · race strategy · sports data visualization · OpenF1 · TanStack Start · Supabase
