"""Build season-data.json for APEX 2026 from the Jolpica-F1 API (+ optional FastF1).

    pip install requests fastf1
    python build_season_data.py                    # Jolpica only -> season-data.json
    python build_season_data.py --fastf1           # + track outlines, corners, lap length,
                                                   #   team colours, median race laps
    python build_season_data.py --embed template.html  # also write index.html (the page that
                                                       #   is deployed) with the data pasted
                                                       #   over /*SEASON_DATA*/ in template.html

Nothing is estimated: anything a source does not provide is written as null.
"""
import argparse, json, os, statistics, time
import requests

BASE, YEAR = "https://api.jolpi.ca/ergast/f1", 2026

# Neither API lists chassis, engine suppliers or team colours, so they are set here by hand
# (keys are Jolpica constructorIds). Values from turn1visuals.com/f1-2026-assets (Teams tab).
# With --fastf1 and an F1 account, FastF1's team colours replace these.
TEAM_META = {
    "mercedes":     {"chassis": "W17",      "engine": "Mercedes",      "colour": "#27f4d2"},
    "ferrari":      {"chassis": "SF-26",    "engine": "Ferrari",       "colour": "#e8002d"},
    "red_bull":     {"chassis": "RB22",     "engine": "Red Bull Ford", "colour": "#3671c6"},
    "rb":           {"chassis": "VCARB 03", "engine": "Red Bull Ford", "colour": "#6692ff"},
    "mclaren":      {"chassis": "MCL40",    "engine": "Mercedes",      "colour": "#ff8000"},
    "alpine":       {"chassis": "A526",     "engine": "Mercedes",      "colour": "#00a1e8"},
    "williams":     {"chassis": "FW48",     "engine": "Mercedes",      "colour": "#1868db"},
    "haas":         {"chassis": "VF-26",    "engine": "Ferrari",       "colour": "#dee1e2"},
    "cadillac":     {"chassis": "MAC-26",   "engine": "Ferrari",       "colour": "#aaaaad"},
    "audi":         {"chassis": "R26",      "engine": "Audi",          "colour": "#ff2d00"},
    "aston_martin": {"chassis": "AMR26",    "engine": "Honda",         "colour": "#229971"},
}

# Ergast positionText codes for cars that were not classified
NOT_CLASSIFIED = {"R", "D", "E", "W", "F", "N"}

session = requests.Session()
cache = {}


def get(path):
    """GET one Jolpica resource, following pagination, with 429 back-off."""
    if path in cache:
        return cache[path]
    offset, merged, total = 0, None, 1
    while offset < total:
        for attempt in range(6):
            r = session.get(f"{BASE}/{path}.json", params={"limit": 100, "offset": offset}, timeout=30)
            if r.status_code == 429:
                time.sleep(6 * (attempt + 1))
                continue
            r.raise_for_status()
            break
        else:
            raise RuntimeError(f"Failed: {path}")
        time.sleep(0.4)  # stay well under the 4 req/s burst limit
        data = r.json()["MRData"]
        total = int(data.get("total", 0))
        offset += int(data.get("limit", 100))
        if merged is None:
            merged = data
        else:  # append paged rows onto the matching race of the first page
            for key in ("RaceTable",):
                if key in data:
                    races = {x["round"]: x for x in merged[key]["Races"]}
                    for race in data[key]["Races"]:
                        if race["round"] in races:
                            for k, v in race.items():
                                if isinstance(v, list):
                                    races[race["round"]].setdefault(k, []).extend(v)
                        else:
                            merged[key]["Races"].append(race)
    cache[path] = merged
    return merged


def races(path):
    return get(path)["RaceTable"]["Races"]


def is_dnf(row):
    """Not classified (retired, DSQ, DNS, ...). 'Lapped' and '+n Laps' are finishers."""
    return row.get("positionText") in NOT_CLASSIFIED


teams, drivers, rounds, results = {}, {}, [], {}


