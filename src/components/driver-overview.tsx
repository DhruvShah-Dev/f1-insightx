import { buildDominance } from "@/components/dominance";
import { PositionBattleChart } from "@/components/duel-charts";
import type { getHeadToHead } from "@/lib/f1.functions";
import { fmtLapS, fmtNum } from "@/lib/format";

type H2H = NonNullable<Awaited<ReturnType<typeof getHeadToHead>>>;

type Props = { h2h: H2H; codeA: string; codeB: string; colorA: string; colorB: string };

type Verdict = {
  label: string;
  /** "a" or "b" for the driver ahead, null when level or unknown. */
  leader: "a" | "b" | null;
  margin: string;
  valueA: string;
  valueB: string;
  detail: string;
};

const MIN_PACE_LAPS = 5;
const SECTOR_SESSIONS = [
  ["Q", "Qualifying"],
  ["SQ", "Sprint qualifying"],
  ["S", "Sprint"],
  ["R", "Race"],
] as const;

/** Lower wins: a lap time, a gap or a finishing position. */
const leaderOf = (a: number | null | undefined, b: number | null | undefined) =>
  a == null || b == null || a === b ? null : a < b ? "a" : "b";

const position = (value: number | null | undefined) => (value ? `P${value}` : "—");

function qualifyingVerdict({ quali }: H2H): Verdict {
  const [a, b] = quali;
  // Compare times from the latest segment both drivers reached.
  const segment = (["q3Ms", "q2Ms", "q1Ms"] as const).find(
    (key) => a?.[key] != null && b?.[key] != null,
  );
  const timeA = segment ? a![segment]! : null;
  const timeB = segment ? b![segment]! : null;
  const gap = timeA != null && timeB != null ? Math.abs(timeA - timeB) / 1000 : null;
  return {
    label: "Qualifying",
    leader: segment ? leaderOf(timeA, timeB) : leaderOf(a?.position, b?.position),
    margin: gap == null ? "No shared time" : `${fmtNum(gap, 3)} s`,
    valueA: position(a?.position),
    valueB: position(b?.position),
    detail: segment
      ? `${segment.slice(0, 2).toUpperCase()} · ${fmtLapS(timeA! / 1000)} v ${fmtLapS(timeB! / 1000)}`
      : "Classified positions",
  };
}

function resultVerdict(label: string, rows: H2H["race"] | H2H["sprint"]): Verdict {
  // Offline fallback rows carry placeholder positions, so they are not results.
  const [a, b] = rows.map((row) => (row?.status === "fallback" ? null : row));
  const describe = (row: typeof a) =>
    row
      ? [
          row.grid ? `grid P${row.grid}` : "pit lane or no grid slot",
          `${row.points ?? 0} pts`,
          row.status === "Finished" ? null : row.status,
        ]
          .filter(Boolean)
          .join(", ")
      : "no result";
  const places = a?.finish && b?.finish ? Math.abs(a.finish - b.finish) : null;
  return {
    label,
    leader: leaderOf(a?.finish, b?.finish),
    margin: places == null ? "No result" : `${places} place${places === 1 ? "" : "s"}`,
    valueA: position(a?.finish),
    valueB: position(b?.finish),
    detail: `${describe(a)} · ${describe(b)}`,
  };
}

