import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Calendar, DashFlag, FastArrowRight, Timer } from "iconoir-react/regular";
import { SiteShell } from "@/components/site-shell";
import { homeHonours2026, testing2027 } from "@/data/home-honours-2026";
import { team as teamOf } from "@/data/teams";
import { getRaceReports } from "@/lib/f1.functions";
import { fmtDate } from "@/lib/format";
import { pageSeo, SITE_ORIGIN } from "@/lib/seo";
import "./home.css";

const reportsQuery = queryOptions({
  queryKey: ["race-reports"],
  queryFn: () => getRaceReports(),
  staleTime: 5 * 60_000,
});

export const Route = createFileRoute("/")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(reportsQuery);
  },
  head: () => ({
    ...pageSeo({
      title: "2026 F1 Champions & 2027 Testing Dates | F1 InsightX",
      description: "Celebrate Andrea Kimi Antonelli and Mercedes, explore the final 2026 Formula 1 podiums, and see the 24–27 February 2027 Bahrain pre-season testing dates.",
      path: "/",
    }),
    scripts: [{
      type: "application/ld+json",
      children: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "WebSite",
        name: "F1 InsightX",
        alternateName: "InsightX",
        url: `${SITE_ORIGIN}/`,
      }),
    }],
  }),
  errorComponent: ({ error }) => (
    <SiteShell>
      <p role="alert">Race Control data unavailable: {error instanceof Error ? error.message : String(error)}</p>
    </SiteShell>
  ),
  component: Home,
});

const portrait = (code: string, full = false) =>
  `/assets/drivers/2026/${full ? "full-body/front" : "headshots"}/${code.toLowerCase()}.${full ? "webp" : "png"}`;

