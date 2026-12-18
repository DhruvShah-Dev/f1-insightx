import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { team } from "@/data/teams";
import { compoundOf } from "./compounds";
import type { RaceStoryData, StoryStint } from "@/lib/race-story";

const BAND_LABEL = { red: "RED FLAG", sc: "SC", vsc: "VSC" } as const;

/**
 * Tyre stints for the whole field, in finishing order, for races that have no
 * lap-by-lap running order. The chapter's drivers and the followed driver stay at
 * full strength inside the lap window; everyone else is dimmed.
 */
export function StrategyChart({
  story,
  from,
  to,
  highlight,
}: {
  story: RaceStoryData;
  from: number;
  to: number;
  highlight: string[];
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(760);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(280, Math.round(entry!.contentRect.width))),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const stints = story.stints ?? [];
  const compact = width < 520;
  const rows = story.drivers.length;
  const top = 26;
  const bottom = 26;
  const height = compact ? 280 : 540;
  const left = compact ? 28 : 38;
  const right = 12;
  const rowHeight = (height - top - bottom) / rows;
  const barHeight = Math.max(5, rowHeight * 0.64);
  const span = width - left - right;
  const x = (lap: number) => left + (lap / story.totalLaps) * span;
  const y = (index: number) => top + index * rowHeight;

  const byDriver = new Map<string, StoryStint[]>();
  for (const stint of stints) byDriver.set(stint.code, [...(byDriver.get(stint.code) ?? []), stint]);

  const windowStart = from <= 0 ? left : x(Math.max(0, from - 1));
  const windowEnd = to <= 0 ? left : x(to);

  const activeLap = hover;
  const readout =
    activeLap == null || activeLap <= 0
      ? []
      : story.drivers
          .filter((driver) => highlight.includes(driver.code))
          .map((driver) => {
            const stint = byDriver
              .get(driver.code)
              ?.find((item) => activeLap >= item.from && activeLap <= item.to);
            return { driver, stint };
          });

  const lapFromPointer = (event: PointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - bounds.left) / bounds.width) * width;
    return Math.min(story.totalLaps, Math.max(1, Math.ceil(((px - left) / span) * story.totalLaps)));
  };
  const onKey = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === "Escape") return setHover(null);
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const delta = event.key === "ArrowLeft" ? -1 : 1;
    setHover(Math.min(story.totalLaps, Math.max(1, (activeLap ?? Math.max(1, to)) + delta)));
  };

  const ticks = [1, 10, 20, 30, 40, 50, 60, 70, story.totalLaps].filter(
    (lap, i, all) =>
      lap <= story.totalLaps &&
      all.indexOf(lap) === i &&
      (!compact || lap % 20 === 0 || lap === 1 || lap === story.totalLaps) &&
      (lap === story.totalLaps || story.totalLaps - lap > 4),
  );
  const used = [...new Set(stints.map((stint) => stint.compound.toUpperCase()))];

  return (
    <div className="story-chart" ref={box}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Tyre stints for every driver in finishing order. ${to <= 0 ? "Starting grid" : `Laps ${Math.max(1, from)} to ${to}`} highlighted. Use the left and right arrow keys to read a lap.`}
        tabIndex={0}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
        onPointerMove={(event) => setHover(lapFromPointer(event))}
        onPointerDown={(event) => setHover(lapFromPointer(event))}
        onPointerLeave={() => setHover(null)}
      >
        {to > 0 ? (
          <rect
            className="story-window"
            x={windowStart}
            y={top - 8}
            width={Math.max(0, windowEnd - windowStart)}
            height={height - top - bottom + 14}
          />
        ) : null}
        {story.bands.map((band) => (
          <g key={`${band.kind}-${band.from}`} className={`story-band is-${band.kind}`}>
            <rect
              x={x(band.from - 1)}
              y={top - 8}
              width={Math.max(3, x(band.to) - x(band.from - 1))}
              height={height - top - bottom + 14}
            />
            <text x={x(band.from - 1)} y={top - 13}>
              {BAND_LABEL[band.kind]}
            </text>
          </g>
        ))}
        {story.drivers.map((driver, index) => {
          const on = highlight.includes(driver.code);
          const mine = byDriver.get(driver.code) ?? [];
          return (
            <g key={driver.code} className={`story-stint-row ${on ? "is-on" : ""}`}>
              {!compact || on ? (
                <text className="story-stint-code" x={left - 6} y={y(index) + rowHeight / 2 + 3.5} textAnchor="end">
                  {driver.code}
                </text>
              ) : null}
              {mine.map((stint) => {
                const spec = compoundOf(stint.compound);
                const w = x(stint.to) - x(stint.from - 1);
                return (
                  <g key={`${stint.from}-${stint.compound}`}>
                    <rect
                      x={x(stint.from - 1) + 0.5}
                      y={y(index) + (rowHeight - barHeight) / 2}
                      width={Math.max(1, w - 1)}
                      height={barHeight}
                      rx={2}
                      fill={spec.color}
                    />
                    {w > 16 && barHeight > 9 ? (
                      <text
                        className="story-stint-letter"
                        x={x(stint.from - 1) + w / 2}
                        y={y(index) + rowHeight / 2 + 3.5}
                        textAnchor="middle"
                        fill={spec.ink}
                      >
                        {spec.letter}
                      </text>
                    ) : null}
                  </g>
                );
              })}
              {driver.status === "Retired" && driver.laps > 0 ? (
                <text
                  className="story-stint-out"
                  x={x(driver.laps) + 4}
                  y={y(index) + rowHeight / 2 + 3.5}
                  fill={team(driver.team).color}
                >
                  ✕
                </text>
              ) : null}
            </g>
          );
        })}
        {activeLap != null ? (
          <line
            className="story-cursor"
            x1={x(activeLap - 0.5)}
            x2={x(activeLap - 0.5)}
            y1={top - 8}
            y2={height - bottom + 6}
          />
        ) : null}
        {ticks.map((lap) => (
          <text key={lap} className="story-tick" x={x(lap - 0.5)} y={height - 8} textAnchor="middle">
            {lap}
          </text>
        ))}
      </svg>
      {activeLap != null ? (
        <div
          className={`story-readout ${x(activeLap) > width / 2 ? "is-left" : ""}`}
          aria-live="polite"
        >
          <strong>Lap {activeLap}</strong>
          {readout.map(({ driver, stint }) => (
            <span key={driver.code}>
              <i style={{ background: team(driver.team).color }} />
              {driver.code}
              <b>{stint ? compoundOf(stint.compound).name : "Out"}</b>
            </span>
          ))}
        </div>
      ) : null}
      <ul className="story-legend" aria-label="Tyre compounds">
        {used.map((name) => (
          <li key={name}>
            <i style={{ background: compoundOf(name).color }} />
            {compoundOf(name).letter} · {compoundOf(name).name}
          </li>
        ))}
        <li>✕ · Retired</li>
      </ul>
    </div>
  );
}
