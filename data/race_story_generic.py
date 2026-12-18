"""Race stories written from the race data alone.

Hand-written stories (Zandvoort, Silverstone) live in build_race_story.py. Every
other race gets a story from this module. Chapters are cut chronologically from
the race's own pit-stop waves and neutralisations, and every sentence is
assembled from values computed in build_base, so no sentence can describe a race
the data does not show. `check_generic` then asserts the structure.
"""

from __future__ import annotations

import re

NEUTRAL_NAMES = {"sc": "safety car", "vsc": "virtual safety car", "red": "red flag"}
PENALTY = re.compile(
    r"FIA STEWARDS: (?:(\d+) SECOND TIME PENALTY|(DRIVE THROUGH) PENALTY|(STOP-AND-GO) PENALTY)"
    r" FOR CAR \d+ \((\w{3})\)(?: - (.*))?$"
)
CAUSE = re.compile(r"MARSHALS ON TRACK AT TURN \d+|RECOVERY VEHICLE ON TRACK AT TURN \d+|MEDICAL CAR DEPLOYED")
INCIDENT = re.compile(r"(?:TURN (\d+) )?INCIDENT INVOLVING CARS \d+ \((\w{3})\) AND \d+ \((\w{3})\) NOTED")


def ordinal(n: int) -> str:
    if 10 <= n % 100 <= 20:
        return f"{n}th"
    return f"{n}{ {1: 'st', 2: 'nd', 3: 'rd'}.get(n % 10, 'th') }"


def plural(n: int, word: str, many: str | None = None) -> str:
    return f"{n} {word if n == 1 else (many or word + 's')}"


def lap_phrase(a: int, b: int) -> str:
    return f"lap {a}" if a == b else f"laps {a}–{b}"


def laps_text(a: int, b: int) -> str:
    return f"{a}" if a == b else f"{a}–{b}"


def join_names(names: list[str]) -> str:
    if len(names) <= 1:
        return "".join(names)
    return ", ".join(names[:-1]) + " and " + names[-1]


def surname(name: str) -> str:
    return name.split()[-1]


def sentence(text: str) -> str:
    return text[0].upper() + text[1:]


def merged_periods(bands: list[dict]) -> list[dict]:
    """Merge back-to-back or overlapping periods of the same kind."""
    out: list[dict] = []
    for band in sorted(bands, key=lambda b: (b["from"], b["to"])):
        last = next((o for o in reversed(out) if o["kind"] == band["kind"]), None)
        if last and band["from"] <= last["to"] + 1:
            last["to"] = max(last["to"], band["to"])
        else:
            out.append(dict(band))
    return out


def neutral_phrase(bands: list[dict]) -> str:
    periods = merged_periods(bands)
    parts = []
    for kind in ("red", "sc", "vsc"):
        count = sum(p["kind"] == kind for p in periods)
        if count:
            parts.append(f"{count} {NEUTRAL_NAMES[kind]}" if kind == "red" and count == 1
                         else f"{plural(count, NEUTRAL_NAMES[kind])}")
    if not parts:
        return ""
    if len(parts) == 2 and parts[0].endswith("red flag"):
        return " and ".join(parts)
    return join_names(parts)


def lapses(drivers: list[dict]) -> list[dict]:
    return [d for d in drivers if d["status"] == "Retired"]


def penalties(base: dict) -> list[dict]:
    seen: set[tuple[str, int, str]] = set()
    found = []
    for row in base["_control"]:
        if not row["lap_number"] or "PENALTY SERVED" in row["detail"].upper():
            continue
        match = PENALTY.search(row["detail"].upper())
        if not match:
            continue
        seconds, drive, stopgo, code, reason = match.groups()
        reason = re.sub(r"\s*\(\d{2}:\d{2}:\d{2}\)\s*$", "", reason or "").strip().lower()
        kind = f"{seconds}-second penalty" if seconds else ("drive-through" if drive else "stop-and-go penalty")
        lap = int(float(row["lap_number"]))
        key = (code, lap, kind)
        if key in seen or code not in base["_by_code"]:
            continue
        seen.add(key)
        found.append({"code": code, "lap": lap, "kind": kind, "reason": reason})
    return found


def penalty_note(base: dict, item: dict) -> dict:
    who = surname(base["_by_code"][item["code"]]["name"])
    reason = f", {item['reason']}" if item["reason"] else ""
    return {"lap": item["lap"], "text": f"{who}: {item['kind']}{reason}"}


