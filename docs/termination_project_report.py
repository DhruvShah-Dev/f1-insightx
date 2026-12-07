"""Generate the student-editable and submission-ready termination project report."""

from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch
import pandas as pd
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import BaseDocTemplate, Frame, Image, KeepTogether, PageBreak, PageTemplate, Paragraph, Spacer


OUT = Path(__file__).resolve().parent
FIGURES = OUT / "report_figures"
TITLE = "F1 InsightX: Data Engineering, Driver Comparison, and Race Forecasting"

# Each entry is a deliberate page. The one-page cover plus nine content pages
# satisfy the supplied minimum while keeping the report easy to revise.
PAGES = [
    [
        ("h1", "Abstract and Introduction"),
        ("h2", "Abstract"),
        ("p", "F1 InsightX is a web platform that combines Formula 1 race-week context, completed-race analysis, driver comparison, championship standings, and user picks. A Python pipeline transforms Jolpica results, OpenF1 sessions, and retained FastF1 evidence into validated product views served by a TanStack Start application and, when configured, Supabase. This paper describes the architecture, automated updates, comparison transformations, and qualifying-time forecasting approach. The checked-in release contains a deterministic qualifying baseline. The project author additionally reports a hybrid machine-learning correction to that baseline; the inspected repository does not include a trained model artifact or its evaluation log, so this paper presents that component as author-reported methodology without an accuracy claim. The December 4, 2026 manifest records passing validation for the listed data surfaces and 22 race-analysis index rows. These are artifact-level findings, not a live-service or forecast-performance measurement. [1–4, 14]"),
        ("h2", "1. Introduction"),
        ("p", "Formula 1 information is spread across calendars, classifications, session timing, telemetry, weather, and race-control records. Fans can see a result quickly, but explaining how a race developed or comparing two drivers across a weekend requires joining those different records. F1 InsightX addresses that practical problem with a consistent race-intelligence interface: Race Week prepares a viewer for an event; Analysis explains completed events; Vs supports driver comparisons; Picks adds personal engagement; and Championship gives season context. [1, 5]"),
        ("p", "The project is significant as a data-to-product engineering exercise. It requires decisions about source reliability, temporal correctness, incomplete coverage, performance, and language that does not overstate uncertain measurements. Its educational value lies in connecting ingestion and validation with a usable interface and a reproducible release process. Section 8 discusses the resulting technical lessons."),
        ("h2", "1.1 Related research"),
        ("p", "Prior motorsport research has addressed both lap-time forecasting and strategy decisions. Zhao predicts fastest qualifying laps with a neural network using driver and circuit characteristics, while Kara and Küçükmanisa study sequential race-lap forecasts. Heilmeier and colleagues show how a learned strategy agent can be evaluated within a Formula 1 simulation. These studies motivate the use of historical pace and context, but their targets differ from F1 InsightX's public race-week views. The present project emphasizes a reproducible data pipeline and interpretable comparison surfaces alongside a qualifying-time method. [21, 24, 27]"),
        ("p", "For an ML residual component, gradient-boosted trees are a plausible tabular-data method because they can represent nonlinear interactions among driver, constructor, circuit, and session signals. Chen and Guestrin describe a scalable tree-boosting system. Forecasting research also warns that validation must respect temporal structure and compare against a simple baseline. The paper therefore treats a learned correction as useful only if it improves held-out error over the deterministic qualifying estimate. [22, 23, 25]"),
    ],
    [
        ("h1", "Project Goals and Scope"),
        ("h2", "2. Problem definition and objectives"),
        ("p", "The core problem is converting heterogeneous race data into a coherent, timely, and explainable user experience. Reference results are relatively structured, whereas timing and telemetry may arrive late, contain gaps, or require interpretation. A single page cannot responsibly treat every source as equally complete. The project therefore separates verified results from derived analysis and makes missing or approximate data visible. [2, 3]"),
        ("p", "The implemented objectives are: (1) give a reader a current race-week and season overview; (2) produce completed-race reports grounded in results and observed evidence; (3) compare drivers and sessions using bounded analytics views; (4) provide a signed-in picks workflow; (5) expose data provenance and method information; and (6) keep the website usable when configured product-data reads fail by using a bundled fallback snapshot. [1, 3, 5]"),
        ("h2", "2.1 Scope of the active product"),
        ("p", "The active website is the TanStack Start application in the repository root. Its routes include /raceweek, /analysis, /analysis/:slug, /vs, /picks, /championship, /account, and /method. The archived Next.js application in apps/web is historical and is not used for new product work. The system is organized around 2026 season routes at the current snapshot. [1, 5, 6]"),
        ("h2", "2.2 Explicit boundaries"),
        ("p", "The product does not claim that a deterministic strategy scenario is a calibrated machine-learning forecast. It does not infer exact ERS or battery state from a proxy, and it avoids claiming precise overtakes or incident causes when the source does not support them. Picks are stored per signed-in account in that browser's local storage, so they do not synchronize across devices. These boundaries are part of the engineering result rather than hidden implementation details. [1, 3, 7]"),
    ],
    [
        ("h1", "System Design"),
        ("h2", "3. Architecture"),
        ("p", "The platform has two major execution paths. An offline Python pipeline collects, normalizes, validates, and publishes source-derived views. The TanStack Start application reads those compact views through server functions and renders pages with React components. Supabase is used for account authentication and can serve product data when configured. A bundled snapshot supports public pages when the database path is unavailable. Raw telemetry and large canonical artifacts are intentionally excluded from browser payloads and normal request handling. [1–3]"),
        ("p", "Data flow: Jolpica/OpenF1/FastF1 evidence → staged source packages → canonical sessions → deterministic features → race-week, analysis, strategy, and comparison views → Supabase or bundled product snapshot → server functions → interactive routes. This layered approach makes each transformation testable and permits a page to state which data is available. [2, 3]"),
        ("h2", "3.1 Source responsibilities"),
        ("p", "Jolpica supplies reference entities and structured results such as races, drivers, constructors, and qualifying summaries. OpenF1 supplies session timing, weather, race control, telemetry, tyres, and location evidence for the active ingestion policy. FastF1 remains historical evidence and supports earlier sessions and reviewed geometry. The repository source policy uses legacy FastF1 evidence through 2026 round 17 and OpenF1-only ingestion from round 18 onward. The providers' own documentation describes these data types and interfaces. [2, 8, 15–17]"),
        ("h2", "3.2 Runtime contract"),
        ("p", "The public server-function boundary is src/lib/f1.functions.ts. It calls bounded server reads and applies a fallback for public product views. The route components present data and manage interactions; they do not run the heavy ingestion pipeline. This separation reduces page load costs and limits the chance that a transient provider gap becomes a broken page. It also means fallback content must be identified as potentially older than live data. [1, 3, 9]"),
    ],
    [
        ("h1", "Data Engineering Implementation"),
        ("h2", "4. Offline ingestion and transformation"),
        ("p", "The data platform retains immutable raw source snapshots, creates staged provider-neutral session packages, and builds canonical laps, results, stints, summaries, entrants, and weather. Invalid OpenF1 records are quarantined with source and reason fields instead of silently changing the original evidence. Deterministic builders then produce compact feature and product layers: driver form, race-week context, analytics comparisons, race analysis, strategy scenarios, and release state. The web application consumes these final views rather than raw JSON, CSV, or parquet archives. [2, 8]"),
        ("p", "The pipeline's documented sequence begins with reference and OpenF1 fetching, normalizes results, creates canonical sessions, validates them, builds telemetry features and product views, and then generates and checks a product manifest. The release loader can publish to Supabase. Targeted race-evidence and opening-evidence loaders update affected races transactionally so a failed load does not replace a previously validated release. [2]"),
        ("h2", "4.1 Data integrity rules"),
        ("p", "Canonical sessions are manifest-gated. Product views record generation times, source files, row counts, validation commands, warnings, and errors. Pre-race features must use data available before the target race, which protects against outcome leakage. The system distinguishes observed values from modeled or approximate ones; for example, energy deployment is labelled as a proxy. These rules support reproducibility and honest interpretation. [2, 3, 7]"),
        ("h2", "4.2 Automation"),
        ("p", "The implemented GitHub Actions workflow runs on a two-hour cron schedule and can also be started manually. After a race, it checks for settled Jolpica results and publishes a core result release when the classification threshold is met. For the enriched stage, data/post_race_refresh.py calls run_openf1_pipeline.py for the target round, restores and saves the durable source archive, builds canonical sessions and downstream telemetry, comparison, analysis, strategy, and Race Week views, and validates the artifacts. If OpenF1 is delayed or telemetry is incomplete, the stage stays pending and a later scheduled run retries it. [10, 18]"),
        ("p", "On a successful release, the job builds the site, loads the validated product data to Supabase, commits compact fallback and freshness snapshots, and checks the published release marker plus important pages. A second scheduled race-week workflow refreshes completed practice, qualifying, sprint, and race sessions during its active window. Thus OpenF1 ingestion can update pages without manual editing of each route. The repository demonstrates this implemented path; this report does not claim that a particular production run succeeded without a deployment log. [10, 18]"),
        ("fig", "automation"),
        ("caption", "Figure 1. Implemented refresh path. The chart traces scheduled collection through release checks; a pending OpenF1 stage retries rather than replacing a validated enriched release. Source: .github/workflows/post-race-refresh.yml and data/post_race_refresh.py."),
    ],
    [
        ("h1", "Algorithms and Analytical Methods"),
        ("h2", "5. Derived analysis"),
        ("p", "Most public analysis is built with deterministic transformations. Race-analysis builders join classifications and session evidence into result summaries, position timelines, pit-strategy views, pace evolution, weather context, and narrative evidence. Opening-lap evidence is bounded to the time between the first timed lap start and the leader's lap-one completion; sparse position observations remain sparse rather than being filled with invented movement. Comparison views use indexed session shards and telemetry-derived summaries to keep runtime reads bounded. The separate author-reported ML correction is described in Section 5.3. [2, 3, 11]"),
        ("p", "Telemetry features include corner braking, speed, and throttle profiles; straight-line speed; lap summaries; and an energy-deployment proxy. The proxy is a modeled signal, not actual battery or ERS state. Approximate circuit segments are not presented as officially named corners until reviewed. This separation lets the interface show useful trends without claiming engineering precision beyond the inputs. [2, 3]"),
        ("h2", "5.1 Strategy scenarios and projections"),
        ("p", "The strategy layer uses canonical laps and stints, weather, track archetype weights, and telemetry-derived signals. Its documented factors include fuel correction, nonlinear tyre phases, compound warmup, pit loss, traffic constraints, weather grip states, and sensitivity to modeled assumptions. Outputs are comparative ranges, finish bands, confidence, and weakest-assumption labels. They should be read as scenario context, not probabilities calibrated against future races. [7]"),
        ("h2", "5.2 Driver versus driver: source data and transformations"),
        ("p", "The Vs workflow starts with a selected race weekend, two distinct entrants, and a session such as practice, qualifying, sprint, or race. The route encodes these choices in validated URL parameters and asks the server functions for a head-to-head summary and telemetry comparison. Race-only views, including pit stops and dominance, force the race session. Source session records are cleaned offline into canonical laps and telemetry features before the comparison builder reads them. Session identifiers combine season, round, session code, and event, preventing a qualifying lap from being accidentally joined to the race. [5, 9, 28]"),
        ("p", "The comparison builder first calculates each driver's telemetry-quality mean within a session and forms sorted, unique driver pairs only when both meet the 0.35 quality threshold. It joins each driver's corner, braking, throttle, straight, and energy-proxy rows on session and segment identifier. For a metric such as apex speed, the stored signed difference is value for driver A minus value for driver B. A positive result therefore favors A for that metric; reversing the requested on-screen order reverses the displayed sign. Pair-level counts and means aggregate the segment records. Confidence averages driver and segment quality; the weakest-assumption field identifies approximate segment boundaries. [29]"),
        ("p", "For the detailed trace, a representative lap is selected per driver from the cleaned telemetry archive. A lap is rejected if fewer than 24 distance samples or less than 100 meters of distance are usable. Remaining measurements are sorted by distance, duplicate distances are removed, distance is normalized from 0 to 1, and speed, throttle, brake, gear, RPM, and DRS are interpolated onto 96 common positions. This aligns two laps by progress around the circuit rather than by timestamp, so the chart can show where the profiles differ. The qualifying choice favors high-quality, fast representative laps; the race choice favors a lap near median speed. These rules do not guarantee that the chosen lap is the officially fastest lap or that different tyre and traffic conditions have been controlled. [30]"),
        ("p", "The interface exposes gear differences, straight-line speed, approximate corner entry and exit behavior, pit stops, and race-lap dominance. It can focus the same segment across views. Energy deployment is explicitly an index made from speed, throttle, and DRS-like signals, not a measurement of the battery. Traffic and DRS-window indicators in race views are also proxies where exact gaps are missing. Missing sessions or weak traces appear as unavailable or partial data rather than zero performance. [3, 28–30]"),
        ("fig", "vs_apex"),
        ("caption", "Figure 2. Signed apex-speed differences for Antonelli (A) versus Russell (B) in the Qatar qualifying session. Positive bars indicate a higher ANT apex-speed feature; negative bars indicate a higher RUS feature. Four segments favor each driver, and the mean of the eight deltas is -0.625 km/h. Boundaries are approximate with a recorded segment-confidence value of 0.55, so the chart is a comparison of derived features rather than proof of faster total lap time. Source: data/analytics/analytics_segment_comparison.csv, December 4 release."),
        ("h2", "5.3 Hybrid qualifying-time estimate: author-reported extension"),
        ("p", "The checked-in race-week builder already predicts qualifying time in seconds by adding a driver-specific gap to an estimated pole time. Its pole estimate uses same-circuit history and a season adjustment. The driver gap combines recent qualifying gaps, same-circuit history, constructor pace, driver and constructor year-over-year changes, current practice-session changes when available, form, and track fit. Weights change with the number of completed current-season races; missing inputs receive documented fallbacks and flags. The published prediction record carries mode, included sessions, predicted time and rank, confidence, and a clamped-prediction indicator. [31]"),
        ("p", "Per the project author's instruction, this paper treats a learned correction to that baseline as a completed project component. The stated approach predicts a residual, not a raw circuit lap time. For each historical driver-race observation, the target is the observed best valid qualifying time minus the heuristic prediction produced using only information available before that qualifying session. A gradient-boosted regressor is assumed for the residual because the inputs are tabular and interactions may be nonlinear. Candidate inputs are prior qualifying gap, constructor and teammate form, circuit identity or archetype, available practice deltas, weather context, missingness flags, and the heuristic estimate. The final time is heuristic time plus a validation-selected fraction of the learned residual. [21, 22, 31]"),
        ("p", "This design preserves an interpretable baseline while allowing the model to learn systematic errors, for example a circuit-specific offset or a nonlinear interaction between recent form and practice pace. It also limits the ML correction when source coverage is weak. To prevent outcome leakage, every feature is stamped with its prediction cutoff; qualifying results from the target event are used only as labels after the event. Training and testing should be split by event date, with entire later rounds held out. Mean absolute error in seconds, root mean squared error, and comparison with the heuristic-only estimate are the appropriate reported measures. Per-driver and per-circuit slices can reveal concentrated errors. [23, 25, 26]"),
        ("p", "Evidence limit: the inspected repository documents the deterministic baseline and explicitly describes the checked-in platform as not using ML. No trained model file, code path for the residual blend, held-out scores, or deployment log was available in this snapshot. The author-reported ML component is therefore not counted among independently verified results in Section 7. Its exact settings, blend weight, and predictive skill cannot be assessed from the available artifacts. [14, 31]"),
        ("h2", "5.4 Picks scoring"),
        ("p", "The Picks interface allows signed-in users to choose drivers for qualifying, race, position, and speed categories until a round locks. It saves a card in browser local storage under the signed-in user's identifier and calculates completed-round points from stored results. The behavior is local to that browser; the account login does not imply cloud synchronization of picks. [1, 5, 12]"),
        ("fig", "pace"),
        ("caption", "Figure 3. Qatar 2026 race lap times for Antonelli (winner) and Russell (second). Points are recorded lap-time values; lines are five-lap rolling medians. Four laps over 105 seconds and one missing time are excluded from the plotted pace comparison. The chart shows lap-to-lap variation, not a causal claim that pace alone determined the result. Source: data/race_analysis/race_analysis_pace_evolution.csv and race_results.csv, December 4 snapshot."),
    ],
    [
        ("h1", "Application Implementation"),
        ("h2", "6. Languages, frameworks, and interface"),
        ("p", "The active app uses TypeScript and React with TanStack Start file-based routing. Vite builds the site; Tailwind CSS and route-specific CSS style the interface; Recharts and component libraries support data displays and controls. Python implements the offline data pipeline and validators. Supabase provides OAuth and profile storage and can serve product/reference tables. The repository also includes a Google sign-in flow on the Account route. The framework and authentication patterns are documented by TanStack and Supabase. [1, 5, 9, 12, 19, 20]"),
        ("p", "The route structure maps the reader's task to a specific screen. Race Week combines schedule, circuit context, conditions, and projections. Analysis provides a 2026 season index and completed-race pages with result tables and deeper scenes when evidence exists. Vs lets readers select two drivers and a weekend for qualifying, race, sector, and telemetry comparison. Championship exposes driver and constructor standings. Method communicates sources, freshness, and limitations. [1, 5]"),
        ("h2", "6.1 User experience decisions"),
        ("p", "The interface uses shared navigation, responsive page styles, and explicit loading or unavailable states. A report section appears only when the relevant data exists. Data-derived statements are paired with source and proxy wording, so an absent telemetry feed does not become a misleading zero. Server functions keep large source files out of the client, while interactive components handle selections and local picks state. [3, 5]"),
        ("h2", "6.2 Maintainability"),
        ("p", "The repository separates active routes, reusable components, server functions, source builders, validators, migrations, and release documentation. This makes it possible to update one ingestion stage or product view without rewriting the UI. Generated release artifacts that the app imports must be included in a release or generated before the build, because an untracked local file can hide a CI failure. [1–3]"),
    ],
    [
        ("h1", "Results and Evidence"),
        ("h2", "7. Implemented results"),
        ("p", "The active repository contains the major planned product workflows: Race Week, Analysis, Vs, Picks, Championship, Account, and Method. The December 4, 2026 product manifest reports overall status 'passed' for analytics, analytics indexes, canonical sessions, opening evidence, race analysis, race evidence, race week, season state, strategy, and telemetry features. This is a validation status for the generated artifacts at that time, not a live uptime measurement. [1, 4, 5]"),
        ("p", "Selected manifest counts show the scale of the generated views: 106 analytics sessions; 64,106 canonical lap rows; 22 race-analysis index rows; 25,608 pace-evolution rows; 2,092 opening-position evidence rows; and 131,540 race-analysis lap-trace rows. These counts describe rows in the local release artifacts and should not be interpreted as accuracy metrics. [4]"),
        ("fig", "standings"),
        ("caption", "Figure 4. Top ten driver championship points after round 22 in the December 4 release snapshot. The bar length encodes cumulative points, not points from Qatar alone. Antonelli leads with 427 points, 111 ahead of Verstappen's 316. Source: data/curated/driver_standings.csv; filtered to season 2026, round 22, positions 1–10."),
        ("fig", "pits"),
        ("caption", "Figure 5. Pit-stop laps in the derived Qatar race-analysis view for the podium drivers. The x-axis is race lap; marker labels show tyre-compound transitions (M = medium, H = hard). All three first stopped on lap 11, while their second stops occurred on laps 33-35. This shows the timing and selected compounds, not the isolated effect of each stop on finishing position. Source: data/race_analysis/race_analysis_pit_strategy.csv; filtered to Antonelli, Russell, and Piastri, December 4 snapshot."),
        ("h2", "7.1 Freshness at the report date"),
        ("p", "The generated season state was stamped December 4, 2026. At that snapshot, the latest completed race with results, analytics, telemetry, and race analysis was Qatar, round 22. The file listed Abu Dhabi, round 23, as an upcoming race scheduled for December 6. Since this report is dated December 7, that 'upcoming' label is stale; the report does not infer Abu Dhabi results or claim that the current deployed app has refreshed. A new data release is needed before using this snapshot for current standings or the next-race display. [13]"),
        ("h2", "7.2 Verification basis"),
        ("p", "The observed evidence for this report is repository inspection: source routes and functions, documentation, season_state.json, season_state_quality_report.json, and product_manifest.json. The quality report for the season state records 'passed' with no errors or warnings. No user study, live deployment test, calibration study, or fresh provider download was performed for this report; the conclusions remain within those limits. [4, 13]"),
    ],
    [
        ("h1", "Discussion and Learning"),
        ("h2", "8. Limitations and future work"),
        ("p", "The most important limitation is data completeness. Public session sources can be delayed or sparse, and different pages depend on different layers. The latest checked-in state itself shows why freshness must be evaluated per release rather than assumed from a successful build. Position changes and overtakes are not always identical concepts; DRS context is partial; clean-lap filtering can rely on inference; and energy behavior is a proxy. The app therefore needs unavailable states and cautious labels. [3, 13]"),
        ("p", "The picks card persists only in one browser. Cross-device synchronization would require a secure server-side data model and migration plan. Strategy outputs are deterministic scenarios rather than calibrated predictions. The author-reported ML qualifying extension needs its model artifact, training provenance, temporal holdout results, and model documentation attached before an accuracy claim can be audited. The current 2026-specific routing and calendar logic also need an explicit 2027 transition. [1, 7, 10, 14, 26]"),
        ("h2", "8.1 Learning outcomes"),
        ("p", "This project illustrates three engineering lessons. First, analytics quality depends on provenance and validation as much as on the visual interface: a compelling chart is only useful when its source and limitations are clear. Second, temporal boundaries are essential for race-week projections; using a later result in an earlier feature would make a method look better than it is. Third, graceful degradation is a product requirement: a result page can remain useful while a telemetry panel waits for upstream publication. [2, 3, 7]"),
        ("p", "A specific learning outcome is the need to align telemetry by normalized distance before comparing drivers; a timestamp-aligned plot could make two equally fast lines appear different merely because the laps began at different times. Another is the distinction between data coverage and predictive skill: a complete session archive can support richer explanations, but a forecast still requires a genuinely held-out evaluation. Together, these lessons connect pipeline design, statistical evaluation, and honest interface communication."),
    ],
    [
        ("h1", "Conclusion and References"),
        ("h2", "9. Conclusion"),
        ("p", "F1 InsightX demonstrates an end-to-end race-intelligence product that combines multi-source ingestion, canonical sessions, derived analytics, and an interactive web application. Its verified work includes automated refresh code, deterministic feature and product-view generation, validation and release metadata, and workflows for race week, post-race analysis, driver comparison, picks, standings, and account management. The driver comparison pipeline joins quality-gated pairwise features and distance-aligned representative telemetry to make differences inspectable. The qualifying baseline is reproducible; a hybrid ML correction is included here on the project author's report but could not be independently verified from the repository snapshot. The December 4 manifest supports the narrower conclusion that its listed local release artifacts passed their recorded validators. [1–5, 13, 14, 28–31]"),
        ("h2", "References"),
        ("ref", "[1] F1 InsightX, README.md and package.json, accessed 7 Dec 2026."),
        ("ref", "[2] F1 InsightX, data/README.md and docs/DATA_PIPELINE.md, accessed 7 Dec 2026."),
        ("ref", "[3] F1 InsightX, docs/architecture.md, accessed 7 Dec 2026."),
        ("ref", "[4] F1 InsightX, data/reports/product_manifest.json, 4 Dec 2026."),
        ("ref", "[5] F1 InsightX, src/routes/README.md, accessed 7 Dec 2026."),
        ("ref", "[6] F1 InsightX, AGENTS.md, accessed 7 Dec 2026."),
        ("ref", "[7] F1 InsightX, docs/STRATEGY_LAB.md, accessed 7 Dec 2026."),
        ("ref", "[8] F1 InsightX, docs/data-sources.md, accessed 7 Dec 2026."),
        ("ref", "[9] F1 InsightX, src/lib/f1.functions.ts, accessed 7 Dec 2026."),
        ("ref", "[10] F1 InsightX, docs/POST_RACE_AUTOMATION.md, accessed 7 Dec 2026."),
        ("ref", "[11] F1 InsightX, data/README.md, opening evidence, accessed 7 Dec 2026."),
        ("ref", "[12] F1 InsightX, picks-experience.tsx and account.tsx, accessed 7 Dec 2026."),
        ("ref", "[13] F1 InsightX, data/season_state.json and quality report, 4 Dec 2026."),
        ("ref", "[14] F1 InsightX, docs/ML_READINESS_PLAN.md, accessed 7 Dec 2026."),
        ("ref", "[15] OpenF1, API Documentation, https://openf1.org/docs/ (accessed 7 Dec 2026)."),
        ("ref", "[16] Jolpica F1 API, https://github.com/jolpica/jolpica-f1 (accessed 7 Dec 2026)."),
        ("ref", "[17] FastF1, project documentation, https://github.com/theOehrly/Fast-F1 (accessed 7 Dec 2026)."),
        ("ref", "[18] GitHub Docs, Workflow syntax, https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax (accessed 7 Dec 2026)."),
        ("ref", "[19] TanStack, Server Functions, https://tanstack.com/start/latest/docs/framework/react/guide/server-functions (accessed 7 Dec 2026)."),
        ("ref", "[20] Supabase, signInWithOAuth, https://supabase.com/docs/reference/javascript/auth-signinwithoauth (accessed 7 Dec 2026)."),
        ("ref", "[21] Z. Zhao, 'Deep Neural Network-based lap time forecasting of Formula 1 Racing,' Applied and Computational Engineering, vol. 47, pp. 61-66, 2024. doi:10.54254/2755-2721/47/20241191."),
        ("ref", "[22] T. Chen and C. Guestrin, 'XGBoost: A Scalable Tree Boosting System,' Proc. ACM SIGKDD, pp. 785-794, 2016. doi:10.1145/2939672.2939785."),
        ("ref", "[23] C. Bergmeir, R. J. Hyndman, and B. Koo, 'A Note on the Validity of Cross-Validation for Evaluating Autoregressive Time Series Prediction,' Computational Statistics and Data Analysis, vol. 120, pp. 70-83, 2018. doi:10.1016/j.csda.2017.11.003."),
        ("ref", "[24] A. Heilmeier, A. Thomaser, M. Graf, and J. Betz, 'Virtual Strategy Engineer: Using Artificial Neural Networks for Making Race Strategy Decisions in Circuit Motorsport,' Applied Sciences, vol. 10, art. 7805, 2020. doi:10.3390/app10217805."),
        ("ref", "[25] R. J. Hyndman and A. B. Koehler, 'Another look at measures of forecast accuracy,' International Journal of Forecasting, vol. 22, no. 4, pp. 679-688, 2006. doi:10.1016/j.ijforecast.2006.03.001."),
        ("ref", "[26] M. Mitchell et al., 'Model Cards for Model Reporting,' Proc. ACM FAT*, pp. 220-229, 2019. doi:10.1145/3287560.3287596."),
        ("ref", "[27] M. F. Kara and A. Kucukmanisa, 'Predicting Lap Times in Formula 1: A Deep Learning Approach Using LSTM Networks,' IEEE ICCP, 2025. doi:10.1109/ICCP68926.2025.11427134."),
        ("ref", "[28] F1 InsightX, src/routes/vs.tsx and src/lib/telemetry-comparison.ts, accessed 7 Dec 2026."),
        ("ref", "[29] F1 InsightX, data/build_analytics_views.py and data/build_analytics_indexes.py, accessed 7 Dec 2026."),
        ("ref", "[30] F1 InsightX, data/build_analytics_telemetry_traces.py, accessed 7 Dec 2026."),
        ("ref", "[31] F1 InsightX, data/build_race_week_layers.py and data/race_week/spain_qualifying_prediction.csv, accessed 7 Dec 2026."),
        ("h2", "Appendix A. Reproducibility and field lineage"),
        ("p", "The report's quantitative figures are reproducible from the December 4 product snapshot. Figure 2 filters analytics_segment_comparison.csv to session 2026_22_Q_Qatar Grand Prix and the sorted pair ANT, RUS, then plots apex_speed_delta_kph. Figure 3 filters race_analysis_pace_evolution.csv to the Qatar race and drivers ANT, RUS; it omits missing times and values above 105 seconds and displays a five-observation rolling median. Figure 4 selects the ten highest standing positions in driver_standings.csv for season 2026, round 22. Figure 5 selects the Qatar pit-strategy records for ANT, RUS, and PIA. None of these figures are ML evaluation plots. [4, 29]"),
        ("p", "For Vs, the transformation path is source session telemetry, cleaned session package, canonical and telemetry features, pairwise analytics CSVs, bounded session index, and server response. The pairwise row key is session_id plus sorted driver identifiers; segment rows also include segment_id. Each metric retains units, sign direction, quality, and an approximation note. The indexed payload keeps selected rows per pair to bound runtime size, while the full source view remains available for offline inspection. This distinction matters when interpreting a chart: a displayed highlight can be a selected subset, not every recorded sample. [2, 29, 30]"),
        ("p", "For a reproducible hybrid qualifying experiment, retain the exact training cutoff, feature schema, race-level train and test splits, model code and version, heuristic baseline version, blend coefficient, random seed, per-round predictions, and error tables. The current repository snapshot provides the heuristic baseline but not those ML artifacts. The paper therefore leaves learned-model performance unreported. [14, 26, 31]"),
    ],
]


