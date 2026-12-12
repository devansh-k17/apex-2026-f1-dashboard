# APEX Racing — 2026 Formula 1 career game

A browser-based, top-down (angled broadcast camera) Formula 1 racing and career game built on the
real 2026 season. No external libraries.

* **Play:** open `index.html` — a single self-contained file (all scripts and styles inlined), so it
  works when double-clicked, from the dashboard's "Play APEX Racing" button, or from any server.
* **Develop:** `dev.html` loads the modular sources from `js/` and `css/`. After editing them, run
  `python build.py` to regenerate `index.html`.

Progress is saved in the browser (localStorage). Viewers that block storage (for example a preview
that shows the file as a `data:` page) still run the game but cannot keep progress — open it in Chrome.

## Controls (rebindable in Settings)

| Action | Keys |
|---|---|
| Accelerate / brake (hold brake at a standstill to reverse) | W / S or ↑ / ↓ |
| Steer | A / D or ← / → |
| Handbrake / emergency brake | Space |
| Active Aero — Straight Mode (2026's DRS replacement, designated straights only) | Q or Right-Shift |
| Boost / Overtake Mode energy | E |
| Request pit stop (race) / return to garage (practice, qualifying) | P |
| Cycle next tyre compound | T |
| Camera (Broadcast, High, Chase, Overhead) / zoom | C / + − |
| Racing line (off, corners, full) | L |
| Reset car to the track | R |
| Pause, strategy, assists | Esc |

Gamepads work too (left stick, RT/LT, A boost, B Straight Mode, X pit, Y camera, Start pause).

## What's in it

* **Real 2026 grid**: 11 teams (Cadillac included), 22 drivers with numbers, nationalities, birth dates
  and the real 2026 results for reference. Reserves (Tsunoda, Hirakawa, Câmara) are free agents;
  fictional F2 graduates only appear from 2027.
* **Real 2026 calendar** (23 rounds as raced: Bahrain and Saudi Arabia cancelled, the Bahrain GP
  re-hosted at Sepang), six sprint weekends, plus Sakhir and Jeddah as extra circuits — 25 circuits
  with real layouts.
* **2026 rules**: Active Aero (Straight Mode zones for everyone), Overtake Mode (within 1.0 s at the
  detection point → extra 0.5 MJ next lap), Boost, 350 kW MGU-K with high-speed taper, 22-car
  qualifying (six cars out in Q1 and Q2), 25-18-15… points and 8-7-6… sprint points, no fastest-lap
  point, two dry compounds in dry races.
* **Physics**: dynamic bicycle model, combined-slip tyres, downforce/drag, load transfer, brake bias
  and lock-ups, traction, tyre temperature and wear, five compounds, wet track grip, kerbs/grass/
  gravel, barriers, collisions, damage and mechanical failures. Setups and upgrades change the same
  physics the race uses.
* **AI**: every car drives the same physics. Racing line, speed profiles, slipstream and dirty air,
  lane-holding wheel-to-wheel racing, overtakes on the inside, one-move defending, blue flags,
  pit strategy, weather calls, personality-driven mistakes and rivalries.
* **Race weekends**: practice programmes, Q1/Q2/Q3 (sprint qualifying too), Sprint, Grand Prix with
  five red lights, pit stops with crew, Safety Car, VSC, yellow flags, track limits, collision and
  unsafe-release penalties, podium, Driver of the Day.
* **Career**: driver creation, three opening offers, contracts with targets and bonuses, salary,
  reputation and career tiers (Rookie → Motorsport Legend), personal sponsors, R&D projects,
  rivalries, news, driver market with negotiation, AI transfers/retirements, multi-season careers.
* **Also**: Championship mode (be any real driver), Grand Prix, Custom Race, Time Trial with ghost
  and medal times, Practice, daily challenges, weekly events, achievements, records, XP levels.

## Code layout

```
js/core   util (math, RNG, DOM helpers), input (keyboard/gamepad), audio (Web Audio synth)
js/data   rules, teams, drivers, circuits, track-geo (centrelines), real2026 (season record)
js/race   track geometry, car physics, car artwork, AI, session (race control), renderer, HUD, race view
js/game   simulation of skipped sessions, season/standings, career, progress & save, weekend flow
js/ui     app controller and shared components, screens
```

Saves live in the browser's localStorage (export/import in Settings).

## Credits and disclaimer

Unofficial fan project — not affiliated with Formula 1, the FIA or any team. Team and driver names
are used descriptively; liveries, helmets and all other artwork are original approximations drawn by
the game, without sponsor logos. All sound is synthesised by the game. Circuit centrelines derive from
[bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) (MIT licence). The 2026 season record
comes from the APEX dashboard's `season-data.json` (Jolpica-F1 API).
