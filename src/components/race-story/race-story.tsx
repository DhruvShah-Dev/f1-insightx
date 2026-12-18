import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { CornerMap } from "@/components/corner-profile";
import { DecisiveLapStory } from "@/components/decisive-lap-story";
import { RaceRecord, type Weekend } from "@/components/race-record";
import { team } from "@/data/teams";
import { getDecisiveLapEvidence } from "@/lib/f1.functions";
import { fmtDate } from "@/lib/format";
import type { RaceStoryData, StoryChapter, StoryDriver } from "@/lib/race-story";
import { LeadRibbon } from "./lead-ribbon";
import { RaceChart } from "./race-chart";
import { compoundOf } from "./compounds";
import { StrategyChart } from "./strategy-chart";
import "./race-story.css";

const headshot = (code: string) =>
  `/assets/drivers/2026/headshots/${{ MAX: "ver", LIN: "arv" }[code] ?? code.toLowerCase()}.png`;

const scrollToId = (id: string) => {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document
    .getElementById(id)
    ?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
};

/** The chapter crossing the reading line, so the chart can follow the text. */
function useActiveChapter(ids: string[]) {
  const [active, setActive] = useState(ids[0]!);
  const key = ids.join("|");
  useEffect(() => {
    const onScroll = () => {
      const line = window.innerHeight * (window.innerWidth < 900 ? 0.75 : 0.5);
      let current = key.split("|")[0]!;
      for (const id of key.split("|")) {
        const node = document.getElementById(`chapter-${id}`);
        if (node && node.getBoundingClientRect().top <= line) current = id;
      }
      setActive(current);
    };
    onScroll();
    // Capture phase: the page may scroll inside a container rather than the window.
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", onScroll);
    };
  }, [key]);
  return active;
}

/** What the followed driver did during one chapter. */
function followLine(story: RaceStoryData, driver: StoryDriver, chapter: StoryChapter) {
  if (chapter.to === 0) {
    const qualified = driver.quali ? `qualified P${driver.quali}` : "set no qualifying position";
    return `${driver.name} ${qualified} and started ${driver.grid ? `P${driver.grid}` : "from the pit lane"}.`;
  }
  if (chapter.showMovement) {
    const result =
      driver.status === "Retired"
        ? `retired after ${driver.laps} laps`
        : `finished P${driver.finish}`;
    return `${driver.name} started ${driver.grid ? `P${driver.grid}` : "from the pit lane"} and ${result}.`;
  }
  if (story.order === "missing") {
    const tyres = (story.stints ?? [])
      .filter((s) => s.code === driver.code && s.to >= chapter.from && s.from <= chapter.to)
      .map((s) => compoundOf(s.compound).name);
    const pits = story.stops.filter(
      (s) => !s.redFlag && s.code === driver.code && s.lap >= chapter.from && s.lap <= chapter.to,
    );
    const stopped = pits.length ? ` Pit stop on lap ${pits.map((s) => s.lap).join(" and ")}.` : "";
    if (!tyres.length) return `${driver.name} has no recorded tyre stint in these laps.`;
    return `${driver.name} ran ${[...new Set(tyres)].join(" then ")} in these laps.${stopped}`;
  }
  const window = (story.positions[driver.code] ?? []).slice(chapter.from - 1, chapter.to);
  const recorded = window.filter((value): value is number => value != null);
  if (!recorded.length) return `${driver.name} has no recorded running position in these laps.`;
  const stops = story.stops.filter(
    (s) => !s.redFlag && s.code === driver.code && s.lap >= chapter.from && s.lap <= chapter.to,
  );
  const stopped = stops.length ? ` Pit stop on lap ${stops.map((s) => s.lap).join(" and ")}.` : "";
  return `${driver.name} ran P${recorded[0]} to P${recorded[recorded.length - 1]} across these laps.${stopped}`;
}