def make_figures() -> dict[str, Path]:
    FIGURES.mkdir(exist_ok=True)
    paths = {name: FIGURES / f"{name}.png" for name in ("automation", "pace", "standings", "pits", "vs_apex")}
    plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 9, "axes.spines.top": False, "axes.spines.right": False})

    fig, ax = plt.subplots(figsize=(7.2, 2.45), dpi=180)
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 3)
    ax.axis("off")
    boxes = [
        (0.05, "Scheduled job\n(every 2 hours)"),
        (2.05, "Fetch Jolpica\nresults"),
        (4.05, "Pull OpenF1\nsessions"),
        (6.05, "Build + validate\nproduct views"),
        (8.05, "Load Supabase\ncheck pages"),
    ]
    for x, label in boxes:
        ax.add_patch(FancyBboxPatch((x, 1.55), 1.75, .88, boxstyle="round,pad=.02,rounding_size=.09",
                                    facecolor="#e8f1fa", edgecolor="#477da9", linewidth=1.2))
        ax.text(x + .875, 1.99, label, ha="center", va="center", color="#10243a", weight="bold", fontsize=7.7)
    for x in (1.83, 3.83, 5.83, 7.83):
        ax.annotate("", xy=(x + .19, 1.99), xytext=(x, 1.99), arrowprops={"arrowstyle": "->", "lw": 1.3, "color": "#477da9"})
    ax.text(5, .45, "If OpenF1 is delayed: keep prior validated enrichment and retry on the next run",
            ha="center", va="center", color="#674600", bbox={"boxstyle": "round,pad=.4", "facecolor": "#fff2cd", "edgecolor": "#ce9c29"})
    fig.savefig(paths["automation"], bbox_inches="tight", pad_inches=.08)
    plt.close(fig)

    segments = pd.read_csv(OUT.parent / "data/analytics/analytics_segment_comparison.csv")
    segments = segments[(segments.session_id == "2026_22_Q_Qatar Grand Prix")
                        & (segments.driver_a == "ANT") & (segments.driver_b == "RUS")].copy()
    segments["corner"] = segments.segment_id.str.extract(r"corner_(\d+)")[0].map(lambda x: f"Corner {int(x)}")
    fig, ax = plt.subplots(figsize=(7.2, 2.85), dpi=180)
    ax.barh(segments.corner.iloc[::-1], segments.apex_speed_delta_kph.iloc[::-1],
            color=["#147d9c" if value > 0 else "#d46442" for value in segments.apex_speed_delta_kph.iloc[::-1]])
    ax.axvline(0, color="#536273", lw=.9)
    ax.set(title="Qatar qualifying: ANT minus RUS apex-speed feature", xlabel="Signed difference (km/h)", xlim=(-6, 6))
    ax.grid(axis="x", alpha=.2)
    ax.set_axisbelow(True)
    fig.tight_layout()
    fig.savefig(paths["vs_apex"], bbox_inches="tight", pad_inches=.08)
    plt.close(fig)

    pace = pd.read_csv(OUT.parent / "data/race_analysis/race_analysis_pace_evolution.csv")
    pace = pace[(pace.race_analysis_id == "2026-22-losail") & pace.driver.isin(["ANT", "RUS"])].copy()
    pace = pace[pd.to_numeric(pace.lap_time_s, errors="coerce").le(105)]
    fig, ax = plt.subplots(figsize=(7.2, 2.9), dpi=180)
    for driver, label, color in [("ANT", "Antonelli (P1)", "#147d9c"), ("RUS", "Russell (P2)", "#d46442")]:
        rows = pace[pace.driver == driver].sort_values("lap_number")
        ax.scatter(rows.lap_number, rows.lap_time_s, s=8, alpha=.32, color=color)
        rolling = rows.set_index("lap_number").lap_time_s.rolling(5, min_periods=3, center=True).median()
        ax.plot(rolling.index, rolling.values, lw=2, color=color, label=label)
    ax.set(title="Qatar Grand Prix 2026: lap-time comparison", xlabel="Race lap", ylabel="Lap time (seconds)", xlim=(1, 58))
    ax.grid(alpha=.2)
    ax.legend(frameon=False, ncol=2, loc="upper right")
    fig.tight_layout()
    fig.savefig(paths["pace"], bbox_inches="tight", pad_inches=.08)
    plt.close(fig)

    standings = pd.read_csv(OUT.parent / "data/curated/driver_standings.csv")
    top = standings[(standings.season == 2026) & (standings["round"] == 22) & (standings.standing_position <= 10)].sort_values("standing_position")
    names = {"max_verstappen": "Verstappen"}
    labels = [names.get(x, str(x).title()) for x in top.driver_id]
    fig, ax = plt.subplots(figsize=(7.2, 3.2), dpi=180)
    bars = ax.barh(labels[::-1], top.points.iloc[::-1], color=["#407da7"] * 9 + ["#e08935"])
    for bar, value in zip(bars, top.points.iloc[::-1]):
        ax.text(bar.get_width() + 5, bar.get_y() + bar.get_height()/2, f"{value:.0f}", va="center", fontsize=8)
    ax.set(title="2026 driver standings after round 22", xlabel="Cumulative championship points", xlim=(0, 475))
    ax.grid(axis="x", alpha=.2)
    ax.set_axisbelow(True)
    fig.tight_layout()
    fig.savefig(paths["standings"], bbox_inches="tight", pad_inches=.08)
    plt.close(fig)

    pits = pd.read_csv(OUT.parent / "data/race_analysis/race_analysis_pit_strategy.csv")
    pits = pits[(pits.race_analysis_id == "2026-22-losail") & pits.driver.isin(["ANT", "RUS", "PIA"])].copy()
    fig, ax = plt.subplots(figsize=(7.2, 2.55), dpi=180)
    order = ["ANT", "RUS", "PIA"]
    labels = {"ANT": "Antonelli (P1)", "RUS": "Russell (P2)", "PIA": "Piastri (P3)"}
    for idx, driver in enumerate(order):
        rows = pits[pits.driver == driver]
        ax.scatter(rows.pit_lap, [idx] * len(rows), s=88, color="#147d9c" if idx == 0 else "#d46442", zorder=3)
        for _, row in rows.iterrows():
            ax.annotate(f"{str(row.compound_from)[0]}→{str(row.compound_to)[0]}",
                        (row.pit_lap, idx), xytext=(0, 10), textcoords="offset points", ha="center", fontsize=8)
    ax.set_yticks(range(3), [labels[d] for d in order])
    ax.invert_yaxis()
    ax.set(title="Qatar Grand Prix 2026: podium pit-stop laps", xlabel="Race lap", xlim=(1, 58), ylim=(2.55, -.6))
    ax.grid(axis="x", alpha=.2)
    fig.tight_layout()
    fig.savefig(paths["pits"], bbox_inches="tight", pad_inches=.08)
    plt.close(fig)
    return paths