def cut_chapters(base: dict) -> list[tuple[str, int, int]]:
    """Chronological windows: opening, first stops, middle, finish."""
    total = base["totalLaps"]
    firsts: dict[str, int] = {}
    for stop in sorted(base["stops"], key=lambda s: s["lap"]):
        if not stop["redFlag"] and 4 <= stop["lap"] <= total - 3:
            firsts.setdefault(stop["code"], stop["lap"])
    laps = sorted(firsts.values())
    if len(laps) >= 4:
        start = max(5, laps[len(laps) // 5])
        end = max(start, laps[(len(laps) * 4) // 5])
    else:
        start = max(5, total // 4)
        end = start + max(2, total // 8)
    end = max(end, start + max(4, total // 6) - 1)
    late = [b["from"] for b in base["bands"] if b["from"] >= 0.7 * total]
    finish = min(late) if late else total - max(4, round(total * 0.12)) + 1
    finish = max(finish, end + 1)
    finish = min(finish, total - 3)
    windows = [("opening", 1, start - 1), ("stops", start, end)]
    if finish - 1 >= end + 3:
        windows.append(("middle", end + 1, finish - 1))
    else:
        windows[-1] = ("stops", start, max(end, finish - 1))
    windows.append(("finish", max(finish, windows[-1][2] + 1), total))
    return windows


def generic_story(base: dict) -> dict:
    total = base["totalLaps"]
    drivers = base["drivers"]
    by_code = {d["code"]: d for d in drivers}
    base["_by_code"] = by_code
    positions, leaders, spells, bands = base["positions"], base["leaders"], base["spells"], base["bands"]
    ordered = base["order"] == "recorded"
    stints = base["_stints"]
    gaps = base["_gaps"]
    stops = [s for s in base["stops"] if not s["redFlag"]]
    red_stops = [s for s in base["stops"] if s["redFlag"]]
    winner = drivers[0]
    win = surname(winner["name"])
    podium = drivers[:3]
    pole = next((d for d in drivers if d["quali"] == 1), None) or next((d for d in drivers if d["grid"] == 1), None)
    led = {code: leaders.count(code) for code in set(leaders)}
    changes = [s for s in spells[1:]]
    retired = lapses(drivers)
    not_started = [d for d in drivers if d["status"] == "Did not start"]
    pens = penalties(base)

    def name_of(code: str) -> str:
        return by_code[code]["name"]

    def short(code: str) -> str:
        return surname(by_code[code]["name"])

    def second_at(lap: int) -> str | None:
        return next((c for c, lane in positions.items() if lane[lap - 1] == 2), None)

    def tyre_path(code: str) -> str:
        mine = sorted((s for s in stints if s["code"] == code), key=lambda s: s["from"])
        names = [s["compound"].capitalize() for s in mine]
        return ", then ".join(names)

    def gap_text(lap: int) -> tuple[str, str] | None:
        if not ordered:
            return None
        code = second_at(lap)
        value = gaps.get((code, lap)) if code else None
        if code is None or value is None or value <= 0:
            return None
        return f"{value:.1f}s", f"{short(code)} behind {short(leaders[lap - 1])} on lap {lap}"

    chapters: list[dict] = []

    # ---- Saturday ---------------------------------------------------------
    quali = sorted((d for d in drivers if d["quali"]), key=lambda d: d["quali"])
    grid_front = sorted((d for d in drivers if d["grid"]), key=lambda d: d["grid"])
    front = quali[:3] if len(quali) >= 3 and quali[0]["quali"] == 1 else []
    timed = [d for d in front if d["qualiMs"]]
    stats = []
    if front:
        body = f"{front[0]['name']} qualified fastest"
        if len(timed) == 3:
            g2 = (front[1]["qualiMs"] - front[0]["qualiMs"]) / 1000
            g3 = (front[2]["qualiMs"] - front[0]["qualiMs"]) / 1000
            body += f", {g2:.3f} seconds ahead of {front[1]['name']} and {g3:.3f} ahead of {front[2]['name']}."
            stats = [
                {"value": front[0]["code"], "label": "Pole"},
                {"value": f"+{g2:.3f}s", "label": f"{front[1]['code']} in second"},
                {"value": f"+{g3:.3f}s", "label": f"{front[2]['code']} in third"},
            ]
        else:
            body += f", with {front[1]['name']} and {front[2]['name']} next."
            stats = [{"value": f"P{d['quali']}", "label": d["code"]} for d in front]
        title = f"{short(front[0]['code'])} takes pole, with {short(front[1]['code'])} second"
    else:
        row = grid_front[:3]
        body = f"{row[0]['name']} started on pole, with {row[1]['name']} and {row[2]['name']} behind."
        title = f"{short(row[0]['code'])} starts from pole"
        stats = [{"value": f"P{d['grid']}", "label": d["code"]} for d in row]
    if pole and pole["grid"] and pole["grid"] != 1 and front:
        body += f" {surname(pole['name'])} started {ordinal(pole['grid'])} on the grid."
    if winner["grid"] > 1:
        body += f" {winner['name'] if winner['code'] not in {d['code'] for d in (front or [])} else win} started {ordinal(winner['grid'])} and won."
    else:
        body += f" {win} started on pole and won."
    focus = [d["code"] for d in (front or grid_front[:3])]
    if winner["code"] not in focus:
        focus.append(winner["code"])
    chapters.append(
        {
            "id": "grid", "kicker": "Saturday", "title": title, "body": body, "from": 0, "to": 0,
            "focus": focus[:4], "stats": stats, "notes": [],
            "how": "Qualifying times and the starting grid come from the curated official results.",
        }
    )

    # ---- Race chapters ----------------------------------------------------
    for chapter_id, a, b in cut_chapters(base):
        in_range = lambda lap: a <= lap <= b
        started = [p for p in merged_periods(bands) if in_range(p["from"])]
        changes_here = [s for s in changes if in_range(s["from"])]
        stops_here = [s for s in stops if in_range(s["lap"])]
        out_here = [d for d in retired if in_range(min(total, d["laps"] + 1))]
        lead_start, lead_end = (leaders[a - 1], leaders[b - 1]) if ordered else (None, None)
        neutral_laps = sum(min(p["to"], b) - max(p["from"], a) + 1 for p in merged_periods(bands)
                           if p["from"] <= b and p["to"] >= a)
        kicker = f"Laps {laps_text(a, b)}"
        mentioned: set[str] = set()

        def ref(code: str) -> str:
            if code in mentioned:
                return short(code)
            mentioned.add(code)
            return name_of(code)

        sentences: list[str] = []
        notes: list[dict] = []
        stats: list[dict] = []

        # title
        reds = [p for p in started if p["kind"] == "red"]
        scs = [p for p in started if p["kind"] == "sc"]
        vscs = [p for p in started if p["kind"] == "vsc"]
        if reds:
            title = f"Red flag on lap {reds[0]['from']}"
        elif scs:
            title = f"A safety car on lap {scs[0]['from']}"
        elif changes_here:
            title = f"{short(changes_here[0]['code'])} takes the lead on lap {changes_here[0]['from']}"
        elif vscs:
            title = f"A virtual safety car on lap {vscs[0]['from']}"
        elif not ordered:
            title = {
                "opening": "The opening laps",
                "stops": (f"First stops begin on lap {min(s['lap'] for s in stops_here)}" if stops_here else "The first stops"),
                "middle": "The middle of the race",
                "finish": f"{win} takes the win",
            }[chapter_id]
        elif chapter_id == "opening":
            first = leaders[0]
            title = (f"{short(first)} leads from the start" if by_code[first]["grid"] == 1
                     else f"{short(first)} is in front by the end of lap 1")
        elif chapter_id == "finish":
            if spells[-1]["code"] == winner["code"] and spells[-1]["from"] >= a:
                title = f"{win} takes the lead for good"
            else:
                title = f"{win} brings it home"
        else:
            if chapter_id == "stops":
                title = (f"{short(lead_end)} stays in front through the stops" if lead_start == lead_end
                         else f"{short(lead_end)} leads after the first stops")
            else:
                title = (f"The middle stint belongs to {short(lead_end)}" if lead_start == lead_end
                         else f"{short(lead_end)} leads on")

        # sentences
        if chapter_id == "opening" and not ordered:
            sentences.append(
                f"{ref(winner['code'])}, the eventual winner, started "
                + ("on pole." if winner["grid"] == 1 else f"{ordinal(winner['grid'])}.")
            )
            if stops_here:
                sentences.append(f"Pit stops in these laps: {len(stops_here)}.")
        if chapter_id == "opening" and ordered:
            first = leaders[0]
            grid = by_code[first]["grid"]
            sentences.append(
                f"{ref(first)} led after the first lap" + (" from pole." if grid == 1 else f", having started {ordinal(grid)}.")
            )
        if chapter_id == "stops":
            firsts = []
            for code in {s["code"] for s in stops_here}:
                lap = min(s["lap"] for s in stops if s["code"] == code)
                if in_range(lap):
                    firsts.append((lap, code))
            top = sorted((lap, code) for lap, code in firsts if by_code[code]["finish"] <= 10)
            if top and top[0][0] == top[-1][0]:
                sentences.append(f"On lap {top[0][0]}, {len(top)} of the top ten finishers made their first stop.")
            elif top:
                sentences.append(
                    f"Among the top ten finishers, first stops ran from lap {top[0][0]} ({ref(top[0][1])}) "
                    f"to lap {top[-1][0]} ({ref(top[-1][1])})."
                )
            win_stops = sorted(s["lap"] for s in stops_here if s["code"] == winner["code"])
            if win_stops and not ordered and tyre_path(winner["code"]):
                sentences.append(
                    f"{ref(winner['code'])} ran {tyre_path(winner['code'])} and stopped on lap{'s' if len(win_stops) > 1 else ''} "
                    f"{join_names([str(x) for x in win_stops])} in this window."
                )
            elif win_stops:
                sentences.append(f"{ref(winner['code'])} stopped on lap{'s' if len(win_stops) > 1 else ''} {join_names([str(x) for x in win_stops])}.")
        for change in changes_here[:3]:
            before = spells[spells.index(change) - 1]["code"]
            stopped = next((s["lap"] for s in stops if s["code"] == before and change["from"] - 1 <= s["lap"] <= change["from"]), None)
            line = f"{ref(change['code'])} was in front from lap {change['from']}"
            line += f", the lap {ref(before)} stopped." if stopped == change["from"] else (
                f"; {ref(before)} had stopped on lap {stopped}." if stopped else ".")
            sentences.append(line)
        for period in started:
            kind = NEUTRAL_NAMES[period["kind"]]
            if period["kind"] == "red":
                sentences.append(f"The race was red-flagged on lap {period['from']}.")
                if red_stops:
                    sentences.append(
                        f"Under the red flag, {plural(len(red_stops), 'car')} went through the pit lane; that is not counted as a pit stop."
                    )
            else:
                sentences.append(f"A {kind} ran on {lap_phrase(period['from'], period['to'])}.")
            hits = [r["detail"] for r in base["_control"]
                    if r["lap_number"] and period["from"] - 1 <= int(float(r["lap_number"])) <= period["from"]
                    and CAUSE.search(r["detail"].upper())]
            if hits:
                notes.append({"lap": period["from"], "text": f"{sentence(kind)}: {CAUSE.search(hits[0].upper()).group(0).lower()}"})
            else:
                notes.append({"lap": period["from"], "text": f"{sentence(kind)} period begins"})
        if out_here:
            listing = [f"{short(d['code'])} (after {plural(d['laps'], 'lap')})" if d["laps"] else f"{short(d['code'])} (before completing a lap)"
                       for d in sorted(out_here, key=lambda d: d["laps"])]
            sentences.append("Retirements in these laps: " + join_names(listing[:5] + ([f"{len(listing) - 5} more"] if len(listing) > 5 else [])) + ".")
        if chapter_id == "finish":
            runner = podium[1]
            sentences.append(
                f"{ref(winner['code'])} won, {ref(runner['code'])} was second and {ref(podium[2]['code'])} third."
            )
            if not ordered and tyre_path(winner["code"]):
                sentences.append(f"{short(winner['code'])}'s tyres: {tyre_path(winner['code'])}.")
        elif not sentences and ordered:
            sentences.append(f"{ref(lead_end)} was in front at the end of lap {b}.")
        elif not sentences:
            sentences.append(
                f"{plural(len(stops_here), 'pit stop')} and {plural(neutral_laps, 'lap')} under neutralisation in these laps."
                if (stops_here or neutral_laps) else f"No stops, retirements or neutralisations are recorded in these laps."
            )
        if ordered and not changes_here and chapter_id in ("stops", "middle") and lead_start == lead_end:
            sentences.insert(0, f"{ref(lead_start)} led throughout these laps.")
            if sentences[-1].endswith(f"at the end of lap {b}."):
                sentences.pop()

        # stats (up to three, in priority order)
        candidates: list[dict] = []
        if changes_here:
            candidates.append({"value": f"L{changes_here[0]['from']}", "label": f"{short(changes_here[0]['code'])} takes the lead"})
        if not ordered and chapter_id in ("stops", "middle"):
            candidates.append({"value": str(len(stops_here)), "label": "Pit stops in these laps"})
        if neutral_laps:
            candidates.append({"value": str(neutral_laps), "label": "Laps under neutralisation"})
        g = gap_text(b)
        if g:
            candidates.append({"value": g[0], "label": g[1]})
        if stops_here:
            candidates.append({"value": str(len(stops_here)), "label": "Pit stops in these laps"})
        if out_here:
            candidates.append({"value": str(len(out_here)), "label": "Cars retired"})
        if ordered:
            in_front = sum(1 for lap in range(a, b + 1) if leaders[lap - 1] == lead_end)
            candidates.append({"value": str(in_front), "label": f"Laps led by {short(lead_end)}"})
            candidates.append({"value": f"P{by_code[lead_end]['grid']}", "label": f"{short(lead_end)} on the grid"})
        else:
            candidates.append({"value": str(len([s for s in stops if s["code"] == winner["code"]])), "label": f"{short(winner['code'])}'s stops in the race"})
            candidates.append({"value": f"P{winner['grid']}", "label": f"{short(winner['code'])} on the grid"})
            candidates.append({"value": f"{b - a + 1}", "label": "Laps in this part of the race"})
        seen_labels: set[str] = set()
        for item in candidates:
            if item["label"] not in seen_labels and len(stats) < 3:
                stats.append(item)
                seen_labels.add(item["label"])

        for item in [p for p in pens if in_range(p["lap"])][:3]:
            notes.append(penalty_note(base, item))
        notes.sort(key=lambda n: n["lap"])

        focus = [lead_end] if ordered else [winner["code"]]
        for code in [lead_start] + [s["code"] for s in changes_here] + [d["code"] for d in podium] + [winner["code"]]:
            if code is not None and code not in focus and (code in positions or not ordered):
                focus.append(code)
        how = ("Running order is taken at each lap completion, so a lead change is dated to the first lap that ends in the new order. "
               "Gaps are the first OpenF1 sample after a lap starts." if ordered else
               "No lap-by-lap running order is recorded for this race, so this chapter shows no leader, passes or gaps.")
        if stops_here:
            how += " Stops are recorded OpenF1 pit events; the data does not show how much time any stop gained or lost."
        if started:
            how += " Safety-car and red-flag periods come from race-control messages."
        chapters.append(
            {
                "id": chapter_id, "kicker": kicker, "title": title, "body": " ".join(sentences),
                "from": a, "to": b, "focus": focus[:4], "stats": stats, "notes": notes[:4], "how": how,
            }
        )

    # ---- Behind the podium -------------------------------------------------
    moves = sorted((d for d in drivers if d["grid"] and d["status"] in ("Finished", "Lapped")),
                   key=lambda d: d["finish"] - d["grid"])
    gains = [d for d in moves if d["grid"] - d["finish"] > 0][:3]
    losses = sorted((d for d in drivers if d["grid"] and d["status"] in ("Finished", "Lapped")),
                    key=lambda d: d["grid"] - d["finish"])
    loss = losses[0] if losses and losses[0]["finish"] - losses[0]["grid"] >= 3 else None
    parts = []
    if gains:
        parts.append(join_names([f"{d['name']} from {ordinal(d['grid'])} to {ordinal(d['finish'])}" for d in gains]).replace(" from", " went from", 1) + ".")
    if loss:
        parts.append(f"{loss['name']} started {ordinal(loss['grid'])} and finished {ordinal(loss['finish'])}.")
    if retired:
        parts.append("Did not finish: " + join_names([surname(d["name"]) for d in retired][:6] + ([f"{len(retired) - 6} more"] if len(retired) > 6 else [])) + ".")
    if not_started:
        parts.append(f"{join_names([surname(d['name']) for d in not_started])} did not start.")
    lapped = sum(d["status"] == "Lapped" for d in drivers)
    if not parts:
        parts.append(f"{plural(lapped, 'car')} finished a lap or more behind." if lapped else "Every car finished on the lead lap.")
    title = f"{short(gains[0]['code'])} climbs {gains[0]['grid'] - gains[0]['finish']} places" if gains and gains[0]["grid"] - gains[0]["finish"] >= 3 else "Behind the podium"
    focus = [d["code"] for d in gains] + ([loss["code"]] if loss else [])
    for d in retired:
        if len(focus) < 4 and (d["code"] in positions or not ordered):
            focus.append(d["code"])
    focus = [c for c in dict.fromkeys(focus) if c in positions or not ordered][:4] or [winner["code"]]
    ranked = sorted(pens, key=lambda p: "track limits" in p["reason"])
    chapters.append(
        {
            "id": "field", "kicker": "Behind the podium", "title": title, "body": " ".join(parts),
            "from": 1, "to": total, "focus": focus,
            "stats": [{"value": f"+{d['grid'] - d['finish']}", "label": surname(d["name"])} for d in gains] or
                     [{"value": str(len(retired)), "label": "Cars retired"}],
            "notes": sorted([penalty_note(base, p) for p in ranked[:5]], key=lambda n: n["lap"]),
            "how": "Places gained compare the starting grid with the official classification. Penalties are stewards' messages during the race.",
            "showMovement": True,
        }
    )

    # ---- Featured laps: attach to the chapter that contains them --------------
    for lap in base["_featured"][:2]:
        target = next((c for c in chapters[1:-1] if c["from"] <= lap <= c["to"]), None)
        if target and "featuredLap" not in target:
            target["featuredLap"] = lap

    # ---- Headline and dek ---------------------------------------------------
    last = spells[-1] if ordered else None
    if not ordered:
        wins = len([s for s in stops if s["code"] == winner["code"]])
        headline = f"{win} won " + ("from pole" if winner["grid"] == 1 else f"from {ordinal(winner['grid'])} on the grid") + (
            f" with {plural(wins, 'stop')}" if wins else " without a stop")
    elif len(spells) == 1:
        headline = f"{win} led every lap" + (" from pole" if winner["grid"] == 1 else f" after starting {ordinal(winner['grid'])}")
    elif last["code"] == winner["code"]:
        headline = f"{win} took the lead on lap {last['from']} and kept it to the flag"
        if winner["grid"] >= 5:
            headline += f", from {ordinal(winner['grid'])} on the grid"
    else:
        headline = f"{win} won after {plural(len(changes), 'lead change')}"
    leader_count = len(set(leaders))
    dek_parts = []
    if not ordered:
        pass
    elif len(spells) == 1:
        dek_parts.append(f"{win} was never headed.")
    else:
        dek_parts.append(f"The lead changed hands {plural(len(changes), 'time')} between {leader_count} drivers.")
    neutral = neutral_phrase(bands)
    if neutral:
        dek_parts.append(f"The race had {neutral}.")
    if pole and pole["code"] != winner["code"]:
        dek_parts.append(f"Pole-sitter {surname(pole['name'])} finished {ordinal(pole['finish'])}.")
    elif retired and len(retired) >= 4:
        dek_parts.append(f"There were {plural(len(retired), 'retirement')}.")
    if not ordered:
        dek_parts.append("No lap-by-lap running order is recorded for this race, so the story follows the grid, pit stops, neutralisations and results.")
    return {"headline": headline, "dek": " ".join(dek_parts), "chapters": chapters}


def check_generic(base: dict, story: dict) -> None:
    total = base["totalLaps"]
    codes = {d["code"] for d in base["drivers"]}
    if base["order"] == "recorded":
        assert sum(s["to"] - s["from"] + 1 for s in base["spells"]) == total
    else:
        assert not base["positions"] and not base["spells"] and base["_stints"]
    assert story["headline"] and story["dek"]
    chapters = story["chapters"]
    assert chapters[0]["id"] == "grid" and chapters[-1]["id"] == "field"
    ids = [c["id"] for c in chapters]
    assert len(ids) == len(set(ids))
    race = [c for c in chapters if c["id"] not in ("grid", "field")]
    assert race and race[0]["from"] == 1 and race[-1]["to"] == total
    for before, after in zip(race, race[1:]):
        assert after["from"] == before["to"] + 1, (before["id"], after["id"])
    for chapter in chapters:
        text = " ".join([chapter["title"], chapter["body"], chapter["how"]] + [s["label"] + s["value"] for s in chapter["stats"]]
                        + [n["text"] for n in chapter["notes"]])
        assert not re.search(r"\bNone\b|\bnan\b|\bNaN\b|[{}]", text), (chapter["id"], text)
        assert 1 <= len(chapter["stats"]) <= 3, chapter["id"]
        assert chapter["focus"] and set(chapter["focus"]) <= codes, (chapter["id"], chapter["focus"])
        assert 0 <= chapter["from"] <= chapter["to"] <= total
        for note in chapter["notes"]:
            assert 1 <= note["lap"] <= total
        if "featuredLap" in chapter:
            assert chapter["from"] <= chapter["featuredLap"] <= chapter["to"]
    for lane in base["positions"].values():
        assert len(lane) == total