def reg(d, c):
    """Register driver + team. Rounds run in order, so teamId ends as the driver's latest team."""
    drivers[d["driverId"]] = {
        "id": d["driverId"], "code": d.get("code"),
        "number": d.get("permanentNumber"),
        "name": f'{d["givenName"]} {d["familyName"]}',
        "nationality": d.get("nationality"), "teamId": c["constructorId"]}
    meta = TEAM_META.get(c["constructorId"], {})
    teams.setdefault(c["constructorId"], {
        "id": c["constructorId"], "name": c["name"],
        "colour": meta.get("colour"), "engine": meta.get("engine"), "chassis": meta.get("chassis")})


def build():
    schedule = races(str(YEAR))
    for race in schedule:
        rnd = race["round"]
        circ = race["Circuit"]
        base = {"id": int(rnd), "name": race["raceName"], "date": race["date"], "time": race.get("time"),
                "circuit": circ["circuitName"], "circuitId": circ["circuitId"],
                "country": circ["Location"]["country"], "locality": circ["Location"]["locality"],
                "sprint": "Sprint" in race, "laps": None, "circuitInfo": None}
        rr = races(f"{YEAR}/{rnd}/results")
        if not rr:  # not run yet
            rounds.append({**base, "status": "Upcoming"})
            continue
        race_res = rr[0]["Results"]
        quali = races(f"{YEAR}/{rnd}/qualifying")
        sprint = races(f"{YEAR}/{rnd}/sprint")
        stops = races(f"{YEAR}/{rnd}/pitstops")
        stop_ct = {}
        if stops:
            for p in stops[0]["PitStops"]:
                stop_ct[p["driverId"]] = stop_ct.get(p["driverId"], 0) + 1

        for x in (quali[0]["QualifyingResults"] if quali else []):
            reg(x["Driver"], x["Constructor"])
        for x in race_res:
            reg(x["Driver"], x["Constructor"])

        rounds.append({**base, "status": "Completed", "sprint": bool(sprint),
                       "laps": max(int(x["laps"]) for x in race_res)})
        results[rnd] = {
            "quali": [q["Driver"]["driverId"] for q in
                      sorted(quali[0]["QualifyingResults"], key=lambda q: int(q["position"]))] if quali else None,
            "sprint": [{"driverId": s["Driver"]["driverId"], "teamId": s["Constructor"]["constructorId"],
                        "pos": int(s["position"]), "positionText": s["positionText"],
                        "grid": int(s["grid"]), "points": float(s["points"]), "status": s["status"],
                        "dnf": is_dnf(s)} for s in sprint[0]["SprintResults"]] if sprint else None,
            "race": [{
                "driverId": x["Driver"]["driverId"], "teamId": x["Constructor"]["constructorId"],
                "pos": int(x["position"]), "positionText": x["positionText"],
                "grid": int(x["grid"]), "points": float(x["points"]),
                "status": x["status"], "dnf": is_dnf(x),
                "time": (x.get("Time") or {}).get("time"),
                "stops": stop_ct.get(x["Driver"]["driverId"]) if stops else None,
                "fastestLap": (x.get("FastestLap") or {}).get("rank") == "1",
                "fastestLapTime": ((x.get("FastestLap") or {}).get("Time") or {}).get("time"),
                "medianLap": None} for x in race_res]}
        print("done round", rnd)