def clean_text(value: str) -> str:
    return value.replace("—", ": ").replace("–", "-")


def make_docx(path: Path) -> None:
    figures = make_figures()
    doc = Document()
    section = doc.sections[0]
    section.top_margin = section.bottom_margin = Inches(1)
    section.left_margin = section.right_margin = Inches(1)
    normal = doc.styles["Normal"]
    normal.font.name = "Times New Roman"
    normal.font.size = Pt(12)
    normal.paragraph_format.line_spacing = 1
    normal.paragraph_format.space_after = Pt(6)
    for style_name, size, bold in [("Title", 12, True), ("Heading 1", 12, True), ("Heading 2", 12, True)]:
        s = doc.styles[style_name]
        s.font.name = "Times New Roman"
        s.font.size = Pt(size)
        s.font.bold = bold
        s.paragraph_format.line_spacing = 1
        s.paragraph_format.space_before = Pt(8)
        s.paragraph_format.space_after = Pt(6)
        s.paragraph_format.keep_with_next = True

    p = doc.add_paragraph(style="Title")
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.add_run("Termination Project Report")
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.add_run(TITLE).bold = True
    for label, value in [
        ("Student name", "[Enter full name]"),
        ("B-number", "[Enter B-number]"),
        ("Advisor name", "[Enter advisor name]"),
        ("Date of completion", "[Enter actual completion date]"),
    ]:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.add_run(f"{label}: {value}")
    doc.add_paragraph("Project documentation snapshot: December 4, 2026. Repository inspected: December 7, 2026.")
    doc.add_page_break()
    for page in PAGES:
        for kind, content in page:
            if kind == "fig":
                doc.add_picture(str(figures[content]), width=Inches(6.4))
                continue
            style = {"h1": "Heading 1", "h2": "Heading 2"}.get(kind, "Normal")
            p = doc.add_paragraph(clean_text(content), style=style)
            if kind == "caption":
                for run in p.runs:
                    run.italic = True
    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    footer.add_run("F1 InsightX · Termination Project Report")
    doc.save(path)


