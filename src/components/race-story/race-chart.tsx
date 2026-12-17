import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { team } from "@/data/teams";
import type { RaceStoryData, StoryDriver } from "@/lib/race-story";

const BAND_LABEL = { red: "RED FLAG", sc: "SC", vsc: "VSC" } as const;

/**
 * Running order for the whole field. Every driver is drawn in grey; the chapter's
 * drivers and the followed driver take their team colour inside the lap window.
 * Column 0 is the starting grid.
 */
export function RaceChart({
  story,
  from,
  to,
  highlight,
  pinnedLap,
}: {
  story: RaceStoryData;
  from: number;
  to: number;
  highlight: string[];
  pinnedLap?: number | undefined;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(760);
  const [hover, setHover] = useState<number | null>(null);
  const clipId = `story-window-${useId().replace(/:/g, "")}`;

  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(280, Math.round(entry!.contentRect.width))),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const compact = width < 520;
  const rows = story.drivers.length;
  const height = compact ? 236 : 540;
  const left = compact ? 24 : 34;
  const right = compact ? 32 : 40;
  const top = 26;
  const bottom = 30;
  const gridGap = compact ? 16 : 30;
  const lapStart = left + gridGap;
  const step = (width - lapStart - right) / Math.max(1, story.totalLaps - 1);
  const x = (lap: number) => (lap <= 0 ? left : lapStart + (lap - 1) * step);
  const rowHeight = (height - top - bottom) / Math.max(1, rows - 1);
  const y = (position: number) => top + (position - 1) * rowHeight;

  const positionAt = (driver: StoryDriver, lap: number) =>
    lap <= 0 ? driver.grid || null : (story.positions[driver.code]?.[lap - 1] ?? null);

  const path = (driver: StoryDriver) => {
    let started = false;
    let d = "";
    for (let lap = 0; lap <= story.totalLaps; lap++) {
      const position = positionAt(driver, lap);
      if (position == null) {
        started = false;
        continue;
      }
      d += `${started ? "L" : "M"}${x(lap).toFixed(1)},${y(position).toFixed(1)}`;
      started = true;
    }
    return d;
  };

  const highlighted = story.drivers.filter((driver) => highlight.includes(driver.code));
  // Team-mates share a colour, so the second one is dashed.
  const dashed = new Set(
    highlighted
      .filter((driver, i) => highlighted.slice(0, i).some((other) => other.team === driver.team))
      .map((d) => d.code),
  );

  const windowStart = from <= 0 ? left - 8 : x(from) - step / 2;
  const windowEnd = to <= 0 ? left + 8 : x(to) + step / 2;

  const labels = highlighted.flatMap((driver) => {
    for (let lap = to; lap >= 0; lap--) {
      const position = positionAt(driver, lap);
      if (position != null) return [{ driver, lap, position }];
    }
    return [];
  });

  const activeLap = hover ?? pinnedLap ?? null;
  const readout =
    activeLap == null
      ? []
      : story.drivers
          .filter(
            (driver) => highlight.includes(driver.code) || positionAt(driver, activeLap) === 1,
          )
          .map((driver) => ({ driver, position: positionAt(driver, activeLap) }))
          .sort((a, b) => (a.position ?? 99) - (b.position ?? 99));

  const lapFromPointer = (event: PointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - bounds.left) / bounds.width) * width;
    if (px < lapStart - gridGap / 2) return 0;
    return Math.min(story.totalLaps, Math.max(1, Math.round((px - lapStart) / step) + 1));
  };
  const onKey = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === "Escape") return setHover(null);
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const delta = event.key === "ArrowLeft" ? -1 : 1;
    setHover(Math.min(story.totalLaps, Math.max(0, (activeLap ?? to) + delta)));
  };

  const ticks = [1, 10, 20, 30, 40, 50, 60, story.totalLaps].filter(
    (lap, i, all) => !compact || i % 2 === 0 || i === all.length - 1,
  );

  return (
    <div className="story-chart" ref={box}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Running order by lap for all drivers. ${from === to && to === 0 ? "Starting grid" : `Laps ${Math.max(1, from)} to ${to}`} highlighted. Use the left and right arrow keys to read a lap.`}
        tabIndex={0}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
        onPointerMove={(event) => setHover(lapFromPointer(event))}
        onPointerDown={(event) => setHover(lapFromPointer(event))}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <clipPath id={clipId}>
            <rect
              className="story-window-clip"
              x={windowStart}
              y={0}
              width={Math.max(0, windowEnd - windowStart)}
              height={height}
            />
          </clipPath>
        </defs>
        <rect
          className="story-window"
          x={windowStart}
          y={top - 10}
          width={Math.max(0, windowEnd - windowStart)}
          height={height - top - bottom + 20}
        />
        {story.bands.map((band) => (
          <g key={`${band.kind}-${band.from}`} className={`story-band is-${band.kind}`}>
            <rect
              x={x(band.from) - step / 2}
              y={top - 10}
              width={Math.max(3, (band.to - band.from + 1) * step)}
              height={height - top - bottom + 20}
            />
            <text x={x(band.from) - step / 2} y={top - 15}>
              {BAND_LABEL[band.kind]}
            </text>
          </g>
        ))}
        {[1, 5, 10, 15, 20].map((position) => (
          <g key={position} className="story-grid">
            <line x1={left} x2={width - right} y1={y(position)} y2={y(position)} />
            <text x={left - 9} y={y(position) + 4} textAnchor="end">
              {position}
            </text>
          </g>
        ))}
        {story.rainLaps.map((lap) => (
          <rect
            key={lap}
            className="story-rain"
            x={x(lap) - step / 2}
            y={height - bottom + 9}
            width={Math.max(1, step - 1)}
            height={3}
          />
        ))}
        {story.drivers.map((driver) => (
          <path key={driver.code} className="story-line is-context" d={path(driver)} />
        ))}
        {highlighted.map((driver) => (
          <g
            key={driver.code}
            stroke={team(driver.team).color}
            strokeDasharray={dashed.has(driver.code) ? "6 3" : undefined}
          >
            <path className="story-line is-faded" d={path(driver)} />
            <path className="story-line is-on" d={path(driver)} clipPath={`url(#${clipId})`} />
            {driver.grid > 0 ? (
              <circle
                className="story-grid-dot"
                cx={x(0)}
                cy={y(driver.grid)}
                r={3}
                fill={team(driver.team).color}
              />
            ) : null}
          </g>
        ))}
        {labels.map(({ driver, lap, position }) => (
          <g key={driver.code} className="story-label">
            <circle cx={x(lap)} cy={y(position)} r={4} fill={team(driver.team).color} />
            <text x={x(lap) + 7} y={y(position) + 4}>
              {driver.code}
            </text>
          </g>
        ))}
        {activeLap != null ? (
          <line
            className="story-cursor"
            x1={x(activeLap)}
            x2={x(activeLap)}
            y1={top - 10}
            y2={height - bottom + 6}
          />
        ) : null}
        <text className="story-tick" x={x(0)} y={height - 4} textAnchor="middle">
          Grid
        </text>
        {ticks.map((lap) => (
          <text key={lap} className="story-tick" x={x(lap)} y={height - 4} textAnchor="middle">
            {lap}
          </text>
        ))}
      </svg>
      {activeLap != null ? (
        <div
          className={`story-readout ${x(activeLap) > width / 2 ? "is-left" : ""}`}
          aria-live="polite"
        >
          <strong>{activeLap === 0 ? "Starting grid" : `Lap ${activeLap}`}</strong>
          {readout.map(({ driver, position }) => (
            <span key={driver.code}>
              <i style={{ background: team(driver.team).color }} />
              {driver.code}
              <b>{position == null ? "—" : `P${position}`}</b>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
