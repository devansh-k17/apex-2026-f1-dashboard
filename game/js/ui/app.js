/* APEX — application controller: shell, routing, modals/toasts, launching sessions, weekend
 * flow, results processing and the shared UI components used by the screens. */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const U = APEX.U, h = U.h;

  const App = (APEX.App = {
    route: 'home',
    screens: {},
    NAV: [['home', 'Home'], ['career', 'Career'], ['weekend', 'Race Weekend'], ['championship', 'Championship'], ['garage', 'Garage'], ['team', 'Team Management'], ['market', 'Driver Market'], ['stats', 'Statistics'], ['settings', 'Settings']],

    start() {
      APEX.Save.load();
      APEX.Input.init();
      APEX.Input.setBinds(APEX.Save.data.settings.binds);
      APEX.Progress.ensureChallenges();
      this.view = U.$('#view');
      this._shell();
      const first = () => { APEX.Audio.init(); APEX.Audio.setVolumes(APEX.Save.data.settings.volume); window.removeEventListener('pointerdown', first); window.removeEventListener('keydown', first); };
      window.addEventListener('pointerdown', first);
      window.addEventListener('keydown', first);
      const hash = location.hash.replace('#', '');
      this.go(this.screens[hash] ? hash : 'home');
      if (!APEX.Save.persistent) setTimeout(() => this.toast('This view blocks browser storage, so progress will not be kept after closing. Open the game in Chrome (or from the dashboard) to save your career.'), 600);
      window.addEventListener('hashchange', () => { const r = location.hash.replace('#', ''); if (this.screens[r] && r !== this.route) this.go(r, true); });
    },

    _shell() {
      const nav = U.$('#nav');
      nav.innerHTML = '';
      this.NAV.forEach(([id, label]) => nav.appendChild(h('button', { dataset: { r: id }, onclick: () => this.go(id) }, label)));
      this.refreshCtx();
    },

    refreshCtx() {
      const box = U.$('#ctx');
      if (!box) return;
      box.innerHTML = '';
      const c = this.ctx();
      const lvl = APEX.Progress.level();
      const add = (k, v) => box.appendChild(h('div.ctx-box', h('span.eyebrow', k), h('span.ctx-val', v)));
      if (c) {
        const d = APEX.Season.driver(c.season, c.season.playerId);
        add(c.kind === 'career' ? 'Career' : 'Championship', d.code + ' · ' + APEX.teamById(c.season.playerTeam).name);
        const st = APEX.Season.standings(c.season).drivers.find((x) => x.id === c.season.playerId);
        add(`${c.season.year} standings`, st ? `P${st.pos} · ${st.pts} pts` : '—');
        if (c.kind === 'career') add('Bank', U.money(c.career.money));
      }
      add('Driver level', `LV ${lvl.lvl}`);
    },

    go(id, fromHash) {
      if (!this.screens[id]) id = 'home';
      this.route = id;
      if (!fromHash) { try { history.replaceState(null, '', '#' + id); } catch (e) { /* opaque origins (data: URLs) */ } }
      U.$$('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.r === id));
      this.view.innerHTML = '';
      this.view.style.animation = 'none'; void this.view.offsetWidth; this.view.style.animation = '';
      try { this.view.appendChild(this.screens[id]()); }
      catch (e) { console.error(e); this.view.appendChild(h('div.card', h('h2', 'Something went wrong'), h('p.muted', String(e && e.message)))); }
      this.refreshCtx();
      window.scrollTo(0, 0);
    },
    refresh() { this.go(this.route, true); },

    /** active season context: career (default) or championship mode */
    ctx() {
      const d = APEX.Save.data;
      if (d.active === 'champ' && d.champ) return { kind: 'champ', season: d.champ.season, champ: d.champ };
      if (d.career) return { kind: 'career', season: d.career.season, career: d.career };
      if (d.champ) return { kind: 'champ', season: d.champ.season, champ: d.champ };
      return null;
    },

    /* ---------------- modals & toasts ---------------- */
    modal(content, opts = {}) {
      const back = h('div.modal-back', { onclick: (e) => { if (e.target === back && opts.dismiss !== false) close(); } });
      const box = h('div.modal' + (opts.wide ? '.wide' : ''), content);
      back.appendChild(box);
      U.$('#modal-root').appendChild(back);
      const close = () => { back.remove(); if (opts.onClose) opts.onClose(); };
      box.close = close;
      return box;
    },
    closeModals() { U.$('#modal-root').innerHTML = ''; },
    toast(text, kind) {
      const t = h('div.toast' + (kind ? '.' + kind : ''), text);
      U.$('#toasts').appendChild(t);
      setTimeout(() => t.remove(), 4200);
    },
    confirm(title, text, yes, onYes) {
      const m = this.modal(h('div', h('h2', title), h('p.muted', text), h('div.row.gap.mt', h('button.btn.primary', { onclick: () => { m.close(); onYes(); } }, yes), h('button.btn', { onclick: () => m.close() }, 'Cancel'))));
    },
    celebrate(ids) {
      for (const id of ids || []) {
        const a = APEX.ACHIEVEMENTS[id];
        if (a) this.toast(h('div', h('div.eyebrow.gold', 'Achievement unlocked'), h('b', a.name), h('div.muted', a.desc)), 'ach');
      }
    },

    /* ---------------- launching sessions ---------------- */
    launch(cfg, cb) {
      APEX.Audio.init();
      APEX.Audio.setVolumes(APEX.Save.data.settings.volume);
      this.closeModals();
      this.current = new APEX.RaceView(cfg, cb);
      return this.current;
    },

    /** play or simulate the next step of the active season's race weekend */
    playStep(stepId, simulate) {
      const c = this.ctx();
      if (!c) return;
      const settings = APEX.Save.data.settings;
      const s = c.season;
      const wk = APEX.Weekend.ensure(s, settings);
      const step = wk.steps.find((x) => x.id === stepId);
      if (!step || step.status === 'done') return;
      s.rivalIds = c.career && c.career.rivalId ? [c.career.rivalId] : [];
      if (step.kind === 'practice') {
        if (simulate) { APEX.Weekend.completePractice(s, wk, step, null); APEX.Save.write(); this.refresh(); return; }
        const cfg = APEX.Weekend.sessionCfg(s, wk, step, settings);
        this.launch(cfg, {
          onSetup: (setup) => { s.setups[wk.circuit] = setup; APEX.Save.write(); },
          onFinish: (res, ctx) => { APEX.Weekend.completePractice(s, wk, step, res, ctx); APEX.Save.write(); this.go('weekend'); this.sessionResults(res, step, wk); },
          onQuit: () => { APEX.Weekend.completePractice(s, wk, step, null); APEX.Save.write(); this.go('weekend'); },
        });
        return;
      }
      if (step.kind === 'quali') {
        if (simulate) { APEX.Weekend.simQuali(s, wk, step); APEX.Progress.afterQuali({ poleId: wk.quali && !step.sprint ? wk.quali[0] : null, playerId: s.playerId }); APEX.Save.write(); this.refresh(); this.gridModal(step, wk, s); return; }
        const seg = APEX.Weekend.qualiSegment(wk, step);
        const cfg = APEX.Weekend.sessionCfg(s, wk, step, settings, seg);
        this.launch(cfg, {
          onSetup: (setup) => { s.setups[wk.circuit] = setup; APEX.Save.write(); },
          onFinish: (res) => {
            const order = APEX.Weekend.completeQualiSegment(s, wk, step, res);
            APEX.Save.write();
            this.go('weekend');
            if (order) {
              if (!step.sprint) APEX.Progress.afterQuali({ poleId: order[0], playerId: s.playerId });
              this.celebrate(APEX.Progress.unlocked); APEX.Progress.unlocked = [];
              APEX.Save.write();
              this.gridModal(step, wk, s, res);
            } else this.segmentModal(step, wk, s, res);
          },
          onQuit: () => { APEX.Weekend.simQuali(s, wk, step); APEX.Save.write(); this.go('weekend'); this.gridModal(step, wk, s); },
        });
        return;
      }
      // races
      if (simulate) { const res = APEX.Weekend.simRace(s, wk, step, settings); this.raceDone(c, wk, step, res, { stats: {}, simulated: true }); return; }
      const cfg = APEX.Weekend.sessionCfg(s, wk, step, settings);
      cfg.playerStyle = c.career ? c.career.profile.style : null;
      this.launch(cfg, {
        mustFinish: true,
        onFinish: (res, ctx) => this.raceDone(c, wk, step, res, ctx),
      });
    },

    raceDone(c, wk, step, res, ctx) {
      const s = c.season;
      step.status = 'done';
      const me = res.rows.find((r) => r.id === s.playerId);
      const mateId = s.lineup[s.playerTeam].find((id) => id !== s.playerId);
      const mate = res.rows.find((r) => r.id === mateId);
      const before = APEX.Season.standings(s);
      if (step.sprint) {
        wk.sprintRes = res;
        // count sprint points provisionally for the impact display
        const ach = APEX.Progress.afterRace({ res, me, mate, circuit: wk.circuit, stats: ctx.stats, distanceFrac: res.laps / APEX.circuitById(wk.circuit).laps, wet: res.wet, sprint: true, poleId: wk.sprintQuali ? wk.sprintQuali[0] : null });
        APEX.Save.write();
        this.go('weekend');
        this.resultsScreen({ res, step, wk, season: s, me, mate, before, after: null, ach, ctxKind: c.kind });
        return;
      }
      wk.raceRes = res;
      APEX.Season.record(s, s.round, { quali: wk.quali, sprint: wk.sprintRes, race: res });
      let summary = null;
      if (c.kind === 'career') summary = APEX.Career.afterRound(c.career, { quali: wk.quali, sprint: wk.sprintRes, race: res }, ctx);
      const ach = APEX.Progress.afterRace({ res, me, mate, circuit: wk.circuit, stats: ctx.stats, distanceFrac: res.laps / APEX.circuitById(wk.circuit).laps, wet: res.wet, sprint: false, poleId: wk.quali ? wk.quali[0] : null });
      // five consecutive podiums
      const st = APEX.Season.standings(s).drivers.find((d) => d.id === s.playerId);
      if (st && st.form.length >= 5 && st.form.slice(-5).every((x) => x !== 'R' && x <= 3)) { APEX.Progress.unlock('five_podiums'); ach.push('five_podiums'); }
      if (c.career && c.career.rivalId) {
        const rv = res.rows.find((r) => r.id === c.career.rivalId);
        if (rv && me && !me.dnf && (rv.dnf || me.pos < rv.pos)) { c.career.rivalWins = (c.career.rivalWins || 0) + 1; if (c.career.rivalWins >= 5 && APEX.Progress.unlock('rival_slayer')) ach.push('rival_slayer'); }
      }
      APEX.Season.develop(s);
      s.round++;
      s.weekend = null;
      const after = APEX.Season.standings(s);
      let seasonEnd = null;
      if (APEX.Season.finished(s)) seasonEnd = this.seasonEnd(c);
      APEX.Save.write();
      this.go('weekend');
      this.resultsScreen({ res, step, wk, season: s, me, mate, before, after, summary, ach, seasonEnd, ctxKind: c.kind });
    },

    seasonEnd(c) {
      const s = c.season;
      const st = APEX.Season.standings(s);
      const out = { champion: st.drivers[0].id, constructor: st.teams[0].id, year: s.year };
      APEX.Save.data.records.seasons.push({ year: s.year, mode: c.kind, champion: APEX.Season.driver(s, st.drivers[0].id).name, team: st.teams[0].id, playerPos: (st.drivers.find((d) => d.id === s.playerId) || {}).pos });
      if (st.drivers[0].id === s.playerId) { APEX.Progress.unlock('world_champion'); APEX.Save.data.stats.titles++; }
      if (st.teams[0].id === s.playerTeam) APEX.Progress.unlock('constructors');
      if (c.kind === 'career') {
        out.career = APEX.Career.seasonEnd(c.career);
        APEX.Progress.unlock('rookie_season');
        if (c.career.tier === 'legend') APEX.Progress.unlock('legend');
        APEX.Career.refreshOffers(c.career);
      }
      s.champion = out;
      return out;
    },

    /** roll the active season over to the next year */
    nextSeason() {
      const c = this.ctx();
      if (!c) return;
      if (c.kind === 'career') APEX.Career.nextSeason(c.career);
      else c.champ.season = APEX.Season.nextYear(c.season);
      APEX.Save.write();
      this.toast(`Welcome to the ${this.ctx().season.year} season!`);
      this.go('home');
    },

    /* ---------------- quick modes ---------------- */
    quickEntries(o) {
      // o: {team, driver (real id to replace / be), opponents, startPos}
      const list = [];
      for (const t of APEX.TEAMS) t.drivers.forEach((id, k) => list.push({ driverId: id, teamId: t.id, team: t, driver: APEX.driverById(id), tcamYellow: k === 1, number: APEX.driverById(id).number }));
      const me = list.find((e) => e.driverId === o.driver) || list.find((e) => e.teamId === o.team);
      me.isPlayer = true;
      let field = list.filter((e) => e !== me);
      if (o.opponents != null && o.opponents < field.length) field = U.shuffle(field).slice(0, o.opponents).sort((a, b) => APEX.teamRating(b.team.perf) - APEX.teamRating(a.team.perf));
      return { me, field };
    },
    quickRace(o) {
      const settings = APEX.Save.data.settings;
      const { me, field } = this.quickEntries(o);
      const all = field.concat([me]);
      let order;
      if (o.startPos === 'quali') {
        const q = APEX.Sim.qualifying(all, o.circuit, {});
        order = q.order.map((id) => all.find((e) => e.driverId === id));
      } else {
        const sim = APEX.Sim.quali(field, o.circuit, {}).map((r) => r.entry);
        const pos = o.startPos === 'random' ? Math.floor(Math.random() * all.length) : U.clamp((+o.startPos || all.length) - 1, 0, all.length - 1);
        sim.splice(pos, 0, me);
        order = sim;
      }
      order.forEach((e, k) => (e.grid = k + 1));
      const c = APEX.circuitById(o.circuit);
      const cfg = { kind: 'race', circuitId: o.circuit, laps: o.laps || 5, entries: order, difficulty: o.difficulty != null ? o.difficulty : settings.difficulty, weather: o.weather || 'auto', rivals: o.rival ? [o.rival] : [], title: c.gp, subtitle: o.subtitle || `${o.laps} laps · ${o.modeName || 'Custom Race'}` };
      const run = () => this.launch(cfg, {
        onRestart: run,
        onQuit: () => this.go(o.back || 'home'),
        onFinish: (res, ctx) => {
          const mine = res.rows.find((r) => r.isPlayer);
          const mate = res.rows.find((r) => r.teamId === mine.teamId && !r.isPlayer);
          const ach = APEX.Progress.afterRace({ res, me: mine, mate, circuit: o.circuit, stats: ctx.stats, distanceFrac: res.laps / c.laps, wet: res.wet, sprint: false, poleId: order[0].isPlayer ? mine.id : null });
          if (o.onResult) o.onResult(res, mine);
          APEX.Save.write();
          this.go(o.back || 'home');
          this.resultsScreen({ res, me: mine, mate, ach, quick: true, title: o.modeName || 'Custom Race' });
        },
      });
      run();
    },
    timeTrial(o) {
      const team = APEX.teamById(o.team);
      const drv = APEX.driverById(o.driver || team.drivers[0]);
      const cfg = { kind: 'timetrial', circuitId: o.circuit, duration: 60 * 60, entries: [{ driver: drv, driverId: drv.id, team, teamId: team.id, isPlayer: true, number: drv.number }], difficulty: 50, weather: 'dry', label: 'TIME TRIAL', title: 'Time Trial', subtitle: APEX.circuitById(o.circuit).name };
      const run = () => this.launch(cfg, {
        onRestart: run,
        onQuit: () => this.go('stats'),
        onFinish: () => this.go('stats'),
      });
      run();
      this.ttTarget = o;
    },
    practiceMode(o) {
      const { me, field } = this.quickEntries({ team: o.team, driver: o.driver, opponents: o.traffic ? 21 : 0 });
      const cfg = { kind: 'practice', circuitId: o.circuit, duration: (o.minutes || 20) * 60, entries: [me].concat(o.traffic ? field : []), difficulty: APEX.Save.data.settings.difficulty, weather: o.weather || 'dry', label: 'PRACTICE', title: 'Practice', subtitle: APEX.circuitById(o.circuit).name };
      this.launch(cfg, { onQuit: () => this.go('home'), onFinish: (res) => { this.go('home'); this.sessionResults(res, { name: 'Practice' }); } });
    },

    /* ---------------- result modals ---------------- */
    sessionResults(res, step) {
      const rows = (res && res.rows) || [];
      this.modal(h('div', h('div.eyebrow', 'Session complete'), h('h2', step ? step.name : 'Results'),
        step && step.programmeDone ? h('p.green', '✓ Practice programme complete — setup confidence improved for this weekend.') : null,
        this.timesTable(rows), h('div.row.gap.mt', h('button.btn.primary', { onclick: () => this.closeModals() }, 'Continue'))));
    },
    segmentModal(step, wk, s, res) {
      const segs = step.sprint ? APEX.RULES.quali.sprintSegments : APEX.RULES.quali.segments;
      const next = segs[wk.qState.seg];
      const m = this.modal(h('div', h('div.eyebrow', `${segs[wk.qState.seg - 1].name} complete`), h('h2', `Through to ${next.name}!`),
        h('p.muted', `Eliminated: ${wk.qState.out.slice(0, segs[wk.qState.seg - 1].out).map((id) => APEX.Season.driver(s, id).code).join(', ')}`),
        this.timesTable(res.rows, segs[wk.qState.seg - 1].out),
        h('div.row.gap.mt', h('button.btn.primary', { onclick: () => { m.close(); this.playStep(step.id); } }, `Start ${next.name} ▸`), h('button.btn', { onclick: () => { m.close(); APEX.Weekend.simQuali(s, wk, step); APEX.Save.write(); this.refresh(); this.gridModal(step, wk, s); } }, 'Simulate the rest'))), { dismiss: false });
    },
    gridModal(step, wk, s) {
      const order = step.sprint ? wk.sprintGrid : wk.grid;
      if (!order) return;
      const pl = order.indexOf(s.playerId) + 1;
      this.modal(h('div', h('div.eyebrow', step.name), h('h2', pl === 1 ? 'POLE POSITION!' : `You start P${pl}`),
        h('div.table-wrap', h('table.tbl', h('thead', h('tr', h('th', 'Grid'), h('th', 'Driver'), h('th', 'Team'))), h('tbody', order.map((id, k) => {
          const d = APEX.Season.driver(s, id); const t = APEX.teamById(APEX.Season.teamOf(s, id));
          return h('tr', { class: id === s.playerId ? 'me' : '' }, h('td.pos', String(k + 1)), h('td', this.driverCell(d, t)), h('td.muted', t.name));
        })))),
        h('div.row.gap.mt', h('button.btn.primary', { onclick: () => this.closeModals() }, 'Continue'))));
    },
    timesTable(rows, eliminate) {
      const best = rows.find((r) => r.best);
      return h('div.table-wrap', h('table.tbl', h('thead', h('tr', h('th', 'Pos'), h('th', 'Driver'), h('th.num', 'Best'), h('th.num', 'Gap'))),
        h('tbody', rows.map((r, k) => {
          const d = APEX.driverById(r.id) || (this.ctx() && APEX.Season.driver(this.ctx().season, r.id)) || { code: r.code, name: r.name };
          const t = APEX.teamById(r.teamId);
          const out = eliminate && k >= rows.length - eliminate;
          return h('tr', { class: r.isPlayer ? 'me' : '', style: out ? { opacity: 0.55 } : null }, h('td.pos', String(k + 1)), h('td', this.driverCell(d, t)), h('td.num', r.best ? U.fmtLap(r.best) : '—'), h('td.num', r.best && best && k ? '+' + (r.best - best.best).toFixed(3) : ''));
        }))));
    },

    /** full results screen with podium ceremony, classification, DOTD, impact, earnings */
    resultsScreen(o) {
      const { res, me } = o;
      const rows = res.rows;
      const s = o.season;
      const dname = (id) => (s ? APEX.Season.driver(s, id) : APEX.driverById(id)) || { name: id, code: id };
      // Driver of the Day: positions gained + overtakes + car-relative performance
      let dotd = null, bestScore = -1e9;
      for (const r of rows) {
        if (r.dnf) continue;
        const t = APEX.teamById(r.teamId);
        const sc = (r.grid - r.pos) * 1.6 + (11 - t.tier * 2) * -0.4 + (r.pos <= 3 ? 2 : 0) + Math.random() * 2.5 + (r.isPlayer && o.res.stats ? (o.res.stats.overtakes || 0) * 0.5 : 0);
        if (sc > bestScore) { bestScore = sc; dotd = r; }
      }
      const podium = h('div.podium', [1, 0, 2].map((k) => {
        const r = rows[k];
        if (!r || r.dnf) return h('div.pd');
        const d = dname(r.id); const t = APEX.teamById(r.teamId);
        const cv = h('canvas');
        setTimeout(() => APEX.CarArt.render(cv, { team: t, number: r.number || d.number, compound: 'M', helmet: d.helmet, tcamYellow: false }, { vertical: true }), 30);
        return h('div.pd' + (k === 1 ? '.second' : k === 2 ? '.third' : ''), cv, h('div', h('b', d.name || r.name)), h('div.muted', t.name), h('div.block', { style: { height: k === 0 ? '110px' : k === 1 ? '80px' : '60px' } }, String(k + 1)));
      }));
      const table = h('div.table-wrap', h('table.tbl', h('thead', h('tr', h('th', 'Pos'), h('th', 'Driver'), h('th', 'Team'), h('th.num', 'Grid'), h('th.num', 'Laps'), h('th.num', 'Time / Gap'), h('th.num', 'Best'), h('th.num', 'Stops'), h('th.num', 'Pts'))),
        h('tbody', rows.map((r) => {
          const d = dname(r.id); const t = APEX.teamById(r.teamId);
          const gap = r.dnf ? 'DNF · ' + r.dnf : r.pos === 1 ? U.fmtRaceTime(r.time) : r.lapsDown ? `+${r.lapsDown} lap${r.lapsDown > 1 ? 's' : ''}` : r.gap != null ? '+' + r.gap.toFixed(3) : '';
          const fl = res.fastest && res.fastest.id === r.id;
          return h('tr', { class: (r.isPlayer ? 'me ' : '') + (s && s.rivalIds && s.rivalIds.includes(r.id) ? 'rival' : '') },
            h('td.pos' + (r.pos <= 3 && !r.dnf ? '.p' + r.pos : ''), r.dnf ? 'DNF' : String(r.pos)), h('td', this.driverCell(d, t)), h('td.muted', t.name), h('td.num', String(r.grid || '')), h('td.num', String(r.laps)),
            h('td.num', gap + (r.pen ? ` (+${r.pen}s)` : '')), h('td.num' + (fl ? '.purple' : ''), r.best ? U.fmtLap(r.best) : '—'), h('td.num', String(r.stops != null ? r.stops : '')), h('td.num', r.points ? String(r.points) : ''));
        }))));
      const side = [];
      if (me) {
        side.push(h('div.stat', h('span.eyebrow', 'Your result'), h('span.v', me.dnf ? 'DNF' : 'P' + me.pos), h('span.muted', me.dnf ? me.dnf : `${me.grid ? 'Started P' + me.grid + ' · ' : ''}${me.points || 0} pts`)));
        if (res.stats) side.push(h('div.stat', h('span.eyebrow', 'Overtakes'), h('span.v', String(res.stats.overtakes || 0)), h('span.muted', `${res.stats.contacts || 0} contacts`)));
        if (me.penalties && me.penalties.length) side.push(h('div.stat', h('span.eyebrow', 'Penalties'), h('span.v.red', me.penalties.reduce((a, p) => a + p.sec, 0) + 's'), h('span.muted', me.penalties.map((p) => p.why).join(', '))));
      }
      if (dotd) { const d = dname(dotd.id); side.push(h('div.stat', h('span.eyebrow', 'Driver of the Day'), h('span.v', d.code || d.name), h('span.muted', `${d.name} · P${dotd.grid}→P${dotd.pos}`))); }
      if (res.fastest) { const d = dname(res.fastest.id); side.push(h('div.stat', h('span.eyebrow', 'Fastest lap'), h('span.v.purple', U.fmtLap(res.fastest.time)), h('span.muted', d.name))); }
      // championship impact
      let impact = null;
      if (o.before && o.after && s) {
        const b = o.before.drivers.find((d) => d.id === s.playerId), a = o.after.drivers.find((d) => d.id === s.playerId);
        const leader = o.after.drivers[0];
        const mateId = s.lineup[s.playerTeam].find((id) => id !== s.playerId);
        const mate = o.after.drivers.find((d) => d.id === mateId);
        impact = h('div.card', h('div.eyebrow', 'Championship impact'),
          h('div.stats-row.mt', h('div.stat', h('span.eyebrow', 'Position'), h('span.v', `P${a.pos}`), h('span.muted', b.pos === a.pos ? 'unchanged' : b.pos > a.pos ? `▲ ${b.pos - a.pos}` : `▼ ${a.pos - b.pos}`)),
            h('div.stat', h('span.eyebrow', 'Points'), h('span.v', String(a.pts)), h('span.muted', `+${a.pts - b.pts}`)),
            h('div.stat', h('span.eyebrow', 'To leader'), h('span.v', leader.id === s.playerId ? 'LEADER' : `−${leader.pts - a.pts}`), h('span.muted', dname(leader.id).name)),
            mate ? h('div.stat', h('span.eyebrow', 'Vs teammate'), h('span.v', (a.pts - mate.pts >= 0 ? '+' : '') + (a.pts - mate.pts)), h('span.muted', dname(mate.id).name)) : null));
      }
      let money = null;
      if (o.summary) {
        money = h('div.card', h('div.eyebrow', 'Career'), h('h3', `${U.money(o.summary.money)} earned · reputation ${o.summary.rep >= 0 ? '+' : ''}${o.summary.rep.toFixed(1)}`),
          h('table.tbl', h('tbody', o.summary.lines.map(([k, v]) => h('tr', h('td', k), h('td.num', U.money(v)))))),
          o.summary.rivals.length ? h('p.mt', h('span.pill.red', 'Rivalry'), ' ', o.summary.rivals.join(', ')) : null,
          o.summary.milestones.map((m) => h('p', h('span.pill.gold', 'New tier'), ' ', m)));
      }
      let seasonBox = null;
      if (o.seasonEnd) {
        const se = o.seasonEnd;
        seasonBox = h('div.card.accent', h('div.eyebrow', `${se.year} season complete`),
          h('h2', `${dname(se.champion).name} is World Champion`),
          h('p', `${APEX.teamById(se.constructor).name} win the Constructors' Championship.`),
          se.career ? h('div', h('p', `You finished P${se.career.myPos} with ${se.career.myPts} points.`), se.career.targets.map((t) => h('p', t.met ? '✓ ' : '✗ ', t.desc))) : null,
          h('div.row.gap.mt', h('button.btn.primary', { onclick: () => { this.closeModals(); this.go(o.ctxKind === 'career' ? 'market' : 'championship'); } }, o.ctxKind === 'career' ? 'Go to the driver market' : 'Season review')));
      }
      const title = o.step ? `${o.step.name} — ${APEX.circuitById(res.circuit).short}` : `${o.title || 'Race'} — ${APEX.circuitById(res.circuit).short}`;
      const box = this.modal(h('div',
        h('div.row.between', h('div', h('div.eyebrow', res.simulated ? 'Simulated result' : 'Final classification'), h('h1', title)), h('button.btn.primary', { onclick: () => box.close() }, 'Continue ▸')),
        podium,
        h('div.grid.g-main.mt', h('div.card.flat', table), h('div.col.gap', side.length ? h('div.stats-row', side) : null, impact, money)),
        seasonBox,
      ), { wide: true, dismiss: false, onClose: () => { this.refresh(); } });
      if (me && !me.dnf && me.pos <= 3) this.confetti();
      this.celebrate(o.ach);
      APEX.Progress.unlocked = [];
      APEX.Save.write();
      return box;
    },

    confetti() {
      const cv = h('canvas.confetti');
      document.body.appendChild(cv);
      const ctx = cv.getContext('2d');
      cv.width = innerWidth; cv.height = innerHeight;
      const cols = ['#e10600', '#ffd400', '#ffffff', '#00d26a', '#3b82f6', '#e8c14a'];
      const ps = Array.from({ length: 160 }, () => ({ x: Math.random() * cv.width, y: -20 - Math.random() * cv.height * 0.5, vx: (Math.random() - 0.5) * 2, vy: 2 + Math.random() * 3, r: Math.random() * 6.28, c: cols[(Math.random() * cols.length) | 0] }));
      let t = 0;
      const tick = () => {
        ctx.clearRect(0, 0, cv.width, cv.height);
        for (const p of ps) { p.x += p.vx; p.y += p.vy; p.r += 0.1; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-4, -2, 8, 4); ctx.restore(); }
        if (++t < 240) requestAnimationFrame(tick); else cv.remove();
      };
      tick();
    },

    /* ---------------- components ---------------- */
    driverCell(d, t) {
      return h('span', h('span.tbar', { style: { background: t ? t.colour : '#666' } }), h('b', d.code || ''), ' ', h('span.muted', d.name || ''));
    },
    carCanvas(team, number, opts = {}) {
      const cv = h('canvas.car-canvas' + (opts.small ? '.sm' : ''));
      requestAnimationFrame(() => APEX.CarArt.render(cv, { team, number, compound: opts.compound || 'S', helmet: opts.helmet, tcamYellow: opts.tcamYellow, livery: opts.livery }, opts));
      return cv;
    },
    helmetCanvas(helmet) {
      const cv = h('canvas.helmet-canvas');
      requestAnimationFrame(() => APEX.CarArt.helmetCanvas(cv, helmet));
      return cv;
    },
    avatar(p) {
      const a = p.avatar || {};
      return h('div.avatar', { style: { background: `linear-gradient(135deg, ${a.c1 || '#e10600'}, ${a.c2 || '#15151e'})` } }, (p.first || '?')[0] + (p.last || '?')[0]);
    },
    mapCanvas(circuitId, opts = {}) {
      const cv = h('canvas.map-canvas');
      requestAnimationFrame(() => this.drawMap(cv, circuitId, opts));
      return cv;
    },
    drawMap(cv, circuitId, opts) {
      const tr = APEX.getTrack(circuitId);
      const dpr = window.devicePixelRatio || 1;
      const w = cv.clientWidth || 400, hh = cv.clientHeight || 260;
      cv.width = w * dpr; cv.height = hh * dpr;
      const ctx = cv.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const b = tr.bounds, pad = 18;
      const sc = Math.min((w - pad * 2) / (b.x1 - b.x0), (hh - pad * 2) / (b.y1 - b.y0));
      const ox = (w - (b.x1 - b.x0) * sc) / 2 - b.x0 * sc, oy = (hh - (b.y1 - b.y0) * sc) / 2 - b.y0 * sc;
      const P = (i) => [ox + tr.cx[i] * sc, oy + tr.cy[i] * sc];
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      const path = (from, to) => { ctx.beginPath(); for (let i = from; i <= to; i += 2) { const [x, y] = P(i % tr.N); if (i === from) ctx.moveTo(x, y); else ctx.lineTo(x, y); } };
      path(0, tr.N); ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 10; ctx.stroke();
      const secCols = ['#e10600', '#1e90ff', '#ffd400'];
      const bounds = [0, tr.idx(tr.sectors[0]), tr.idx(tr.sectors[1]), tr.N];
      for (let k = 0; k < 3; k++) { path(bounds[k], bounds[k + 1]); ctx.strokeStyle = secCols[k]; ctx.lineWidth = 3.5; ctx.stroke(); }
      // straight-mode zones
      for (const z of tr.zones) { const a = tr.idx(z.s0), e = tr.idx(z.s1); path(a, e < a ? e + tr.N : e); ctx.strokeStyle = 'rgba(47,213,255,0.9)'; ctx.lineWidth = 7; ctx.globalAlpha = 0.45; ctx.stroke(); ctx.globalAlpha = 1; }
      // pit lane
      ctx.beginPath(); tr.pit.pts.forEach((p, k) => { const x = ox + p.x * sc, y = oy + p.y * sc; if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([]);
      // start line + direction
      const [sx, sy] = P(0), [dx, dy] = P(8);
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(sx, sy, 5, 0, U.TAU); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(dx + (dx - sx) * 2, dy + (dy - sy) * 2); ctx.stroke();
      if (opts.legend !== false) {
        ctx.font = '700 10px "Titillium Web", Arial'; ctx.fillStyle = '#a9a9b8';
        ctx.fillText('S1', 8, hh - 24); ctx.fillStyle = secCols[0]; ctx.fillRect(24, hh - 28, 14, 3);
        ctx.fillStyle = '#a9a9b8'; ctx.fillText('S2', 44, hh - 24); ctx.fillStyle = secCols[1]; ctx.fillRect(60, hh - 28, 14, 3);
        ctx.fillStyle = '#a9a9b8'; ctx.fillText('S3', 80, hh - 24); ctx.fillStyle = secCols[2]; ctx.fillRect(96, hh - 28, 14, 3);
        ctx.fillStyle = '#2fd5ff'; ctx.fillText('Straight Mode zones', 8, hh - 10);
      }
    },
    bar(v, max = 100, cls = '') { return h('div.bar' + (cls ? '.' + cls : ''), h('i', { style: { width: `${U.clamp((v / max) * 100, 0, 100)}%` } })); },
    formCells(form) {
      return h('span.form', form.map((x) => h('span', { class: x === 'R' ? 'r' : x === 1 ? 'w' : x <= 3 ? 'pd' : x <= 10 ? 'pt' : '' }, x === 'R' ? 'R' : String(x))));
    },
    select(label, value, options, onChange) {
      return h('label.field', h('span', label), h('select', { onchange: (e) => onChange(e.target.value) }, options.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value) }, t))));
    },
  });
})();