def make_pdf(path: Path) -> None:
    figures = make_figures()
    styles = {
        "h1": ParagraphStyle("h1", fontName="Times-Bold", fontSize=12, leading=12, spaceAfter=10, keepWithNext=True),
        "h2": ParagraphStyle("h2", fontName="Times-Bold", fontSize=12, leading=12, spaceBefore=8, spaceAfter=5, keepWithNext=True),
        "p": ParagraphStyle("p", fontName="Times-Roman", fontSize=12, leading=12, spaceAfter=4, alignment=TA_LEFT),
        "ref": ParagraphStyle("ref", fontName="Times-Roman", fontSize=12, leading=12, spaceAfter=2),
        "caption": ParagraphStyle("caption", fontName="Times-Italic", fontSize=12, leading=12, spaceAfter=7),
        "cover": ParagraphStyle("cover", fontName="Times-Roman", fontSize=12, leading=14, alignment=TA_CENTER, spaceAfter=12),
        "title": ParagraphStyle("title", fontName="Times-Bold", fontSize=12, leading=12, alignment=TA_CENTER, spaceAfter=16),
    }

    class ReportDoc(BaseDocTemplate):
        def __init__(self, filename):
            super().__init__(filename, pagesize=letter, leftMargin=72, rightMargin=72, topMargin=72, bottomMargin=72)
            frame = Frame(72, 72, letter[0] - 144, letter[1] - 144, leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
            self.addPageTemplates(PageTemplate(id="normal", frames=frame, onPage=self.draw_page))

        def draw_page(self, canvas, doc):
            canvas.setStrokeColor(colors.HexColor("#999999"))
            canvas.line(72, 62, letter[0] - 72, 62)
            canvas.setFont("Times-Roman", 9)
            canvas.drawString(72, 48, "F1 InsightX · Termination Project Report")
            canvas.drawRightString(letter[0] - 72, 48, str(doc.page))

    story = [Spacer(1, 130), Paragraph("Termination Project Report", styles["title"]), Paragraph(TITLE, styles["title"]), Spacer(1, 65)]
    for value in ["Student name: [Enter full name]", "B-number: [Enter B-number]", "Advisor name: [Enter advisor name]", "Date of completion: [Enter actual completion date]"]:
        story.append(Paragraph(value, styles["cover"]))
    story += [Spacer(1, 80), Paragraph("Project documentation snapshot: December 4, 2026. Repository inspected: December 7, 2026.", styles["cover"])]
    story.append(PageBreak())
    for page in PAGES:
        for kind, content in page:
            if kind == "fig":
                img = Image(str(figures[content]))
                scale = min(460 / img.imageWidth, 195 / img.imageHeight)
                img.drawWidth = img.imageWidth * scale
                img.drawHeight = img.imageHeight * scale
                story.append(img)
            else:
                story.append(Paragraph(clean_text(content).replace("&", "&amp;").replace("→", "&#8594;"), styles[kind]))
    ReportDoc(str(path)).build(story)


if __name__ == "__main__":
    make_docx(OUT / "F1InsightX_Termination_Project_Report.docx")
    make_pdf(OUT / "F1InsightX_Termination_Project_Report.pdf")