function paceVerdicts(h2h: H2H): Verdict[] {
  const laps = buildDominance({
    lapsA: h2h.laps[0] ?? [],
    lapsB: h2h.laps[1] ?? [],
    pitsA: h2h.pits[0] ?? [],
    pitsB: h2h.pits[1] ?? [],
    trafficA: [],
    trafficB: [],
    statusPhases: h2h.statusPhases ?? [],
  });
  // Like for like: both drivers on the same lap, with no start, stop or neutralisation.
  const deltas = laps
    .filter(
      (row) =>
        row.lap > 1 && !row.neutral && !row.a.pit && !row.b.pit && !row.a.outLap && !row.b.outLap,
    )
    .flatMap((row) => (row.deltaS == null ? [] : [row.deltaS]))
    .sort((x, y) => x - y);
  const middle = Math.floor(deltas.length / 2);
  const median =
    deltas.length < MIN_PACE_LAPS
      ? null
      : deltas.length % 2
        ? deltas[middle]!
        : (deltas[middle - 1]! + deltas[middle]!) / 2;

  const best = (side: number) => {
    const times = (h2h.laps[side] ?? []).flatMap((lap) =>
      lap.lapTimeS == null ? [] : [lap.lapTimeS],
    );
    return times.length ? Math.min(...times) : null;
  };
  const bestA = best(0);
  const bestB = best(1);
  const quicker = (side: "a" | "b") =>
    `${deltas.filter((delta) => (side === "a" ? delta < 0 : delta > 0)).length} laps`;

  return [
    {
      label: "Race pace",
      leader: median == null || median === 0 ? null : median < 0 ? "a" : "b",
      margin: median == null ? "Too few laps" : `${fmtNum(Math.abs(median), 3)} s a lap`,
      valueA: median == null ? "—" : quicker("a"),
      valueB: median == null ? "—" : quicker("b"),
      detail: `Median gap over ${deltas.length} shared laps without start, stops or safety car`,
    },
    {
      label: "Fastest race lap",
      leader: leaderOf(bestA, bestB),
      margin:
        bestA == null || bestB == null ? "No lap times" : `${fmtNum(Math.abs(bestA - bestB), 3)} s`,
      valueA: fmtLapS(bestA),
      valueB: fmtLapS(bestB),
      detail: "Each driver's quickest recorded lap",
    },
  ];
}

export function DriverOverview({ h2h, codeA, codeB, colorA, colorB }: Props) {
  const code = (leader: "a" | "b") => (leader === "a" ? codeA : codeB);
  const color = (leader: "a" | "b") => (leader === "a" ? colorA : colorB);
  const verdicts = [
    qualifyingVerdict(h2h),
    ...(h2h.sprint.some(Boolean) ? [resultVerdict("Sprint", h2h.sprint)] : []),
    resultVerdict("Race result", h2h.race),
    ...paceVerdicts(h2h),
  ];
  const sectorRows = SECTOR_SESSIONS.flatMap(([session, label]) => {
    const sectors = h2h.sectorBests[session];
    return sectors ? [{ session, label, sectors }] : [];
  });

  return (
    <section className="bc-view bc-enter">
      <header className="bc-view-heading">
        <div>
          <p>Weekend · head to head</p>
          <h2>Overview</h2>
        </div>
        <span>
          Who was ahead, and by how much · {codeA} v {codeB}
        </span>
      </header>

      <div className="bc-verdicts">
        {verdicts.map((verdict) => (
          <article key={verdict.label}>
            <h3>{verdict.label}</h3>
            <strong style={verdict.leader ? { color: color(verdict.leader) } : undefined}>
              {verdict.leader ? code(verdict.leader) : "—"}
              <em>{verdict.margin}</em>
            </strong>
            <p>
              <span style={{ color: colorA }}>
                {codeA} {verdict.valueA}
              </span>
              <span style={{ color: colorB }}>
                {codeB} {verdict.valueB}
              </span>
            </p>
            <small>{verdict.detail}</small>
          </article>
        ))}
      </div>

      {sectorRows.length ? (
        <div className="bc-sectors">
          <div className="bc-section-label">
            <span>Best sectors</span>
            <small>Each driver's quickest, from any lap in the session</small>
          </div>
          <table>
            <thead>
              <tr>
                <th scope="col">Session</th>
                <th scope="col">Sector 1</th>
                <th scope="col">Sector 2</th>
                <th scope="col">Sector 3</th>
              </tr>
            </thead>
            <tbody>
              {sectorRows.map((row) => (
                <tr key={row.session}>
                  <th scope="row">{row.label}</th>
                  {row.sectors.map(([a, b], index) => {
                    const leader = leaderOf(a, b);
                    return (
                      <td key={index}>
                        <strong style={leader ? { color: color(leader) } : undefined}>
                          {leader ? code(leader) : a != null && b != null ? "Level" : "—"}
                        </strong>
                        <small>
                          {leader && a != null && b != null
                            ? `by ${fmtNum(Math.abs(a - b), 3)} s`
                            : ""}
                        </small>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <div className="bc-running-order">
        <div className="bc-section-label">
          <span>Race running order</span>
          <small>Order on the road by lap · can differ from the classified result</small>
        </div>
        <PositionBattleChart
          a={{ code: codeA, color: colorA }}
          b={{ code: codeB, color: colorB }}
          lapsA={h2h.positionLaps[0]}
          lapsB={h2h.positionLaps[1]}
          statusPhases={h2h.statusPhases}
        />
      </div>
    </section>
  );
}
