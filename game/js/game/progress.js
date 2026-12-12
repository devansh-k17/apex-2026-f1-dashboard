/* APEX — achievements, daily challenges, weekly events, personal records, global statistics and
 * the save system (localStorage, versioned, with safe fall-backs). */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const U = APEX.U;

  /* ======================= save ======================= */
  const KEY = 'apex-racing-save-v1';
  // some contexts (data: URLs, privacy modes) block localStorage — play on with an in-memory save
  let storageOK = true;
  try { const k = '__apex_probe__'; localStorage.setItem(k, '1'); localStorage.removeItem(k); } catch (e) { storageOK = false; }
  const memory = {};
  const store = {
    get: (k) => { if (storageOK) { try { return localStorage.getItem(k); } catch (e) { /* fall through */ } } return k in memory ? memory[k] : null; },
    set: (k, v) => { if (storageOK) { try { localStorage.setItem(k, v); return true; } catch (e) { /* fall through */ } } memory[k] = v; return storageOK; },
  };
  const Save = (APEX.Save = {
    persistent: storageOK,
    data: null,
    defaults() {
      return {
        v: 1,
        settings: {
          difficulty: 42, assists: { tc: 1, abs: true, steer: true, flagLimiter: false }, racingLine: 'corners', camera: 'tv',
          labels: true, raceLength: 'short', customLaps: 5, weekend: 'standard', practiceMins: 5, qualiMins: 'short', units: 'kmh',
          volume: { master: 0.8, engine: 0.8, sfx: 0.8, ambience: 0.6, voice: true }, binds: null, hiDpi: true, tyreWear: 1,
        },
        career: null, champ: null, active: 'career',
        records: { laps: {}, seasons: [] },
        stats: { races: 0, wins: 0, podiums: 0, poles: 0, points: 0, laps: 0, km: 0, overtakes: 0, fl: 0, dnfs: 0, titles: 0, tracks: {}, tt: 0, sprintWins: 0 },
        achievements: {}, challenges: { day: null, daily: [], week: null, weekly: [] }, xp: 0,
        history: [],
      };
    },
    load() {
      let d = null;
      try { d = JSON.parse(store.get(KEY) || 'null'); } catch (e) { d = null; }
      const def = Save.defaults();
      if (!d || d.v !== 1) d = def;
      // merge defaults for forward compatibility
      d.settings = Object.assign(def.settings, d.settings || {});
      d.settings.assists = Object.assign(def.settings.assists, d.settings.assists || {});
      d.settings.volume = Object.assign(def.settings.volume, d.settings.volume || {});
      d.stats = Object.assign(def.stats, d.stats || {});
      d.records = Object.assign(def.records, d.records || {});
      d.challenges = Object.assign(def.challenges, d.challenges || {});
      d.achievements = d.achievements || {};
      Save.data = d;
      return d;
    },
    write() {
      try { return store.set(KEY, JSON.stringify(Save.data)); }
      catch (e) { return false; }
    },
    reset(what) {
      const d = Save.data;
      if (what === 'career') d.career = null;
      else if (what === 'champ') d.champ = null;
      else { Save.data = Save.defaults(); }
      Save.write();
    },
    ghost(circuit, ghost) {
      const k = 'apex-ghost-' + circuit;
      if (ghost === undefined) { try { return JSON.parse(store.get(k) || 'null'); } catch (e) { return null; } }
      try { store.set(k, JSON.stringify(ghost)); } catch (e) { /* storage full */ }
      return ghost;
    },
    export() { return JSON.stringify(Save.data); },
    import(json) {
      const d = JSON.parse(json);
      if (!d || d.v !== 1) throw new Error('Not an APEX save file');
      store.set(KEY, json);
      return Save.load();
    },
  });

  /* ======================= achievements ======================= */
  const A = (name, desc, icon) => ({ name, desc, icon });
  APEX.ACHIEVEMENTS = {
    first_points: A('First Points Finish', 'Score championship points in a Grand Prix.', '10'),
    first_podium: A('First Podium', 'Finish in the top three.', '3'),
    first_pole: A('First Pole Position', 'Qualify on pole.', 'P1'),
    first_win: A('First Grand Prix Victory', 'Win a Grand Prix.', 'W'),
    beat_teammate: A('Beat Your Teammate', 'Finish a race ahead of your teammate.', 'TM'),
    five_podiums: A('Five Consecutive Podiums', 'Five podiums in a row in a season.', '5x'),
    world_champion: A('World Champion', 'Win the Drivers\' Championship.', '★'),
    constructors: A('Constructors\' Champion', 'Your team wins the Constructors\' Championship.', 'C'),
    perfect_weekend: A('Perfect Race Weekend', 'Pole, victory and fastest lap at the same event.', '◆'),
    wet_win: A('Rain Master', 'Win a race in wet conditions.', '☂'),
    from_back: A('From the Back', 'Win from P10 or lower on the grid.', '↑'),
    overtaker: A('Overtaking Machine', 'Make 10 overtakes in one race.', '⇄'),
    century: A('Century', 'Score 100 career points.', '100'),
    marathon: A('Full Distance', 'Complete a race at 50% distance or more.', '∞'),
    sprint_win: A('Sprint King', 'Win a Sprint.', 'S'),
    underdog: A('Giant Killer', 'Score points for Cadillac or Aston Martin.', '!'),
    two_stopper: A('Strategist', 'Win a race with two or more pit stops.', 'PIT'),
    clean_race: A('Clean Racer', 'Finish a race with no contact and no penalties.', '✓'),
    tt_gold: A('Gold Standard', 'Beat a gold target time in Time Trial.', 'Au'),
    globetrotter: A('Globetrotter', 'Race at 10 different circuits.', '🌐'),
    legend: A('Motorsport Legend', 'Reach the Motorsport Legend career tier.', 'L'),
    rookie_season: A('Survived Year One', 'Complete your first career season.', 'Y1'),
    rival_slayer: A('Rival Slayer', 'Beat your declared rival five times.', '⚔'),
  };

  const Progress = (APEX.Progress = {
    unlocked: [],
    unlock(id) {
      const d = Save.data;
      if (d.achievements[id]) return false;
      d.achievements[id] = Date.now();
      d.xp += 250;
      Progress.unlocked.push(id);
      return true;
    },
    /** called after any race-type session ends */
    afterRace(info) {
      // info: {res, me, mate, mode, circuit, stats, grid, distanceFrac, wet, sprint, season?}
      const d = Save.data, st = d.stats;
      const me = info.me;
      Progress.unlocked = [];
      if (!me) return [];
      st.races++;
      st.laps += me.laps || 0;
      st.km += ((me.laps || 0) * APEX.getTrack(info.circuit).L) / 1000;
      st.tracks[info.circuit] = (st.tracks[info.circuit] || 0) + 1;
      st.overtakes += (info.stats && info.stats.overtakes) || 0;
      if (me.dnf) st.dnfs++;
      else {
        st.points += me.points || 0;
        if (me.pos === 1) { if (info.sprint) st.sprintWins++; else st.wins++; }
        if (me.pos <= 3 && !info.sprint) st.podiums++;
      }
      if (info.res.fastest && info.res.fastest.id === me.id) st.fl++;
      if (info.poleId === me.id) st.poles++;
      // achievements
      if (!me.dnf && me.points > 0 && !info.sprint) Progress.unlock('first_points');
      if (!me.dnf && me.pos <= 3 && !info.sprint) Progress.unlock('first_podium');
      if (!me.dnf && me.pos === 1 && !info.sprint) Progress.unlock('first_win');
      if (!me.dnf && me.pos === 1 && info.sprint) Progress.unlock('sprint_win');
      if (info.mate && !me.dnf && (info.mate.dnf || me.pos < info.mate.pos)) Progress.unlock('beat_teammate');
      if (!me.dnf && me.pos === 1 && info.wet) Progress.unlock('wet_win');
      if (!me.dnf && me.pos === 1 && me.grid >= 10) Progress.unlock('from_back');
      if (info.stats && info.stats.overtakes >= 10) Progress.unlock('overtaker');
      if (st.points >= 100) Progress.unlock('century');
      if (!me.dnf && info.distanceFrac >= 0.5) Progress.unlock('marathon');
      if (!me.dnf && me.points > 0 && ['cadillac', 'aston_martin'].includes(me.teamId)) Progress.unlock('underdog');
      if (!me.dnf && me.pos === 1 && me.stops >= 2) Progress.unlock('two_stopper');
      if (!me.dnf && !(me.penalties && me.penalties.length) && info.stats && !info.stats.contacts) Progress.unlock('clean_race');
      if (!me.dnf && me.pos === 1 && info.poleId === me.id && info.res.fastest && info.res.fastest.id === me.id) Progress.unlock('perfect_weekend');
      if (info.poleId === me.id) Progress.unlock('first_pole');
      if (Object.keys(st.tracks).length >= 10) Progress.unlock('globetrotter');
      d.xp += Math.round(40 + (me.points || 0) * 6 + (info.stats ? info.stats.overtakes * 8 : 0));
      Progress.challengeEvent('race', { me, info });
      return Progress.unlocked.slice();
    },
    afterQuali(info) {
      if (info.poleId === info.playerId) { Save.data.stats.poles++; Progress.unlock('first_pole'); Progress.challengeEvent('pole', {}); }
    },
    lap(circuit, time, meta) {
      const d = Save.data;
      const rec = d.records.laps[circuit];
      const pb = !rec || time < rec.time;
      if (pb) d.records.laps[circuit] = { time, team: meta.team, mode: meta.mode, date: Date.now(), driver: meta.driver };
      Progress.challengeEvent('lap', { circuit, time });
      return pb;
    },

    /* ---------------- challenges ---------------- */
    ensureChallenges() {
      const d = Save.data, ch = d.challenges;
      const day = U.todayKey(), week = U.weekKey();
      if (ch.day !== day) {
        const rng = U.rng('daily:' + day);
        const circ = rng.pick(APEX.CIRCUITS);
        const target = Progress.targetTime(circ.id, 1.025);
        const pool = [
          { kind: 'laps', n: 10 + rng.int(0, 3) * 5, desc: (n) => `Complete ${n} laps in any mode` },
          { kind: 'laptime', circuit: circ.id, n: target, desc: () => `Lap ${circ.short} in under ${U.fmtLap(target)}` },
          { kind: 'overtakes', n: 4 + rng.int(0, 4), desc: (n) => `Make ${n} overtakes in races` },
          { kind: 'clean', n: 1, desc: () => 'Finish a race with no damage and no penalties' },
          { kind: 'top5', n: 1, desc: () => 'Finish a race in the top 5 (AI difficulty 40+)' },
          { kind: 'pole', n: 1, desc: () => 'Take pole position in any qualifying' },
        ];
        ch.day = day;
        ch.daily = U.shuffle(pool, rng).slice(0, 3).map((p, k) => ({ id: day + ':' + k, kind: p.kind, circuit: p.circuit, n: p.n, desc: p.desc(p.n), progress: 0, done: false, xp: 150 + k * 50 }));
      }
      if (ch.week !== week) {
        const rng = U.rng('weekly:' + week);
        const c1 = rng.pick(APEX.CIRCUITS), c2 = rng.pick(APEX.CIRCUITS), c3 = rng.pick(APEX.CIRCUITS);
        const rival = rng.pick(APEX.DRIVERS.filter((x) => !x.reserve && !x.fictional));
        const team = rng.pick(APEX.TEAMS.filter((t) => t.tier >= 3));
        ch.week = week;
        ch.weekly = [
          { id: week + ':gp', kind: 'event', title: `${c1.gp} Challenge`, desc: `Win a 5-lap race at ${c1.short} driving for ${team.name} (Pro difficulty).`, preset: { circuit: c1.id, laps: 5, team: team.id, difficulty: 65, weather: 'auto', goal: 'win' }, done: false, xp: 600 },
          { id: week + ':rival', kind: 'event', title: `Rivalry Week: ${rival.last}`, desc: `Finish ahead of ${rival.name} in a 5-lap race at ${c2.short}.`, preset: { circuit: c2.id, laps: 5, rival: rival.id, difficulty: 55, weather: 'auto', goal: 'beat' }, done: false, xp: 500 },
          { id: week + ':tt', kind: 'event', title: `Time Trial: ${c3.short}`, desc: `Beat ${U.fmtLap(Progress.targetTime(c3.id, 1.012))} at ${c3.name}.`, preset: { circuit: c3.id, mode: 'timetrial', target: Progress.targetTime(c3.id, 1.012), goal: 'tt' }, done: false, xp: 500 },
          { id: week + ':wet', kind: 'event', title: 'Storm Warning', desc: `Score points in a wet 5-lap race at ${APEX.circuitById('spa').short}.`, preset: { circuit: 'spa', laps: 5, weather: 'heavy', difficulty: 50, goal: 'points' }, done: false, xp: 450 },
        ];
      }
    },
    targetTime(circuitId, factor) {
      try {
        const t = APEX.teamById('mclaren');
        const tr = APEX.getTrack(circuitId);
        const sp = APEX.buildSpec(t.perf, {}, {}, tr.c);
        const p = tr.profile(sp.profileSpec(0.985, 'target'));
        return Math.round(p.lapTime * 1.06 * factor * 10) / 10;
      } catch (e) { return 90; }
    },
    challengeEvent(kind, data) {
      const ch = Save.data.challenges;
      const done = [];
      for (const c of ch.daily || []) {
        if (c.done) continue;
        if (kind === 'lap' && c.kind === 'laps') c.progress++;
        if (kind === 'lap' && c.kind === 'laptime' && data.circuit === c.circuit && data.time <= c.n) c.progress = 1;
        if (kind === 'race') {
          const me = data.me;
          if (c.kind === 'overtakes') c.progress += (data.info.stats && data.info.stats.overtakes) || 0;
          if (c.kind === 'clean' && !me.dnf && !(me.penalties && me.penalties.length) && !(me.damage > 0.2)) c.progress = 1;
          if (c.kind === 'top5' && !me.dnf && me.pos <= 5 && Save.data.settings.difficulty >= 40) c.progress = 1;
        }
        if (kind === 'pole' && c.kind === 'pole') c.progress = 1;
        const goal = c.kind === 'laps' || c.kind === 'overtakes' ? c.n : 1;
        if (c.progress >= goal) { c.done = true; Save.data.xp += c.xp; done.push(c); }
      }
      return done;
    },
    weeklyResult(id, ok) {
      const ev = (Save.data.challenges.weekly || []).find((w) => w.id === id);
      if (ev && ok && !ev.done) { ev.done = true; Save.data.xp += ev.xp; return true; }
      return false;
    },
    level() {
      const xp = Save.data.xp;
      let lvl = 1, need = 500, acc = 0;
      while (xp >= acc + need) { acc += need; lvl++; need = Math.round(need * 1.15); }
      return { lvl, into: xp - acc, need };
    },
  });
})();
