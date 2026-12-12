/* APEX — race weekend orchestration for a season round: Free Practice (with programmes),
 * Qualifying Q1/Q2/Q3 (six-car cuts), Sprint Qualifying + Sprint on sprint weekends, and the
 * Grand Prix. Each step can be driven by the player or simulated. */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const U = APEX.U;
  const W = (APEX.Weekend = {});

  W.lapsFor = function (circuit, settings, sprint) {
    const full = circuit.laps;
    let laps;
    switch (settings.raceLength) {
      case 'quarter': laps = Math.round(full * 0.25); break;
      case 'half': laps = Math.round(full * 0.5); break;
      case 'full': laps = full; break;
      case 'custom': laps = settings.customLaps || 5; break;
      default: laps = 5;
    }
    if (sprint) laps = Math.max(3, Math.round(laps / 3));
    return U.clamp(laps, 2, full);
  };

  W.programmes = {
    fp1: { id: 'acclim', desc: 'Track acclimatisation: complete 2 timed laps within track limits.', check: (c) => (c.validLaps || 0) >= 2 },
    fp2: { id: 'pace', desc: 'Race pace: set a lap within 2.5% of the session’s fastest time.', check: (c, s) => s.fastest && isFinite(c.bestLap) && c.bestLap <= s.fastest.time * 1.025 },
    fp3: { id: 'qsim', desc: 'Qualifying simulation: lap within 1.2% of the fastest time.', check: (c, s) => s.fastest && isFinite(c.bestLap) && c.bestLap <= s.fastest.time * 1.012 },
  };

  W.plan = function (season, settings) {
    const ev = APEX.Season.currentEvent(season);
    if (!ev) return null;
    const fmt = settings.weekend || 'standard';
    const P = (id, name) => ({ id, kind: 'practice', name, status: 'pending' });
    let steps;
    if (ev.sprint) {
      steps = [P('fp1', 'Free Practice'), { id: 'sq', kind: 'quali', sprint: true, name: 'Sprint Qualifying', status: 'pending' }, { id: 'sprint', kind: 'race', sprint: true, name: 'Sprint', status: 'pending' }, { id: 'quali', kind: 'quali', name: 'Qualifying', status: 'pending' }, { id: 'race', kind: 'race', name: 'Grand Prix', status: 'pending' }];
      if (fmt === 'race') steps = steps.filter((s) => s.id !== 'fp1');
    } else {
      steps = [P('fp1', 'Free Practice 1'), P('fp2', 'Free Practice 2'), P('fp3', 'Free Practice 3'), { id: 'quali', kind: 'quali', name: 'Qualifying', status: 'pending' }, { id: 'race', kind: 'race', name: 'Grand Prix', status: 'pending' }];
      if (fmt === 'short') steps = steps.filter((s) => !['fp1', 'fp2'].includes(s.id));
      if (fmt === 'race') steps = steps.filter((s) => s.kind !== 'practice');
    }
    return { round: season.round, circuit: ev.circuit, sprint: ev.sprint, steps, bonus: 0, quali: null, sprintQuali: null, sprintRes: null, raceRes: null, practice: {}, seed: (Math.random() * 1e9) | 0 };
  };

  W.ensure = function (season, settings) {
    if (!season.weekend || season.weekend.round !== season.round) season.weekend = W.plan(season, settings);
    return season.weekend;
  };
  W.nextStep = function (wk) { return wk.steps.find((s) => s.status !== 'done') || null; };

  /** session entries, with the weekend's practice bonus applied to the player's car */
  W.entries = function (season, wk, ids) {
    const setup = season.setups[wk.circuit] || null;
    let list = APEX.Season.entries(season, { setup });
    if (ids) list = list.filter((e) => ids.includes(e.driverId));
    return list.map((e) => (e.isPlayer && wk.bonus ? { ...e, perf: { ...e.perf, mech: e.perf.mech + wk.bonus } } : e));
  };

  W.segmentMinutes = function (settings, kind, k, sprint) {
    if (kind === 'practice') return settings.practiceMins || 5;
    const full = sprint ? APEX.RULES.quali.sprintSegments : APEX.RULES.quali.segments;
    if (settings.qualiMins === 'full') return full[k].minutes;
    if (settings.qualiMins === 'medium') return Math.round(full[k].minutes / 2);
    return [6, 5, 4][k];
  };

  /** build a Session config for a step (and quali segment index) */
  W.sessionCfg = function (season, wk, step, settings, seg) {
    const circuit = APEX.circuitById(wk.circuit);
    const ev = APEX.Season.currentEvent(season);
    const base = { circuitId: wk.circuit, seed: wk.seed + (seg || 0) * 31 + step.id.length * 7, weather: wk.weatherMode || 'auto', rivals: season.rivalIds || [], title: `${circuit.gp}${circuit.gpNote ? ' · ' + circuit.gpNote : ''}`, subtitle: `Round ${ev.round} · ${step.name}${seg != null && step.kind === 'quali' ? ' · ' + (step.sprint ? 'SQ' : 'Q') + (seg + 1) : ''}` };
    if (step.kind === 'practice') {
      const prog = W.programmes[step.id] || W.programmes.fp1;
      return { ...base, kind: 'practice', duration: W.segmentMinutes(settings, 'practice') * 60, entries: W.entries(season, wk), label: step.name.toUpperCase(), programme: prog };
    }
    if (step.kind === 'quali') {
      const segs = step.sprint ? APEX.RULES.quali.sprintSegments : APEX.RULES.quali.segments;
      const ids = wk.qState ? wk.qState.field : null;
      return { ...base, kind: 'quali', duration: W.segmentMinutes(settings, 'quali', seg, step.sprint) * 60, entries: W.entries(season, wk, ids), label: segs[seg].name, eliminate: segs[seg].out, segment: seg };
    }
    const grid = step.sprint ? wk.sprintGrid : wk.grid;
    const entries = W.entries(season, wk).map((e) => ({ ...e, grid: grid.indexOf(e.driverId) + 1 || 22 }));
    entries.sort((a, b) => a.grid - b.grid);
    return { ...base, kind: 'race', sprint: !!step.sprint, laps: W.lapsFor(circuit, settings, step.sprint), entries };
  };

  /* ---------------- step completion ---------------- */
  W.completePractice = function (season, wk, step, res, ctx) {
    step.status = 'done';
    step.result = res ? res.rows.slice(0, 22).map((r) => ({ id: r.id, best: r.best, pos: r.pos })) : W.simPractice(season, wk);
    const prog = W.programmes[step.id];
    if (ctx && ctx.session && prog) {
      const me = ctx.session.player;
      if (me && prog.check(me, ctx.session)) { wk.bonus += 0.8; step.programmeDone = true; }
    }
  };
  W.simPractice = function (season, wk) {
    return APEX.Sim.practice(W.entries(season, wk), wk.circuit, { rng: U.rng(wk.seed + 5) }).map((r) => ({ id: r.id, best: r.best, pos: r.pos }));
  };

  /** start/continue qualifying: returns the segment index to play or null when complete */
  W.qualiSegment = function (wk, step) {
    const segs = step.sprint ? APEX.RULES.quali.sprintSegments : APEX.RULES.quali.segments;
    if (!wk.qState || wk.qState.step !== step.id) wk.qState = { step: step.id, seg: 0, field: null, out: [], times: {} };
    return wk.qState.seg < segs.length ? wk.qState.seg : null;
  };

  /** record a played quali segment */
  W.completeQualiSegment = function (season, wk, step, res) {
    const segs = step.sprint ? APEX.RULES.quali.sprintSegments : APEX.RULES.quali.segments;
    const q = wk.qState;
    const rows = res.rows.slice();
    rows.forEach((r) => { q.times[r.id] = q.times[r.id] || []; q.times[r.id][q.seg] = r.best; });
    const cut = segs[q.seg].out;
    const keep = cut ? rows.slice(0, rows.length - cut) : rows;
    const out = cut ? rows.slice(rows.length - cut) : [];
    q.out = out.map((r) => r.id).concat(q.out); // eliminated, best first within segment
    q.field = keep.map((r) => r.id);
    q.lastRows = rows;
    q.seg++;
    const playerOut = !q.field.includes(season.playerId);
    if (q.seg >= segs.length) return W.finishQuali(season, wk, step, rows);
    if (playerOut) {
      // simulate the remaining segments without the player
      const rest = W.entries(season, wk, q.field);
      const sim = APEX.Sim.qualifying(rest, wk.circuit, { rng: U.rng(wk.seed + q.seg * 17), sprint: step.sprint });
      const order = sim.order.concat(q.out);
      return W.setGrid(season, wk, step, order);
    }
    return null; // more segments to play
  };

  W.finishQuali = function (season, wk, step, lastRows) {
    const q = wk.qState;
    const order = lastRows.map((r) => r.id).concat(q.out);
    return W.setGrid(season, wk, step, order);
  };

  W.setGrid = function (season, wk, step, order) {
    step.status = 'done';
    if (step.sprint) { wk.sprintGrid = order; wk.sprintQuali = order; }
    else { wk.grid = order; wk.quali = order; }
    step.result = order;
    wk.qState = null;
    return order;
  };

  W.simQuali = function (season, wk, step) {
    const sim = APEX.Sim.qualifying(W.entries(season, wk), wk.circuit, { rng: U.rng(wk.seed + (step.sprint ? 3 : 9)), sprint: step.sprint });
    return W.setGrid(season, wk, step, sim.order);
  };

  W.simRace = function (season, wk, step, settings) {
    const circuit = APEX.circuitById(wk.circuit);
    const grid = step.sprint ? wk.sprintGrid : wk.grid;
    const entries = W.entries(season, wk);
    const ordered = grid.map((id) => entries.find((e) => e.driverId === id)).filter(Boolean);
    return APEX.Sim.race(ordered, wk.circuit, W.lapsFor(circuit, settings, step.sprint), { rng: U.rng(wk.seed + (step.sprint ? 41 : 77)), sprint: step.sprint, wet: circuit.rain > 0.4 && Math.random() < circuit.rain * 0.3 ? 0.5 : 0 });
  };
})();
