import { team } from "@/data/teams";
import type { RaceStoryData } from "@/lib/race-story";
import "./lead-ribbon.css";

/** Who led each lap, drawn to scale. Clickable when `onSelect` is given. */
export function LeadRibbon({
  story,
  onSelect,
}: {
  story: RaceStoryData;
  onSelect?: (lap: number) => void;
}) {
  const teamOf = new Map(story.drivers.map((driver) => [driver.code, driver.team]));
  return (
    <div className="lead-ribbon">
      <div className="lead-ribbon-head">
        <span>Who led</span>
        <span>{story.totalLaps} laps</span>
      </div>
      <ol>
        {story.spells.map((spell) => {
          const laps = spell.to - spell.from + 1;
          const label = `${spell.code} led laps ${spell.from} to ${spell.to}`;
          const content = (
            <>
              <i style={{ background: team(teamOf.get(spell.code)).color }} />
              <strong>{spell.code}</strong>
              <small>
                {spell.from}–{spell.to}
              </small>
            </>
          );
          return (
            <li key={spell.from} style={{ flexGrow: laps }} title={label}>
              {onSelect ? (
                <button
                  type="button"
                  onClick={() => onSelect(spell.from)}
                  aria-label={`${label}. Go to that part of the story.`}
                >
                  {content}
                </button>
              ) : (
                <span aria-label={label}>{content}</span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
