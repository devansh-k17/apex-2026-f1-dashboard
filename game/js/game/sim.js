/* APEX — fast statistical simulation of sessions the player chooses to skip (practice, qualifying,
 * sprint or race). Pace comes from the same car physics (speed-profile lap time per team spec),
 * driver ratings, tyre degradation, pit stops, reliability and random incidents. */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const U = APEX.U;
  const Sim = (APEX.Sim = {});

  /** base lap time for an entry on a circuit (seconds), cached per spec */
  Sim.baseLap = function (entry, circuitId) {
    const track = APEX.getTrack(circuitId);
    const team = entry.team || APEX.teamById(entry.teamId);
    const spec = APEX.buildSpec(entry.perf || team.perf, entry.upgrades, entry.setup, track.c);
    const p = track.profile(spec.profileSpec(0.985, team.id + ':sim'));
    return p.lapTime * 1.075;
  };

  const driverOf = (e) => e.driver || APEX.driverById(e.driverId);

  /** qualifying: returns entries sorted with best times (Q1/Q2/Q3 handled by caller or here) */
  Sim.quali = function (entries, circuitId, opts = {}) {
    const rng = opts.rng || U.R;
    const wet = opts.wet || 0;
    return entries.map((e) => {
      const d = driverOf(e);
      const base = Sim.baseLap(e, circuitId);
      const skill = (d.r.quali * 0.6 + d.r.pace * 0.4 - 88) * 0.0007;
      const wetAdj = wet > 0.2 ? (85 - d.r.wet) * 0.0012 * wet + 0.12 * wet : 0;
      const noise = Math.abs(rng.gauss()) * (0.0025 + (100 - d.r.cons) * 0.00018);
      const time = base * (1 - skill + wetAdj + noise);
      return { entry: e, id: d.id, time };
    }).sort((a, b) => a.time - b.time);
  };

  /** full three-part qualifying with eliminations. returns ordered ids + times */
  Sim.qualifying = function (entries, circuitId, opts = {}) {
    const segs = opts.sprint ? APEX.RULES.quali.sprintSegments : APEX.RULES.quali.segments;
    let field = entries.slice();
    const out = [];
    const times = {};
    for (let k = 0; k < segs.length; k++) {
      const res = Sim.quali(field, circuitId, opts);
      res.forEach((r) => { times[r.id] = times[r.id] || []; times[r.id][k] = r.time; });
      const cut = k < segs.length - 1 ? Math.max(0, res.length - segs[k].out) : res.length;
      const eliminated = res.slice(cut);
      for (let j = eliminated.length - 1; j >= 0; j--) out.unshift(eliminated[j]);
      field = res.slice(0, cut).map((r) => r.entry);
      if (k === segs.length - 1) for (let j = res.length - 1; j >= 0; j--) out.unshift(res[j]);
    }
    // out currently has later segments first in reverse; rebuild properly
    const order = [];
    const seen = new Set();
    // last segment first
    const lastIds = Object.keys(times).filter((id) => times[id][segs.length - 1] != null).sort((a, b) => times[a][segs.length - 1] - times[b][segs.length - 1]);
    lastIds.forEach((id) => { order.push(id); seen.add(id); });
    for (let k = segs.length - 2; k >= 0; k--) {
      const ids = Object.keys(times).filter((id) => !seen.has(id) && times[id][k] != null).sort((a, b) => times[a][k] - times[b][k]);
      ids.forEach((id) => { order.push(id); seen.add(id); });
    }
    return { order, times };
  };

  /**
   * race: grid = entries in starting order. returns rows like Session.results().rows
   */
  Sim.race = function (grid, circuitId, laps, opts = {}) {
    const rng = opts.rng || U.R;
    const track = APEX.getTrack(circuitId);
    const c = track.c;
    const wet = opts.wet || 0;
    const pts = opts.sprint ? APEX.RULES.sprintPoints : APEX.RULES.points;
    const fullLaps = c.laps;
    const scale = laps / fullLaps;
    const cars = grid.map((e, k) => {
      const d = driverOf(e);
      const team = e.team || APEX.teamById(e.teamId);
      const base = Sim.baseLap(e, circuitId);
      const pace = base * (1 - (d.r.pace * 0.7 + d.r.race * 0.3 - 88) * 0.0007 + (wet > 0.2 ? (85 - d.r.wet) * 0.0012 * wet + 0.13 * wet : 0));
      const rel = Math.pow(0.88, (e.upgrades && e.upgrades.rel) || 0) * (1 - ((e.perf || team.perf).rel - 85) * 0.03);
      return { e, d, team, pace, time: k * 0.25 + 0.4, laps: 0, dnf: null, stops: 0, pos: k + 1, best: Infinity, grid: k + 1, tyre: d.r.tyre, rel };
    });
    // strategy: one stop unless short race
    const stopLap = (car) => (laps >= 8 && !opts.sprint ? Math.max(2, Math.round(laps * (0.4 + rng() * 0.25))) : -1);
    cars.forEach((car) => { car.stopAt = stopLap(car); });
    let sc = false;
    for (let lap = 1; lap <= laps; lap++) {
      const scLap = !sc && rng() < 0.012 * (1 + wet * 2);
      if (scLap) sc = true;
      for (const car of cars) {
        if (car.dnf) continue;
        const wear = (lap % Math.max(1, car.stopAt > 0 ? car.stopAt : laps)) / Math.max(1, laps);
        let lt = car.pace * (1 + wear * 0.02 * (100 - car.tyre) / 15 + Math.abs(rng.gauss()) * (0.004 + (100 - car.d.r.cons) * 0.0002));
        lt += (1 - lap / laps) * 0.35 * Math.min(1, 1 / scale); // fuel
        if (lap === car.stopAt) { lt += 21 + (100 - car.team.perf.pit) * 0.03 + Math.abs(rng.gauss()) * 0.6; car.stops++; }
        if (scLap) lt += 25 - car.pos * 0.4;
        car.time += lt; car.laps = lap;
        if (lt < car.best && lap !== car.stopAt) car.best = lt;
        // incidents and failures
        const pFail = (0.035 * car.rel) / Math.max(10, laps) / Math.max(0.3, scale) * scale;
        const pCrash = (0.0015 + (100 - car.d.r.cons) * 0.00006) * (1 + wet * 3);
        if (rng() < pFail) car.dnf = rng.pick ? rng.pick(['Power unit', 'Gearbox', 'Hydraulics', 'Brakes', 'Electrical']) : 'Power unit';
        else if (rng() < pCrash * Math.max(0.3, 1 / Math.max(0.2, scale)) * 0.25) car.dnf = 'Accident';
      }
      // overtaking: a faster car behind within 1s may pass, depending on racecraft and circuit
      const running = cars.filter((x) => !x.dnf).sort((a, b) => a.time - b.time);
      for (let k = 1; k < running.length; k++) {
        const a = running[k - 1], b = running[k];
        if (b.time - a.time < 0.8 && b.pace < a.pace - 0.1) {
          const passProb = 0.35 + (b.d.r.race - a.d.r.def) * 0.01 - (c.df >= 5 ? 0.2 : 0);
          if (rng() > passProb) b.time = a.time + 0.35 + rng() * 0.3; // stuck behind
        }
      }
      running.forEach((x, k) => (x.pos = k + 1));
    }
    const fin = cars.filter((x) => !x.dnf).sort((a, b) => a.time - b.time);
    const dnf = cars.filter((x) => x.dnf).sort((a, b) => b.laps - a.laps);
    const rows = [];
    const leaderT = fin.length ? fin[0].time : 0;
    fin.forEach((x, k) => rows.push({ pos: k + 1, id: x.d.id, teamId: x.team.id, code: x.d.code, name: x.d.name, number: x.e.number || x.d.number, isPlayer: !!x.e.isPlayer, grid: x.grid, laps, time: x.time, gap: k ? x.time - leaderT : 0, best: x.best, stops: x.stops, points: pts[k] || 0, pen: 0, penalties: [], dnf: null, simulated: true }));
    dnf.forEach((x) => rows.push({ pos: rows.length + 1, id: x.d.id, teamId: x.team.id, code: x.d.code, name: x.d.name, number: x.e.number || x.d.number, isPlayer: !!x.e.isPlayer, grid: x.grid, laps: x.laps, time: null, gap: null, best: isFinite(x.best) ? x.best : null, stops: x.stops, points: 0, pen: 0, penalties: [], dnf: x.dnf, simulated: true }));
    let fl = null;
    for (const r of rows) if (r.best && (!fl || r.best < fl.time)) fl = { id: r.id, time: r.best };
    return { kind: 'race', sprint: !!opts.sprint, circuit: circuitId, laps, rows, fastest: fl, simulated: true, wet: wet > 0.2 };
  };

  /** practice: just best times */
  Sim.practice = function (entries, circuitId, opts = {}) {
    const res = Sim.quali(entries, circuitId, opts).map((r) => ({ ...r, time: r.time * (1.004 + (opts.rng || U.R)() * 0.01) })).sort((a, b) => a.time - b.time);
    return res.map((r, k) => ({ pos: k + 1, id: r.id, best: r.time }));
  };
})();
