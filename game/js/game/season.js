/* APEX — season model shared by Career and Championship modes: calendar, line-ups, car
 * performance (with in-season development), results, standings with count-back, title odds. */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const U = APEX.U;
  const Season = (APEX.Season = {});

  Season.create = function (o) {
    const lineup = {};
    APEX.TEAMS.forEach((t) => (lineup[t.id] = t.drivers.slice()));
    const s = {
      mode: o.mode, year: o.year || 2026, round: 0,
      calendar: (o.calendar || APEX.CALENDAR_2026).map((c) => ({ ...c })),
      lineup, teamPerf: {}, results: [], drivers: {}, upgrades: {}, setups: {}, weekend: null,
      playerId: o.playerId || 'player', playerTeam: o.teamId, rivals: {}, h2h: {}, news: [], champion: null,
      seed: (Math.random() * 1e9) | 0,
    };
    APEX.TEAMS.forEach((t) => { s.teamPerf[t.id] = { ...t.perf }; s.upgrades[t.id] = {}; });
    if (o.lineup) Object.assign(s.lineup, o.lineup);
    if (o.playerDriver) s.drivers[o.playerDriver.id] = o.playerDriver;
    if (o.replace) {
      const arr = s.lineup[o.teamId];
      const k = arr.indexOf(o.replace);
      arr[k >= 0 ? k : 1] = s.playerId;
    }
    return s;
  };

  Season.driver = function (s, id) {
    return s.drivers[id] || APEX.driverById(id);
  };
  Season.teamOf = function (s, id) {
    for (const t in s.lineup) if (s.lineup[t].includes(id)) return t;
    return null;
  };
  Season.allDrivers = function (s) {
    const out = [];
    for (const t of APEX.TEAMS) for (const id of s.lineup[t.id]) out.push(id);
    return out;
  };
  Season.currentEvent = function (s) { return s.calendar[s.round] || null; };
  Season.finished = function (s) { return s.round >= s.calendar.length; };

  /** session entries for the whole grid */
  Season.entries = function (s, opts = {}) {
    const list = [];
    for (const t of APEX.TEAMS) {
      s.lineup[t.id].forEach((id, k) => {
        const d = Season.driver(s, id);
        const isPlayer = id === s.playerId;
        const e = {
          driver: d, driverId: id, team: t, teamId: t.id, perf: s.teamPerf[t.id], upgrades: s.upgrades[t.id],
          number: d.number, isPlayer, tcamYellow: k === 1, helmet: d.helmet,
        };
        if (isPlayer && opts.setup) e.setup = opts.setup;
        list.push(e);
      });
    }
    return list;
  };

  /* ---------------- results & standings ---------------- */
  Season.record = function (s, roundIdx, res) {
    const ev = s.calendar[roundIdx];
    const entry = { round: ev.round, circuit: ev.circuit, sprint: !!res.sprint, quali: res.quali || null, sprintRows: res.sprint ? res.sprint.rows : null, race: res.race.rows, fastest: res.race.fastest || null, wet: !!res.race.wet, simulated: !!res.race.simulated };
    s.results[roundIdx] = entry;
  };

  Season.standings = function (s) {
    const D = {}, T = {};
    const touch = (id) => (D[id] = D[id] || { id, pts: 0, wins: 0, podiums: 0, poles: 0, dnfs: 0, best: 99, starts: 0, places: new Array(23).fill(0), form: [], sprintWins: 0, fl: 0 });
    const touchT = (id) => (T[id] = T[id] || { id, pts: 0, wins: 0, podiums: 0, places: new Array(23).fill(0) });
    for (const t of APEX.TEAMS) for (const id of s.lineup[t.id]) touch(id);
    APEX.TEAMS.forEach((t) => touchT(t.id));
    for (const r of s.results) {
      if (!r) continue;
      if (r.quali && r.quali[0]) touch(r.quali[0]).poles++;
      for (const row of r.race) {
        const d = touch(row.id); const t = touchT(row.teamId);
        d.starts++;
        d.pts += row.points; t.pts += row.points;
        if (row.dnf) { d.dnfs++; d.form.push('R'); }
        else {
          d.form.push(row.pos);
          d.best = Math.min(d.best, row.pos);
          if (row.pos === 1) { d.wins++; t.wins++; }
          if (row.pos <= 3) { d.podiums++; t.podiums++; }
          if (row.pos <= 22) { d.places[row.pos - 1]++; t.places[row.pos - 1]++; }
        }
        d.team = row.teamId;
      }
      if (r.fastest) touch(r.fastest.id).fl++;
      if (r.sprintRows) for (const row of r.sprintRows) {
        touch(row.id).pts += row.points; touchT(row.teamId).pts += row.points;
        if (row.pos === 1 && !row.dnf) touch(row.id).sprintWins++;
      }
    }
    const cmp = (a, b) => {
      if (b.pts !== a.pts) return b.pts - a.pts;
      for (let k = 0; k < 22; k++) if (b.places[k] !== a.places[k]) return b.places[k] - a.places[k];
      return 0;
    };
    const drivers = Object.values(D).sort(cmp);
    const teams = Object.values(T).sort(cmp);
    drivers.forEach((d, k) => { d.pos = k + 1; d.team = d.team || Season.teamOf(s, d.id); d.form = d.form.slice(-5); });
    teams.forEach((t, k) => (t.pos = k + 1));
    return { drivers, teams };
  };

  /** points still available in the season (race + sprint) */
  Season.pointsLeft = function (s) {
    let p = 0;
    for (let k = s.round; k < s.calendar.length; k++) p += 25 + (s.calendar[k].sprint ? 8 : 0);
    return p;
  };

  /** Monte Carlo title odds for drivers (top contenders) */
  Season.titleOdds = function (s, runs = 400) {
    const st = Season.standings(s);
    const remaining = s.calendar.length - s.round;
    if (!remaining) return st.drivers.map((d, k) => ({ id: d.id, p: k === 0 ? 1 : 0 }));
    const left = Season.pointsLeft(s);
    const leader = st.drivers[0].pts;
    const live = st.drivers.filter((d) => d.pts + left >= leader);
    const strength = {};
    for (const d of live) {
      const drv = Season.driver(s, d.id);
      const team = Season.teamOf(s, d.id);
      const perf = s.teamPerf[team] || { aero: 80, power: 80, mech: 80, eff: 80 };
      strength[d.id] = APEX.teamRating(perf) * 1.4 + APEX.driverOverall(drv.r) * 0.6 + (d.form.filter((x) => x !== 'R').reduce((a, x) => a + (23 - x), 0) / Math.max(1, d.form.length)) * 0.15;
    }
    const wins = {};
    const rng = U.rng(s.seed + s.round * 77);
    const all = st.drivers.map((d) => d.id);
    const allStrength = {};
    for (const id of all) {
      const drv = Season.driver(s, id);
      const perf = s.teamPerf[Season.teamOf(s, id)] || { aero: 80, power: 80, mech: 80, eff: 80 };
      allStrength[id] = strength[id] || APEX.teamRating(perf) * 1.4 + APEX.driverOverall(drv.r) * 0.6;
    }
    for (let r = 0; r < runs; r++) {
      const pts = {};
      for (const d of st.drivers) pts[d.id] = d.pts;
      for (let k = s.round; k < s.calendar.length; k++) {
        const order = all.map((id) => ({ id, v: allStrength[id] + rng.gauss() * 6 - (rng() < 0.06 ? 100 : 0) })).sort((a, b) => b.v - a.v);
        order.forEach((o, p) => { pts[o.id] += APEX.RULES.points[p] || 0; if (s.calendar[k].sprint) pts[o.id] += APEX.RULES.sprintPoints[p] || 0; });
      }
      let best = null;
      for (const id in pts) if (!best || pts[id] > pts[best]) best = id;
      wins[best] = (wins[best] || 0) + 1;
    }
    return st.drivers.map((d) => ({ id: d.id, p: (wins[d.id] || 0) / runs, alive: d.pts + left >= leader }));
  };

  /** in-season development for every team (called after each round) */
  Season.develop = function (s) {
    const rng = U.rng(s.seed + s.round * 13);
    for (const t of APEX.TEAMS) {
      const p = s.teamPerf[t.id];
      const rate = (t.devBudget / 60) * 0.32;
      const areas = ['aero', 'power', 'mech', 'eff', 'rel'];
      for (let k = 0; k < 2; k++) {
        const a = areas[Math.floor(rng() * areas.length)];
        const gain = rate * (0.3 + rng() * 1.2) * (p[a] > 95 ? 0.35 : 1);
        p[a] = Math.min(99, p[a] + gain);
      }
    }
  };

  /** new season: regression to the mean + budget-based off-season development */
  Season.nextYear = function (s) {
    const rng = U.rng(s.seed + 999);
    const n = Season.create({ mode: s.mode, year: s.year + 1, teamId: s.playerTeam, playerId: s.playerId });
    n.drivers = s.drivers;
    n.lineup = JSON.parse(JSON.stringify(s.lineup));
    for (const t of APEX.TEAMS) {
      const p = { ...s.teamPerf[t.id] };
      for (const a of ['aero', 'power', 'mech', 'eff', 'rel']) {
        p[a] = U.clamp(p[a] + (86 - p[a]) * 0.18 + (t.devBudget - 50) * 0.08 + rng.gauss() * 2.2, 68, 99);
      }
      n.teamPerf[t.id] = p;
      // half of the upgrades carry into the new car
      const up = s.upgrades[t.id] || {};
      n.upgrades[t.id] = {};
      for (const k in up) n.upgrades[t.id][k] = Math.floor(up[k] / 2);
    }
    n.rivals = s.rivals; n.h2h = {};
    return n;
  };
})();