function Home() {
  const reports = useSuspenseQuery(reportsQuery).data.reports;
  const latest = reports[0];
  const champion = homeHonours2026.drivers[0];
  const championTeam = teamOf(homeHonours2026.constructors[0].name);

  return (
    <SiteShell fullWidth home>
      <div className="hx-home">
        <section className="hx-champions-hero" aria-labelledby="hx-title">
          <div className="hx-hero-track" aria-hidden="true" />
          <div className="hx-champions-copy">
            <p className="hx-kicker">F1 InsightX <span>/</span> The season in focus</p>
            <h1 id="hx-title"><span>2026</span> Champions<span className="hx-title-stop">.</span></h1>
            <div className="hx-champion-identities">
              <div className="hx-champion-identity">
                <span className="hx-identity-index">01 / Drivers’ title</span>
                <strong>{champion.name}</strong>
                <span>Mercedes · {champion.points} points</span>
              </div>
              <div className="hx-champion-identity hx-constructor-identity">
                {championTeam.logoSvg ? <img src={championTeam.logoSvg} alt="" /> : null}
                <div>
                  <span className="hx-identity-index">01 / Constructors’ title</span>
                  <strong>Mercedes</strong>
                  <span>{homeHonours2026.constructors[0].points} points</span>
                </div>
              </div>
            </div>
            <Link to="/championship" className="hx-hero-link">
              View final standings <FastArrowRight aria-hidden="true" />
            </Link>
          </div>
          <div className="hx-champion-visual">
            <span className="hx-hero-ghost" aria-hidden="true">01</span>
            <img src={portrait(champion.code, true)} alt="Andrea Kimi Antonelli in his 2026 Mercedes race suit" fetchPriority="high" />
            <span className="hx-visual-caption">Andrea Kimi Antonelli <span>/</span> World champion</span>
          </div>
        </section>

        <section className="hx-testing" aria-labelledby="hx-testing-title">
          <div className="hx-testing-intro">
            <span className="hx-kicker">Next up / 2027</span>
            <h2 id="hx-testing-title">Pre-season testing<span>.</span></h2>
            <p>{testing2027.venue} · {testing2027.location}</p>
          </div>
          <div className="hx-testing-date">
            <span>Four days in Bahrain</span>
            <strong>{testing2027.dates}</strong>
            <div className="hx-testing-days" aria-label="Testing days 24, 25, 26, and 27 February">
              {testing2027.days.map((day) => <span key={day}>{day}</span>)}
            </div>
          </div>
          <a className="hx-testing-link" href={testing2027.source} target="_blank" rel="noopener noreferrer">
            Official schedule <FastArrowRight aria-hidden="true" />
          </a>
        </section>

        <section className="hx-podiums hx-section" aria-labelledby="hx-podiums-title">
          <div className="hx-section-head">
            <div>
              <span className="hx-kicker">Final standings / Round {homeHonours2026.finalRound}</span>
              <h2 id="hx-podiums-title">The podiums<span className="hx-title-stop">.</span></h2>
            </div>
            <Link to="/championship" className="hx-section-link">
              Full standings <FastArrowRight aria-hidden="true" />
            </Link>
          </div>
          <div className="hx-podium-grid">
            <div className="hx-podium-group">
              <h3>Drivers’ title <span>2026</span></h3>
              <ol>
                {homeHonours2026.drivers.map((driver) => (
                  <li key={driver.code} className={`hx-medal hx-medal--${driver.position}`}>
                    <span className="hx-medal-rank">{String(driver.position).padStart(2, "0")}</span>
                    <span className="hx-medal-name"><strong>{driver.name}</strong><small>{driver.team}</small></span>
                    <img className="hx-medal-portrait" src={portrait(driver.code)} alt="" loading="lazy" />
                    <span className="hx-medal-points">{driver.points}<small> pts</small></span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="hx-podium-group">
              <h3>Constructors’ title <span>2026</span></h3>
              <ol>
                {homeHonours2026.constructors.map((constructor) => {
                  const identity = teamOf(constructor.name);
                  return (
                    <li key={constructor.name} className={`hx-medal hx-medal--${constructor.position}`}>
                      <span className="hx-medal-rank">{String(constructor.position).padStart(2, "0")}</span>
                      {identity.logoSvg ? <img className="hx-medal-logo" src={identity.logoSvg} alt="" loading="lazy" /> : null}
                      <span className="hx-medal-name"><strong>{constructor.name}</strong><small>Constructor</small></span>
                      <span className="hx-medal-points">{constructor.points}<small> pts</small></span>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        </section>

        <section className="hx-discover hx-section" aria-label="Explore Race Control">
          <Link to="/raceweek" className="hx-discover-link"><Calendar aria-hidden="true" /><span>Race week</span><FastArrowRight aria-hidden="true" /></Link>
          <Link to="/analysis" className="hx-discover-link"><Timer aria-hidden="true" /><span>Analysis</span><FastArrowRight aria-hidden="true" /></Link>
          <Link to="/picks" className="hx-discover-link"><DashFlag aria-hidden="true" /><span>Picks</span><FastArrowRight aria-hidden="true" /></Link>
        </section>

        {latest ? (
          <section className="hx-latest hx-section" aria-labelledby="hx-latest-title">
            <div className="hx-section-head">
              <div><span className="hx-kicker">Latest report / Round {latest.round}</span><h2 id="hx-latest-title">Last time out<span className="hx-title-stop">.</span></h2></div>
              <Link to="/analysis" className="hx-section-link">All analysis <FastArrowRight aria-hidden="true" /></Link>
            </div>
            <Link to="/analysis/$slug" params={{ slug: latest.slug }} className="hx-latest-link">
              <span className="hx-latest-race"><small>{fmtDate(latest.dateISO)}</small><strong>{latest.name}</strong><span>{latest.circuit}</span></span>
              <span className="hx-latest-winner"><small>Winner</small><strong>{latest.winnerName}</strong><span className="hx-latest-team">{teamOf(latest.winnerTeam).logoSvg ? <img src={teamOf(latest.winnerTeam).logoSvg} alt="" /> : null}{teamOf(latest.winnerTeam).name}</span></span>
              <FastArrowRight aria-hidden="true" />
            </Link>
          </section>
        ) : null}
      </div>
    </SiteShell>
  );
}