def enrich_fastf1(cache_dir):
    """Track outline, corner count and lap length per circuit; median race lap per driver;
    official team colours. Since 2026 FastF1 needs an F1 account for timing data and will ask
    you to sign in. Every part is optional: whatever fails stays null."""
    import math
    import fastf1
    os.makedirs(cache_dir, exist_ok=True)
    fastf1.Cache.enable_cache(cache_dir)
    team_colours = {}
    for rnd in rounds:
        if rnd["status"] != "Completed":
            continue
        rows = results[str(rnd["id"])]["race"]
        try:
            s = fastf1.get_session(YEAR, rnd["id"], "R")
            s.load(laps=True, telemetry=True, weather=False, messages=False)
        except Exception as e:
            print("fastf1 could not load round", rnd["id"], "-", e)
            continue
        try:  # official team colours
            for drv_id, colour in zip(s.results["DriverId"], s.results["TeamColor"]):
                row = next((r for r in rows if r["driverId"] == drv_id), None)
                if row and isinstance(colour, str) and len(colour) == 6:
                    team_colours[row["teamId"]] = "#" + colour.lower()
        except Exception as e:
            print("fastf1 colours skipped round", rnd["id"], "-", e)
        try:  # median of representative race laps (no in/out laps, within 107% of the driver's best)
            abbr_to_id = dict(zip(s.results["Abbreviation"], s.results["DriverId"]))
            for abbr, laps in s.laps.pick_wo_box().pick_quicklaps().groupby("Driver"):
                secs = [t.total_seconds() for t in laps["LapTime"].dropna()]
                did = abbr_to_id.get(abbr)
                for row in rows:
                    if secs and row["driverId"] == did:
                        row["medianLap"] = round(statistics.median(secs), 3)
        except Exception as e:
            print("fastf1 lap times skipped round", rnd["id"], "-", e)
        try:  # outline from the fastest lap's position trace, rotated like the official map
            lap = s.laps.pick_fastest()
            pos = lap.get_pos_data()
            info = s.get_circuit_info()
            a = math.radians(info.rotation)
            pts = [(x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a))
                   for x, y in zip(pos["X"], pos["Y"])]
            step = max(1, len(pts) // 260)
            pts = pts[::step]
            xs, ys = [p[0] for p in pts], [p[1] for p in pts]
            span = max(max(xs) - min(xs), max(ys) - min(ys))
            scale = 900 / span
            w, h = (max(xs) - min(xs)) * scale, (max(ys) - min(ys)) * scale
            ox, oy = (1000 - w) / 2, (1000 - h) / 2
            path = "M" + " L".join(
                f"{ox + (x - min(xs)) * scale:.1f},{oy + (max(ys) - y) * scale:.1f}" for x, y in pts) + " Z"
            dist = lap.get_car_data().add_distance()["Distance"].max()
            rnd["circuitInfo"] = {
                "outline": path,
                "corners": int(len(info.corners)),
                "lengthKm": round(float(dist) / 1000, 3),
                "drsZones": None,      # not provided by either source
                "lapRecord": None,     # not provided by either source
            }
            print("fastf1 circuit", rnd["id"])
        except Exception as e:  # keep going; that round's circuit info stays null
            print("fastf1 circuit skipped round", rnd["id"], "-", e)
    for tid, colour in team_colours.items():  # official colours replace the TEAM_META defaults
        if teams.get(tid):
            teams[tid]["colour"] = colour


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fastf1", action="store_true", help="add FastF1 circuit/pace data")
    ap.add_argument("--cache", default="ff1cache", help="FastF1 cache folder")
    ap.add_argument("--embed", metavar="TEMPLATE_HTML", help="write index.html: TEMPLATE_HTML with the data embedded")
    args = ap.parse_args()

    build()
    if args.fastf1:
        enrich_fastf1(args.cache)

    out = {"year": YEAR, "teams": list(teams.values()), "drivers": list(drivers.values()),
           "rounds": rounds, "results": results,
           "standings": {
               "drivers": get(f"{YEAR}/driverStandings")["StandingsTable"]["StandingsLists"],
               "constructors": get(f"{YEAR}/constructorStandings")["StandingsTable"]["StandingsLists"]},
           "updated": time.strftime("%Y-%m-%d")}
    with open("season-data.json", "w", encoding="utf-8") as f:
        json.dump(out, f, indent=1)
    print("wrote season-data.json")

    if args.embed:
        with open(args.embed, encoding="utf-8") as f:
            html = f.read()
        if "/*SEASON_DATA*/" not in html:
            raise SystemExit(f"{args.embed} has no /*SEASON_DATA*/ marker")
        blob = json.dumps(out, separators=(",", ":")).replace("</", "<\\/")
        with open("index.html", "w", encoding="utf-8") as f:
            f.write(html.replace("/*SEASON_DATA*/", blob, 1))
        print("wrote index.html")

    missing = [t["id"] for t in teams.values() if not t["colour"]]
    if missing:
        print("Teams with no colour (add to TEAM_META or run --fastf1):", missing)


if __name__ == "__main__":
    main()