function Movement({ story, followed }: { story: RaceStoryData; followed?: string | undefined }) {
  return (
    <table className="story-movement">
      <thead>
        <tr>
          <th>Driver</th>
          <th>Grid</th>
          <th>Finish</th>
          <th>Places</th>
        </tr>
      </thead>
      <tbody>
        {story.drivers.map((driver) => {
          const retired = driver.status === "Retired";
          const change = !retired && driver.grid ? driver.grid - driver.finish : null;
          return (
            <tr key={driver.code} className={driver.code === followed ? "is-followed" : ""}>
              <td>
                <i style={{ background: team(driver.team).color }} />
                {driver.name}
              </td>
              <td>{driver.grid || "Pit lane"}</td>
              <td>{retired ? "Retired" : driver.finish}</td>
              <td
                className={change == null ? "" : change > 0 ? "is-up" : change < 0 ? "is-down" : ""}
              >
                {change == null
                  ? "—"
                  : change > 0
                    ? `▲ ${change}`
                    : change < 0
                      ? `▼ ${-change}`
                      : "0"}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function FeaturedLap({
  slug,
  lap,
  codes,
  drivers,
}: {
  slug: string;
  lap: number;
  codes: string[];
  drivers: StoryDriver[];
}) {
  const evidence = useQuery({
    queryKey: ["decisive-lap-evidence", slug, lap, codes[0], codes[1]],
    queryFn: () => getDecisiveLapEvidence({ data: { slug, lap, drivers: codes } }),
    staleTime: 5 * 60_000,
  });
  return (
    <DecisiveLapStory
      evidence={evidence.data ?? { featuredLaps: [], selectedLap: null, traces: [], sectors: [] }}
      drivers={drivers}
      selectedCode={codes[0] ?? null}
      compareCode={codes[1] ?? null}
      loading={evidence.isPending}
      embedded
    />
  );
}

export function RaceStory({ w, story }: { w: Weekend; story: RaceStoryData }) {
  const search = useSearch({ from: "/analysis/$slug" });
  const navigate = useNavigate({ from: "/analysis/$slug" });
  const active = useActiveChapter(story.chapters.map((chapter) => chapter.id));
  const chapter = story.chapters.find((item) => item.id === active) ?? story.chapters[0]!;

  const followed = story.drivers.find((driver) => driver.code === search.driver?.toUpperCase());
  const highlight = followed ? [...new Set([...chapter.focus, followed.code])] : chapter.focus;
  const podium = story.drivers.slice(0, 3);
  const winner = podium[0]!.code;
  const runnerUp = podium[1]!.code;
  const lead = followed?.code ?? winner;
  const requested = search.compare?.toUpperCase();
  const rival =
    requested && requested !== lead && story.drivers.some((d) => d.code === requested)
      ? requested
      : lead === runnerUp
        ? winner
        : runnerUp;

  const update = (patch: { driver?: string | undefined; keylap?: number | undefined }) =>
    navigate({
      search: (previous) => ({ ...previous, ...patch }),
      replace: true,
      resetScroll: false,
    });
  const goToLap = (lap: number) => {
    const target = story.chapters.find(
      (item) => lap >= item.from && lap <= item.to && !item.showMovement,
    );
    if (target) scrollToId(`chapter-${target.id}`);
  };

  return (
    <>
      <header className="story-cover">
        <div className="story-cover-text">
          <p className="story-kicker">
            {w.name} · Round {w.round} · {w.scheduledAt ? fmtDate(w.scheduledAt) : "Date TBC"}
          </p>
          <h1>{story.headline}</h1>
          <p className="story-dek">{story.dek}</p>
        </div>
        <div className="story-circuit">
          <CornerMap path={w.trackPath} className="story-circuit-map" highlightCorner={null} />
          <span>{w.circuit}</span>
        </div>
        <ol className="story-podium">
          {podium.map((driver) => (
            <li key={driver.code} style={{ borderColor: team(driver.team).color }}>
              <span>P{driver.finish}</span>
              <img
                src={headshot(driver.code)}
                alt=""
                onError={(event) => {
                  event.currentTarget.style.display = "none";
                }}
              />
              <div>
                <strong>{driver.name}</strong>
                <small>
                  {team(driver.team).name} · from P{driver.grid}
                </small>
              </div>
            </li>
          ))}
        </ol>
        {story.spells.length ? <LeadRibbon story={story} onSelect={goToLap} /> : null}
      </header>

      <div className="story-bar">
        <nav aria-label="Chapters">
          {story.chapters.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={item.id === chapter.id ? "step" : undefined}
              onClick={() => scrollToId(`chapter-${item.id}`)}
            >
              {item.kicker}
            </button>
          ))}
          <button type="button" onClick={() => scrollToId("race-record")}>
            Full record
          </button>
        </nav>
        <label>
          <span>Follow a driver</span>
          <select
            value={followed?.code ?? ""}
            onChange={(event) => update({ driver: event.target.value.toLowerCase() || undefined })}
          >
            <option value="">Just the story</option>
            {story.drivers.map((driver) => (
              <option key={driver.code} value={driver.code}>
                {driver.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="story-body">
        <div className="story-chapters">
          {story.chapters.map((item, index) => {
            const open = item.featuredLap != null && search.keylap === item.featuredLap;
            return (
              <section
                key={item.id}
                id={`chapter-${item.id}`}
                className={`story-chapter ${item.id === chapter.id ? "is-active" : ""}`}
                aria-labelledby={`title-${item.id}`}
              >
                <p className="story-kicker">
                  {String(index + 1).padStart(2, "0")} · {item.kicker}
                </p>
                <h2 id={`title-${item.id}`}>{item.title}</h2>
                <p className="story-text">{item.body}</p>
                <dl className="story-stats">
                  {item.stats.map((stat) => (
                    <div key={stat.label}>
                      <dt>{stat.label}</dt>
                      <dd>{stat.value}</dd>
                    </div>
                  ))}
                </dl>
                {item.notes.length ? (
                  <ul className="story-notes">
                    {item.notes.map((note) => (
                      <li key={`${note.lap}-${note.text}`}>
                        <span>Lap {note.lap}</span>
                        {note.text}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {item.showMovement ? <Movement story={story} followed={followed?.code} /> : null}
                {followed ? (
                  <p className="story-follow" style={{ borderColor: team(followed.team).color }}>
                    {followLine(story, followed, item)}
                  </p>
                ) : null}
                {item.featuredLap != null ? (
                  <button
                    type="button"
                    className="story-lap-button"
                    aria-expanded={open}
                    onClick={() => update({ keylap: open ? undefined : item.featuredLap })}
                  >
                    {open ? "Close" : "Look inside"} lap {item.featuredLap}: {lead} against {rival}
                  </button>
                ) : null}
                <details className="story-how">
                  <summary>How we know</summary>
                  <p>{item.how}</p>
                </details>
              </section>
            );
          })}
        </div>
        <div className="story-stage">
          {story.order === "missing" ? (
            <>
              <StrategyChart
                story={story}
                from={chapter.from}
                to={chapter.to}
                highlight={highlight}
              />
              <p className="story-caption">
                Tyre stints in finishing order. Shaded: the laps you are reading about. No lap-by-lap
                running order is recorded for this race.
              </p>
            </>
          ) : (
            <>
              <RaceChart
                story={story}
                from={chapter.from}
                to={chapter.to}
                highlight={highlight}
                pinnedLap={search.lap}
              />
              <p className="story-caption">
                Running order at the end of each lap. Shaded: the laps you are reading about. Blue
                marks under the axis: rain readings.
              </p>
            </>
          )}
        </div>
      </div>

      {story.chapters.map((item) =>
        item.featuredLap != null && search.keylap === item.featuredLap ? (
          <FeaturedLap
            key={item.id}
            slug={story.slug}
            lap={item.featuredLap}
            codes={[lead, rival]}
            drivers={story.drivers}
          />
        ) : null,
      )}

      <section id="race-record" className="story-record" aria-labelledby="record-title">
        <p className="story-kicker">Full race record</p>
        <h2 id="record-title">Every result, lap and stint</h2>
        <RaceRecord w={w} storyMode redFlagStops={story.stops.filter((stop) => stop.redFlag)} />
      </section>
    </>
  );
}
