/* APEX — screens. */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const U = APEX.U, h = U.h;
  const App = APEX.App;
  const S = App.screens;
  const save = () => APEX.Save.write();
  const D = () => APEX.Save.data;
  const teamOpts = () => APEX.TEAMS.map((t) => [t.id, t.name]);
  const circOpts = (all) => (all ? APEX.CIRCUITS : APEX.CALENDAR_2026.map((e) => APEX.circuitById(e.circuit))).map((c) => [c.id, `${c.short} — ${c.gp}`]);

  /* ======================= HOME ======================= */
  S.home = function () {
    const c = App.ctx();
    const root = h('div.col.gap-l');
    if (c) {
      const s = c.season;
      const ev = APEX.Season.currentEvent(s);
      const d = APEX.Season.driver(s, s.playerId);
      const team = APEX.teamById(s.playerTeam);
      const st = APEX.Season.standings(s);
      const me = st.drivers.find((x) => x.id === s.playerId);
      const circ = ev ? APEX.circuitById(ev.circuit) : null;
      const wk = ev ? APEX.Weekend.ensure(s, D().settings) : null;
      const next = wk ? APEX.Weekend.nextStep(wk) : null;
      root.appendChild(h('section.hero',
        h('div.hero-grid',
          h('div.col.gap',
            h('div.eyebrow', c.kind === 'career' ? `Career · ${APEX.Career.TIERS.find((t) => t.id === c.career.tier).name}` : 'Championship mode'),
            h('h1', d.name),
            h('div.row.gap', h('span.flag-cc', d.cc || ''), h('span', `#${d.number} · ${team.full}`)),
            ev ? h('div.mt', h('div.eyebrow', `Next: Round ${ev.round} of ${s.calendar.length} · ${ev.date}`), h('h2', circ.gp), h('p.muted', `${circ.name}${ev.sprint ? ' · Sprint weekend' : ''}`)) : h('div.mt', h('h2', `${s.year} season complete`), h('p.muted', 'Review the championship and prepare for next season.')),
            h('div.row.gap.mt',
              ev && next ? h('button.btn.primary.big', { onclick: () => App.go('weekend') }, `${next.name} ▸`) : null,
              !ev ? h('button.btn.primary.big', { onclick: () => (c.kind === 'career' ? App.go('market') : App.nextSeason()) }, c.kind === 'career' ? 'Driver market ▸' : `Start ${s.year + 1} season ▸`) : null,
              h('button.btn', { onclick: () => App.go('championship') }, 'Standings')),
          ),
          h('div.col.gap', App.carCanvas(team, d.number, { helmet: d.helmet, tcamYellow: s.lineup[team.id].indexOf(s.playerId) === 1 }),
            h('div.stats-row',
              h('div.stat', h('span.eyebrow', 'Championship'), h('span.v', me ? `P${me.pos}` : '—'), h('span.muted', `${me ? me.pts : 0} pts`)),
              h('div.stat', h('span.eyebrow', 'Wins'), h('span.v', String(me ? me.wins : 0))),
              h('div.stat', h('span.eyebrow', 'Podiums'), h('span.v', String(me ? me.podiums : 0))),
              c.kind === 'career' ? h('div.stat', h('span.eyebrow', 'Reputation'), h('span.v', String(Math.round(c.career.rep)))) : null)))));
      // recent results + objectives + news
      const recent = s.results.filter(Boolean).slice(-4).reverse();
      const objectives = [];
      if (c.kind === 'career') for (const t of c.career.contract.targets || []) objectives.push(t.desc);
      if (c.career && c.career.rivalId) objectives.push(`Finish ahead of your rival ${APEX.Season.driver(s, c.career.rivalId).name}`);
      for (const ch of D().challenges.daily || []) objectives.push(`${ch.done ? '✓ ' : ''}Daily: ${ch.desc}`);
      root.appendChild(h('div.grid.g3',
        h('div.card', h('div.card-head', h('h3', 'Recent results'), h('button.btn.small.ghost', { onclick: () => App.go('championship') }, 'All')),
          recent.length ? h('table.tbl', h('tbody', recent.map((r) => {
            const mine = r.race.find((x) => x.id === s.playerId);
            const w = r.race[0];
            return h('tr', h('td', APEX.circuitById(r.circuit).short), h('td.pos', mine ? (mine.dnf ? 'DNF' : 'P' + mine.pos) : '—'), h('td.muted', `Win: ${APEX.Season.driver(s, w.id).code}`));
          }))) : h('p.muted', 'No races yet this season.')),
        h('div.card', h('h3', 'Objectives'), h('ul', objectives.slice(0, 7).map((o) => h('li', o)))),
        h('div.card', h('h3', 'Paddock news'), c.kind === 'career' ? h('div.news', c.career.news.slice(0, 4).map((n) => h('div.news-item.' + n.kind, h('b', n.title), h('span', n.body)))) : h('p.muted', 'News headlines appear in Career mode.'))));
      if (c.kind === 'career') {
        const tiers = APEX.Career.TIERS.map((t) => t.id);
        const cur = tiers.indexOf(c.career.tier);
        root.appendChild(h('div.card', h('h3', 'Career progression'), h('div.ladder', APEX.Career.TIERS.map((t, k) => h('div', { class: k < cur ? 'done' : k === cur ? 'cur' : '' }, t.name)))));
      }
    } else {
      root.appendChild(h('section.hero', h('div.hero-grid',
        h('div.col.gap', h('div.eyebrow', 'Project APEX · 2026 Formula 1 season'), h('h1', 'Build your Formula 1 career'),
          h('p.muted', 'Real 2026 teams, drivers and circuits. Physics-based racing, full race weekends, strategy, rivalries, car development and the fight for the World Championship.'),
          h('div.row.gap.mt', h('button.btn.primary.big', { onclick: () => App.go('career') }, 'Start your career ▸'), h('button.btn', { onclick: () => modes.grandPrix() }, 'Quick race'))),
        h('div', App.carCanvas(APEX.teamById('ferrari'), 16, { helmet: APEX.driverById('leclerc').helmet })))));
    }
    // modes
    root.appendChild(h('div', h('div.eyebrow.mb', 'Game modes'), h('div.tiles',
      tile('C', 'Career', 'Rookie to Motorsport Legend. Contracts, sponsors, rivals, development.', () => { D().active = 'career'; save(); App.go(D().career ? 'home' : 'career'); }),
      tile('WC', 'Championship', 'Race a full 2026 season as any real driver.', () => modes.championship()),
      tile('GP', 'Grand Prix', 'One race weekend at any circuit with any team and driver.', () => modes.grandPrix()),
      tile('TT', 'Time Trial', 'Hot laps against your ghost and medal times.', () => modes.timeTrial()),
      tile('CR', 'Custom Race', 'Laps, weather, difficulty, grid slot, field size.', () => modes.custom()),
      tile('P', 'Practice', 'Learn circuits and setups without pressure.', () => modes.practice()))));
    // how to play
    const I = APEX.Input, k = (a) => I.binds[a].map((c) => I.keyName(c)).join(' / ');
    root.appendChild(h('div.grid.g2',
      h('div.card', h('h3', 'How to drive'), h('div.keyhelp', [['Throttle / brake (hold brake when stopped to reverse)', `${k('accel')} · ${k('brake')}`], ['Steer', `${k('left')} · ${k('right')}`], ['Boost (and Overtake Mode energy)', k('boost')], ['Straight Mode — active aero on marked straights', k('aero')], ['Box this lap / return to the garage', k('pit')], ['Choose the next tyre', k('tyre')], ['Camera · racing line · reset car', `${k('camera')} · ${k('line')} · ${k('reset')}`], ['Pause, strategy and assists', k('pause')]].map(([a, b]) => h('div', h('span', a), h('b', b)))),
        h('p.muted.mt', 'Brake in a straight line, ease on the throttle on exit, and keep the tyres in their temperature window. Assists (traction control, ABS, steering assist, racing line) can be changed in Settings.')),
      h('div.card', h('h3', 'The 2026 rules in 30 seconds'), h('ul',
        h('li', 'DRS is gone. Every car opens its wings in Straight Mode on the blue-marked straights (press ', k('aero'), ').'),
        h('li', 'Within 1.0 s of the car ahead at the yellow detection line → Overtake Mode: extra electrical energy for the next lap, deployed with Boost.'),
        h('li', 'The battery (ERS) harvests under braking and deploys up to 350 kW — run it flat and you will be a sitting duck.'),
        h('li', 'Qualifying: 22 cars, six eliminated in Q1 and Q2, top ten fight for pole in Q3.'),
        h('li', 'Dry races of 8+ laps need two different dry compounds. Points 25-18-15-12-10-8-6-4-2-1; sprints 8 to 1.')))));
    root.appendChild(h('p.disclaimer', 'APEX Racing is an unofficial fan-made game. Not affiliated with Formula 1, the FIA or any team. Team and driver names are used descriptively; car liveries, helmets and all artwork are original approximations. Circuit layouts derived from bacinger/f1-circuits (MIT).'));
    return root;
  };
  function tile(icon, title, desc, on) { return h('button.tile', { onclick: on }, h('span.t-icon', icon), h('h3', title), h('p', desc)); }

  /* ======================= MODE SETUP MODALS ======================= */
  const modes = (APEX.Modes = {
    pickDriver(teamId, driverId, onChange) {
      const wrap = h('div.grid.g2');
      const team = App.select('Team', teamId, teamOpts(), (v) => onChange(v, APEX.teamById(v).drivers[0]));
      const drv = App.select('Driver', driverId, APEX.teamById(teamId).drivers.map((id) => [id, APEX.driverById(id).name]), (v) => onChange(teamId, v));
      wrap.append(team, drv);
      return wrap;
    },
    grandPrix() {
      const o = { circuit: 'albert_park', team: 'ferrari', driver: 'leclerc', laps: 5, format: 'quali', weather: 'auto', difficulty: D().settings.difficulty };
      const body = h('div');
      const render = () => {
        body.innerHTML = '';
        const c = APEX.circuitById(o.circuit);
        body.append(h('div.eyebrow', 'Grand Prix'), h('h2', 'Race weekend setup'),
          h('div.grid.g2.mt', h('div', App.select('Circuit', o.circuit, circOpts(true), (v) => { o.circuit = v; o.laps = Math.min(o.laps, APEX.circuitById(v).laps); render(); }),
            this.pickDriver(o.team, o.driver, (t, d) => { o.team = t; o.driver = d; render(); }),
            App.select('Format', o.format, [['quali', 'Qualifying (simulated) + Race'], ['back', 'Start from the back'], ['random', 'Random grid slot']], (v) => { o.format = v; }),
            App.select('Race length', o.laps, [[3, '3 laps'], [5, '5 laps'], [Math.round(c.laps * 0.25), `25% (${Math.round(c.laps * 0.25)} laps)`], [Math.round(c.laps * 0.5), `50% (${Math.round(c.laps * 0.5)} laps)`], [c.laps, `Full (${c.laps} laps)`]], (v) => { o.laps = +v; }),
            App.select('Weather', o.weather, [['auto', 'Realistic forecast'], ['dry', 'Dry'], ['changing', 'Changing conditions'], ['light', 'Light rain'], ['heavy', 'Heavy rain']], (v) => { o.weather = v; }),
            App.select('AI difficulty', o.difficulty, APEX.DIFFICULTY.map((x) => [x.value, `${x.name} (${x.value})`]), (v) => { o.difficulty = +v; })),
          h('div', App.mapCanvas(o.circuit), h('p.muted', c.desc), App.carCanvas(APEX.teamById(o.team), APEX.driverById(o.driver).number, { helmet: APEX.driverById(o.driver).helmet, small: true }))),
          h('div.row.gap.mt', h('button.btn.primary.big', { onclick: () => App.quickRace({ ...o, startPos: o.format === 'quali' ? 'quali' : o.format === 'back' ? 22 : 'random', modeName: 'Grand Prix', subtitle: `${o.laps} laps · Grand Prix` }) }, 'Start ▸'), h('button.btn', { onclick: () => App.closeModals() }, 'Cancel')));
      };
      render();
      App.modal(body, { wide: true });
    },
    custom() {
      const o = { circuit: 'monza', team: 'mclaren', driver: 'norris', laps: 5, weather: 'auto', difficulty: D().settings.difficulty, startPos: 'random', opponents: 21 };
      const body = h('div');
      const render = () => {
        body.innerHTML = '';
        body.append(h('div.eyebrow', 'Custom race'), h('h2', 'Build your race'),
          h('div.grid.g2.mt', h('div', App.select('Circuit', o.circuit, circOpts(true), (v) => { o.circuit = v; render(); }),
            this.pickDriver(o.team, o.driver, (t, d) => { o.team = t; o.driver = d; render(); }),
            h('label.field', h('span', `Laps: ${o.laps}`), h('input', { type: 'range', min: 1, max: APEX.circuitById(o.circuit).laps, value: o.laps, oninput: (e) => { o.laps = +e.target.value; e.target.previousSibling.textContent = `Laps: ${o.laps}`; } })),
            h('label.field', h('span', `Opponents: ${o.opponents}`), h('input', { type: 'range', min: 1, max: 21, value: o.opponents, oninput: (e) => { o.opponents = +e.target.value; e.target.previousSibling.textContent = `Opponents: ${o.opponents}`; } })),
            App.select('Starting position', o.startPos, [['quali', 'From simulated qualifying'], ['random', 'Random'], ...Array.from({ length: 22 }, (_, k) => [k + 1, `P${k + 1}`])], (v) => { o.startPos = v; })),
          h('div', App.select('Weather', o.weather, [['auto', 'Realistic forecast'], ['dry', 'Dry'], ['changing', 'Changing conditions'], ['light', 'Light rain'], ['heavy', 'Heavy rain']], (v) => { o.weather = v; }),
            h('label.field', h('span', `AI difficulty: ${o.difficulty}`), h('input', { type: 'range', min: 0, max: 110, value: o.difficulty, oninput: (e) => { o.difficulty = +e.target.value; e.target.previousSibling.textContent = `AI difficulty: ${o.difficulty}`; } })),
            App.mapCanvas(o.circuit))),
          h('div.row.gap.mt', h('button.btn.primary.big', { onclick: () => App.quickRace({ ...o, modeName: 'Custom Race', subtitle: `${o.laps} laps · Custom Race` }) }, 'Start ▸'), h('button.btn', { onclick: () => App.closeModals() }, 'Cancel')));
      };
      render();
      App.modal(body, { wide: true });
    },
    timeTrial(preset) {
      const o = { circuit: (preset && preset.circuit) || 'suzuka', team: 'mercedes', driver: 'russell' };
      const body = h('div');
      const render = () => {
        body.innerHTML = '';
        const rec = D().records.laps[o.circuit];
        const gold = APEX.Progress.targetTime(o.circuit, 1.0), silver = gold * 1.015, bronze = gold * 1.03;
        body.append(h('div.eyebrow', 'Time Trial'), h('h2', 'Chase the perfect lap'),
          h('div.grid.g2.mt', h('div', App.select('Circuit', o.circuit, circOpts(true), (v) => { o.circuit = v; render(); }), this.pickDriver(o.team, o.driver, (t, d) => { o.team = t; o.driver = d; render(); }),
            h('dl.kv', h('dt', 'Personal best'), h('dd.num', rec ? U.fmtLap(rec.time) : '—'), h('dt.gold', 'Gold'), h('dd.num', U.fmtLap(gold)), h('dt', 'Silver'), h('dd.num', U.fmtLap(silver)), h('dt', 'Bronze'), h('dd.num', U.fmtLap(bronze))),
            h('p.muted.mt', 'Flying start, fresh Softs, full battery. Your best lap is saved as a ghost you race against.')),
          h('div', App.mapCanvas(o.circuit))),
          h('div.row.gap.mt', h('button.btn.primary.big', { onclick: () => { App.timeTrial(o); } }, 'Start ▸'), h('button.btn', { onclick: () => App.closeModals() }, 'Cancel')));
      };
      render();
      App.modal(body, { wide: true });
    },
    practice() {
      const o = { circuit: 'silverstone', team: 'williams', driver: 'sainz', minutes: 20, traffic: true, weather: 'dry' };
      const body = h('div');
      const render = () => {
        body.innerHTML = '';
        body.append(h('div.eyebrow', 'Practice'), h('h2', 'Free running'),
          h('div.grid.g2.mt', h('div', App.select('Circuit', o.circuit, circOpts(true), (v) => { o.circuit = v; render(); }), this.pickDriver(o.team, o.driver, (t, d) => { o.team = t; o.driver = d; render(); }),
            App.select('Session length', o.minutes, [[10, '10 minutes'], [20, '20 minutes'], [45, '45 minutes'], [90, '90 minutes']], (v) => { o.minutes = +v; }),
            App.select('Traffic', o.traffic ? 1 : 0, [[1, 'Other cars on track'], [0, 'Empty track']], (v) => { o.traffic = v === '1'; }),
            App.select('Conditions', o.weather, [['dry', 'Dry'], ['light', 'Light rain'], ['heavy', 'Heavy rain'], ['changing', 'Changing']], (v) => { o.weather = v; })),
          h('div', App.mapCanvas(o.circuit), h('p.muted', APEX.circuitById(o.circuit).desc))),
          h('div.row.gap.mt', h('button.btn.primary.big', { onclick: () => App.practiceMode(o) }, 'Go to the garage ▸'), h('button.btn', { onclick: () => App.closeModals() }, 'Cancel')));
      };
      render();
      App.modal(body, { wide: true });
    },
    championship() {
      const d = D();
      if (d.champ) {
        const m = App.modal(h('div', h('h2', 'Championship mode'), h('p.muted', `You have a ${d.champ.season.year} championship in progress as ${APEX.Season.driver(d.champ.season, d.champ.season.playerId).name}.`),
          h('div.row.gap.mt', h('button.btn.primary', { onclick: () => { d.active = 'champ'; save(); m.close(); App.go('home'); } }, 'Continue'), h('button.btn.danger', { onclick: () => { m.close(); App.confirm('Start over?', 'This deletes the championship save.', 'Delete', () => { d.champ = null; if (d.active === 'champ') d.active = 'career'; save(); modes.championship(); }); } }, 'New championship'))));
        return;
      }
      const o = { team: 'red_bull', driver: 'max_verstappen' };
      const body = h('div');
      const render = () => {
        body.innerHTML = '';
        const drv = APEX.driverById(o.driver);
        body.append(h('div.eyebrow', 'Championship mode'), h('h2', 'Race the 2026 season'),
          h('p.muted', 'Take the place of a real driver for all 23 rounds of the 2026 calendar, including the six sprint weekends.'),
          h('div.grid.g2.mt', h('div', this.pickDriver(o.team, o.driver, (t, dd) => { o.team = t; o.driver = dd; render(); }), driverProfile(drv)),
            h('div', App.carCanvas(APEX.teamById(o.team), drv.number, { helmet: drv.helmet }))),
          h('div.row.gap.mt', h('button.btn.primary.big', { onclick: () => {
            const season = APEX.Season.create({ mode: 'champ', teamId: o.team, playerId: o.driver });
            d.champ = { season, created: Date.now() };
            d.active = 'champ'; save(); App.closeModals(); App.go('home');
          } }, 'Start championship ▸'), h('button.btn', { onclick: () => App.closeModals() }, 'Cancel')));
      };
      render();
      App.modal(body, { wide: true });
    },
  });

  function driverProfile(d) {
    const real = APEX.REAL2026.drivers[d.id];
    return h('div.card.flat.mt', h('div.row.gap', App.helmetCanvas(d.helmet), h('div', h('h3', d.name), h('div.muted', `${d.nat} · #${d.number} · ${d.style}`), h('p', d.bio))),
      h('div.stats-row.mt', h('div.stat', h('span.eyebrow', 'Titles'), h('span.v', String(d.titles || 0))), h('div.stat', h('span.eyebrow', 'GP wins (to 2025)'), h('span.v', String(d.wins || 0))), real ? h('div.stat', h('span.eyebrow', 'Real 2026'), h('span.v', `P${real.pos}`), h('span.muted', `${real.pts} pts · ${real.wins} wins`)) : null),
      ratings(d.r));
  }
  function ratings(r) {
    const L = { pace: 'Pace', quali: 'Qualifying', race: 'Racecraft', aggr: 'Aggression', cons: 'Consistency', def: 'Defending', tyre: 'Tyre management', wet: 'Wet weather' };
    return h('div.mt', Object.keys(L).map((k) => h('div.row.gap', { style: { margin: '3px 0' } }, h('span', { style: { width: '130px', fontSize: '.82rem' } }, L[k]), h('div.grow', App.bar(r[k], 100, k === 'aggr' ? 'yellow' : '')), h('span.num', { style: { width: '28px', textAlign: 'right', fontSize: '.78rem' } }, String(Math.round(r[k]))))));
  }
  APEX.UI = { driverProfile, ratings };

  /* ======================= CAREER ======================= */
  S.career = function () {
    const d = D();
    if (!d.career) return careerWizard();
    d.active = 'career';
    const c = d.career, s = c.season, p = c.profile;
    const team = APEX.teamById(s.playerTeam);
    const tiers = APEX.Career.TIERS;
    const cur = tiers.findIndex((t) => t.id === c.tier);
    const k = c.contract;
    const st = c.stats;
    const rival = c.rivalId ? APEX.Season.driver(s, c.rivalId) : null;
    const h2h = rival && s.h2h[c.rivalId] ? s.h2h[c.rivalId] : null;
    const rivalsSorted = Object.entries(s.rivals).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return h('div.col.gap-l',
      h('section.hero', h('div.hero-grid',
        h('div.col.gap', h('div.row.gap', App.avatar(p), App.helmetCanvas(p.helmet), h('div', h('div.eyebrow', tiers[cur].name), h('h1', p.first + ' ' + p.last), h('div.muted', `${p.nat} · #${p.number} · ${APEX.Career.STYLES[p.style].name} style`))),
          h('div.ladder.mt', tiers.map((t, i) => h('div', { class: i < cur ? 'done' : i === cur ? 'cur' : '' }, t.name))),
          h('div.stats-row.mt', h('div.stat', h('span.eyebrow', 'Reputation'), h('span.v', String(Math.round(c.rep))), App.bar(c.rep)), h('div.stat', h('span.eyebrow', 'Bank'), h('span.v', U.money(c.money))), h('div.stat', h('span.eyebrow', 'Fans'), h('span.v', c.fans.toLocaleString())), h('div.stat', h('span.eyebrow', 'Team morale'), h('span.v', String(Math.round(c.morale))), App.bar(c.morale, 100, 'green')))),
        h('div', App.carCanvas(team, p.number, { helmet: p.helmet, tcamYellow: s.lineup[team.id].indexOf('player') === 1 }),
          h('div.stats-row', [['Starts', st.starts], ['Wins', st.wins], ['Podiums', st.podiums], ['Poles', st.poles], ['Points', st.points], ['Titles', st.titles]].map(([a, b]) => h('div.stat', h('span.eyebrow', a), h('span.v', String(b)))))))),
      h('div.grid.g3',
        h('div.card.accent', h('div.eyebrow', 'Contract'), h('h3', team.full),
          h('dl.kv', h('dt', 'Salary'), h('dd', U.money(k.salary) + ' / season'), h('dt', 'Years left'), h('dd', String(k.years)), h('dt', 'Status'), h('dd', { lead: 'Number-one driver', equal: 'Equal status', second: 'Number-two driver' }[k.status]), h('dt', 'Bonuses'), h('dd', `${U.money(k.bonusPoint)}/pt · ${U.money(k.bonusPodium)} podium · ${U.money(k.bonusWin)} win`)),
          h('div.eyebrow.mt', 'Team targets'), h('ul', (k.targets || []).map((t) => h('li', t.desc))),
          h('p.muted', `Team expectation: ${APEX.TEAM_EXPECT[team.tier].label}.`),
          c.pendingMove ? h('p.gold', `Signed for ${APEX.teamById(c.pendingMove.teamId).name} next season.`) : null),
        h('div.card', h('div.eyebrow', 'Personal sponsors'), c.sponsors.length ? c.sponsors.map((sp) => h('div.offer', h('div.sw', { style: { background: sp.color } }), h('div', h('b', sp.name), h('div.muted', `${U.money(sp.perRace)}/race · ${U.money(sp.bonus)} when: ${sp.objective.desc}`), h('div.faint', `${sp.left} races left`)), null)) : h('p.muted', 'No personal sponsors yet.'),
          h('div.eyebrow.mt', `Offers (${c.sponsors.length}/3 slots used)`),
          c.sponsorOffers.map((o, i) => h('div.offer', h('div.sw', { style: { background: o.color } }), h('div', h('b', o.name), h('div.muted', `${U.money(o.perRace)}/race + ${U.money(o.bonus)} bonus — ${o.objective.desc}`), h('div.faint', `${o.races} races · requires reputation ${o.minRep}`)),
            h('button.btn.small' + (c.rep >= o.minRep && c.sponsors.length < 3 ? '.primary' : ''), { disabled: c.rep < o.minRep || c.sponsors.length >= 3, onclick: () => { APEX.Career.signSponsor(c, i); save(); App.refresh(); App.toast(`${o.name} signed!`); } }, 'Sign')))),
        h('div.card', h('div.eyebrow', 'Rivalries'), rival ? h('div', h('h3', `${rival.name}`), h('p.muted', `Your declared rival · head-to-head ${h2h ? h2h.ahead + '–' + h2h.behind : '0–0'} this season`), h('p', 'Beat them on track for bonus reputation; they race you harder in return.')) : h('p.muted', 'No rival yet. Rivalries form through close battles and contact.'),
          h('table.tbl.mt', h('tbody', rivalsSorted.map(([id, v]) => { const dd = APEX.Season.driver(s, id); return h('tr', h('td', dd.name), h('td', { style: { width: '45%' } }, App.bar(v, 60, 'yellow'))); }))))),
      h('div.grid.g2',
        h('div.card', h('h3', 'Season history'), c.seasonHistory.length ? h('table.tbl', h('thead', h('tr', h('th', 'Year'), h('th', 'Team'), h('th.num', 'Pos'), h('th.num', 'Pts'), h('th.num', 'Wins'), h('th', 'Champion'))), h('tbody', c.seasonHistory.map((x) => h('tr', h('td', String(x.year)), h('td', APEX.teamById(x.team).name), h('td.num', 'P' + x.pos), h('td.num', String(x.pts)), h('td.num', String(x.wins)), h('td', x.championName))))) : h('p.muted', 'Your first season is under way.')),
        h('div.card', h('h3', 'Paddock news'), h('div.news', c.news.slice(0, 10).map((n) => h('div.news-item.' + n.kind, h('b', n.title), h('span', n.body)))))),
      h('div.row.gap', h('button.btn.danger', { onclick: () => App.confirm('Retire from your career?', 'This permanently deletes your career save.', 'Delete career', () => { APEX.Save.reset('career'); App.go('career'); }) }, 'Delete career')));
  };

  function careerWizard() {
    const p = { first: '', last: '', nat: 'British', cc: 'GBR', number: 7, style: 'balanced', helmet: { c1: '#e10600', c2: '#ffffff', c3: '#111111', design: 'chevron' }, avatar: { c1: '#e10600', c2: '#15151e' } };
    const taken = new Set(APEX.DRIVERS.map((d) => d.number));
    let step = 1;
    const root = h('div.col.gap-l');
    const render = () => {
      root.innerHTML = '';
      root.appendChild(h('div', h('div.eyebrow', `New career · step ${step} of 3`), h('h1', step === 1 ? 'Create your driver' : step === 2 ? 'Helmet & identity' : 'Choose your first seat')));
      if (step === 1) {
        const nums = Array.from({ length: 98 }, (_, i) => i + 2).filter((n) => !taken.has(n));
        if (taken.has(p.number)) p.number = nums[0];
        root.appendChild(h('div.grid.g2', h('div.card',
          h('label.field', h('span', 'First name'), h('input', { value: p.first, maxlength: 18, oninput: (e) => { p.first = e.target.value.trim(); } })),
          h('label.field', h('span', 'Last name'), h('input', { value: p.last, maxlength: 20, oninput: (e) => { p.last = e.target.value.trim(); } })),
          App.select('Nationality', p.nat, APEX.NATIONS.map(([n]) => [n, n]), (v) => { p.nat = v; p.cc = APEX.NATIONS.find((x) => x[0] === v)[1]; }),
          App.select('Racing number', p.number, nums.map((n) => [n, '#' + n]), (v) => { p.number = +v; })),
          h('div.card', h('div.eyebrow', 'Preferred driving style'), Object.entries(APEX.Career.STYLES).map(([id, st]) => h('label.offer', { style: { cursor: 'pointer' } }, h('input', { type: 'radio', name: 'style', checked: p.style === id, onchange: () => { p.style = id; } }), h('div', h('b', st.name), h('div.muted', st.desc)), null)),
            h('p.muted.mt', 'You enter Formula 1 as a highly rated graduate from the feeder series. Three teams have a seat available for 2026 — earn your reputation from there.'))));
        root.appendChild(h('div.row.gap', h('button.btn.primary.big', { onclick: () => { if (!p.first || !p.last) { App.toast('Enter your name first.'); return; } step = 2; render(); } }, 'Next ▸')));
      } else if (step === 2) {
        const prev = h('div.row.gap');
        const draw = () => { prev.innerHTML = ''; prev.append(App.avatar(p), App.helmetCanvas(p.helmet)); };
        draw();
        const col = (label, key, obj) => h('label.field', h('span', label), h('input', { type: 'color', value: obj[key], oninput: (e) => { obj[key] = e.target.value; draw(); } }));
        root.appendChild(h('div.grid.g2', h('div.card', h('div.eyebrow', 'Helmet design'),
          h('div.seg', ['stripe', 'split', 'ring', 'chevron', 'dots'].map((dz) => h('button' + (p.helmet.design === dz ? '.on' : ''), { onclick: (e) => { p.helmet.design = dz; U.$$('button', e.target.parentNode).forEach((b) => b.classList.toggle('on', b === e.target)); draw(); } }, dz))),
          h('div.row.gap', col('Main', 'c1', p.helmet), col('Second', 'c2', p.helmet), col('Detail', 'c3', p.helmet)),
          h('div.eyebrow.mt', 'Avatar colours'), h('div.row.gap', col('Primary', 'c1', p.avatar), col('Secondary', 'c2', p.avatar))),
          h('div.card', h('div.eyebrow', 'Preview'), prev, h('p.muted.mt', `${p.first} ${p.last} · ${p.nat} · #${p.number}`))));
        root.appendChild(h('div.row.gap', h('button.btn', { onclick: () => { step = 1; render(); } }, '◂ Back'), h('button.btn.primary.big', { onclick: () => { step = 3; render(); } }, 'Next ▸')));
      } else {
        p.name = `${p.first} ${p.last}`;
        p.code = (p.last.replace(/[^A-Za-z]/g, '').slice(0, 3) || 'YOU').toUpperCase().padEnd(3, 'X');
        const offers = APEX.Career.initialOffers(p);
        root.appendChild(h('div.grid.g3', offers.map((o) => {
          const t = APEX.teamById(o.teamId);
          const rep = APEX.driverById(o.replace);
          return h('div.card', h('div.eyebrow', `${t.engine} power · ${t.base}`), h('h2', t.full), App.carCanvas(t, p.number, { helmet: p.helmet, small: true }),
            h('dl.kv', h('dt', 'Contract'), h('dd', `${o.years} year · ${U.money(o.salary)}`), h('dt', 'Status'), h('dd', { lead: 'Number one', equal: 'Equal', second: 'Number two' }[o.status]), h('dt', 'Teammate'), h('dd', APEX.driverById(t.drivers.find((x) => x !== o.replace)).name), h('dt', 'Replaces'), h('dd', rep ? rep.name : '—'), h('dt', 'Expectation'), h('dd', APEX.TEAM_EXPECT[t.tier].label)),
            h('div.eyebrow.mt', 'Car rating'), App.bar(APEX.teamRating(t.perf) - 60, 40),
            h('button.btn.primary.mt', { style: { width: '100%' }, onclick: () => { const c = APEX.Career.create(p, o); D().career = c; D().active = 'career'; save(); App.toast(`Welcome to ${t.name}!`); App.go('home'); } }, `Sign with ${t.name}`));
        })));
        root.appendChild(h('div.row.gap', h('button.btn', { onclick: () => { step = 2; render(); } }, '◂ Back')));
      }
    };
    render();
    return root;
  }

  /* ======================= RACE WEEKEND ======================= */
  S.weekend = function () {
    const c = App.ctx();
    if (!c) return noSeason('race weekend');
    const s = c.season;
    const ev = APEX.Season.currentEvent(s);
    if (!ev) return h('div.card', h('h2', `${s.year} season complete`), h('p.muted', 'All rounds have been raced.'), h('div.row.gap.mt', c.kind === 'career' ? h('button.btn.primary', { onclick: () => App.go('market') }, 'Driver market ▸') : h('button.btn.primary', { onclick: () => App.nextSeason() }, `Start ${s.year + 1} ▸`), h('button.btn', { onclick: () => App.go('championship') }, 'Final standings')));
    const settings = D().settings;
    const wk = APEX.Weekend.ensure(s, settings);
    const circ = APEX.circuitById(ev.circuit);
    const tr = APEX.getTrack(ev.circuit);
    const next = APEX.Weekend.nextStep(wk);
    const real = APEX.REAL2026.rounds.find((r) => r.circuitId === ev.circuit);
    const laps = APEX.Weekend.lapsFor(circ, settings, false);
    const steps = wk.steps.map((st, i) => {
      const isNext = next && st.id === next.id;
      let res = null;
      if (st.status === 'done') {
        if (st.kind === 'practice' && st.result) { const me = st.result.find((r) => r.id === s.playerId); res = `Best: ${me && me.best ? U.fmtLap(me.best) + ' · P' + me.pos : '—'}${st.programmeDone ? ' · programme ✓' : ''}`; }
        if (st.kind === 'quali' && st.result) res = `Grid: P${st.result.indexOf(s.playerId) + 1} · pole ${APEX.Season.driver(s, st.result[0]).code}`;
        if (st.kind === 'race' && st.sprint && wk.sprintRes) { const me = wk.sprintRes.rows.find((r) => r.id === s.playerId); res = me ? (me.dnf ? 'DNF' : `P${me.pos} · ${me.points} pts`) : ''; }
      }
      const qInfo = st.kind === 'quali' && wk.qState && wk.qState.step === st.id ? ` · in progress (${(st.sprint ? 'SQ' : 'Q') + (wk.qState.seg + 1)} next)` : '';
      return h('div.step' + (st.status === 'done' ? '.done' : isNext ? '.next' : ''),
        h('span.n', String(i + 1)),
        h('div', h('b', st.name), h('div.muted', res || (st.kind === 'race' ? `${APEX.Weekend.lapsFor(circ, settings, st.sprint)} laps${st.sprint ? ' · sprint points 8-7-6-5-4-3-2-1' : ' · points 25-18-15-12-10-8-6-4-2-1'}` : st.kind === 'quali' ? `Three segments, six cars out in each of the first two${qInfo}` : `${settings.practiceMins} min · ${(APEX.Weekend.programmes[st.id] || APEX.Weekend.programmes.fp1).desc}`))),
        st.status === 'done' ? h('span.pill.green', 'Done') : isNext ? h('div.row.gap', h('button.btn.primary', { onclick: () => App.playStep(st.id) }, 'Drive ▸'), h('button.btn.small', { onclick: () => App.playStep(st.id, true) }, 'Simulate')) : h('span.pill', 'Locked'));
    });
    return h('div.col.gap-l',
      h('section.hero', h('div.hero-grid',
        h('div.col.gap', h('div.eyebrow', `Round ${ev.round} of ${s.calendar.length} · ${ev.date}${ev.sprint ? ' · Sprint weekend' : ''}`), h('h1', circ.gp), h('div.muted', `${circ.name} · ${circ.country}${circ.gpNote ? ' · ' + circ.gpNote : ''}`), h('p', circ.desc),
          h('div.stats-row.mt',
            h('div.stat', h('span.eyebrow', 'Length'), h('span.v', (tr.L / 1000).toFixed(3)), h('span.muted', 'km')),
            h('div.stat', h('span.eyebrow', 'Race'), h('span.v', String(laps)), h('span.muted', `of ${circ.laps} laps`)),
            h('div.stat', h('span.eyebrow', 'Downforce'), h('span.v', '●'.repeat(circ.df) + '○'.repeat(5 - circ.df))),
            h('div.stat', h('span.eyebrow', 'Tyre stress'), h('span.v', '●'.repeat(circ.abr) + '○'.repeat(5 - circ.abr))),
            h('div.stat', h('span.eyebrow', 'Rain risk'), h('span.v', Math.round(circ.rain * 100) + '%'), h('span.muted', `${circ.temp}°C · ${circ.night ? 'night' : 'day'}`)),
            h('div.stat', h('span.eyebrow', 'Pit limit'), h('span.v', String(circ.pit)), h('span.muted', 'km/h'))),
          real && real.winner ? h('p.muted.mt', `Real 2026 race: won by ${APEX.driverById(real.winner) ? APEX.driverById(real.winner).name : real.winner}${real.fastestLap ? ` · fastest lap ${real.fastestLap.time} (${APEX.driverById(real.fastestLap.driver) ? APEX.driverById(real.fastestLap.driver).code : ''})` : ''}`) : null),
        h('div', App.mapCanvas(ev.circuit)))),
      h('div.grid.g-main',
        h('div.card', h('div.card-head', h('h2', 'Weekend schedule'), h('button.btn.small', { onclick: () => App.go('garage') }, 'Car setup')), h('div.steps', steps),
          h('p.muted.mt', 'Tip: practice programmes improve your car confidence for the whole weekend. Qualifying is played segment by segment — survive Q1 and Q2 to fight for pole.')),
        h('div.col.gap', weekendSide(c, wk, circ))));
  };
  function weekendSide(c, wk, circ) {
    const s = c.season;
    const settings = D().settings;
    const out = [];
    const team = APEX.teamById(s.playerTeam);
    const tips = [];
    if (circ.df >= 4) tips.push('High-downforce circuit: add front and rear wing.');
    if (circ.df <= 2) tips.push('Low-drag circuit: trim the wings for top speed.');
    if (circ.abr >= 4) tips.push('Abrasive surface: expect two-stop races; mind tyre temperatures.');
    if (circ.rain >= 0.35) tips.push('Unsettled weather is common here — keep intermediates in mind.');
    if (circ.night) tips.push('Night race under floodlights.');
    if (circ.rho < 1) tips.push('High altitude: thin air cuts drag and downforce.');
    out.push(h('div.card', h('h3', 'Engineer briefing'), h('ul', tips.map((t) => h('li', t))), h('p.muted', `Race distance: ${APEX.Weekend.lapsFor(circ, settings, false)} laps (${settings.raceLength}). Change in Settings.`)));
    out.push(h('div.card', h('h3', `${team.name} line-up`), s.lineup[team.id].map((id) => { const d = APEX.Season.driver(s, id); return h('div.row.gap', { style: { margin: '6px 0' } }, App.driverCell(d, team), id === s.playerId ? h('span.pill.red', 'You') : null); })));
    if (c.career && c.career.rivalId) { const rv = APEX.Season.driver(s, c.career.rivalId); out.push(h('div.card', h('div.eyebrow.red', 'Rival challenge'), h('h3', `Beat ${rv.name}`), h('p.muted', 'Finish ahead of your rival this weekend for bonus reputation.'))); }
    return out;
  }
  function noSeason(what) {
    return h('div.card', h('h2', 'No active season'), h('p.muted', `Start a Career or a Championship to use the ${what}.`), h('div.row.gap.mt', h('button.btn.primary', { onclick: () => App.go('career') }, 'Start career'), h('button.btn', { onclick: () => modes.championship() }, 'Championship mode')));
  }

  /* ======================= CHAMPIONSHIP ======================= */
  S.championship = function () {
    const c = App.ctx();
    if (!c) return realSeasonView();
    const s = c.season;
    const st = APEX.Season.standings(s);
    const odds = APEX.Season.titleOdds(s);
    const left = APEX.Season.pointsLeft(s);
    const me = st.drivers.find((d) => d.id === s.playerId);
    const leader = st.drivers[0];
    const mateId = s.lineup[s.playerTeam].find((id) => id !== s.playerId);
    const mate = st.drivers.find((d) => d.id === mateId);
    const remaining = s.calendar.length - s.round;
    const drivers = h('div.table-wrap', h('table.tbl', h('thead', h('tr', h('th', 'Pos'), h('th', 'Driver'), h('th.num', 'Pts'), h('th.num', 'Gap'), h('th.num', 'Wins'), h('th.num', 'Pod'), h('th.num', 'Poles'), h('th', 'Form'), h('th.num', 'Title'))),
      h('tbody', st.drivers.map((d) => {
        const drv = APEX.Season.driver(s, d.id), t = APEX.teamById(d.team || APEX.Season.teamOf(s, d.id));
        const o = odds.find((x) => x.id === d.id);
        return h('tr', { class: d.id === s.playerId ? 'me' : c.career && c.career.rivalId === d.id ? 'rival' : '' }, h('td.pos' + (d.pos <= 3 ? '.p' + d.pos : ''), String(d.pos)), h('td', App.driverCell(drv, t)), h('td.num', String(d.pts)), h('td.num', d.pos === 1 ? '' : '−' + (leader.pts - d.pts)), h('td.num', String(d.wins)), h('td.num', String(d.podiums)), h('td.num', String(d.poles)), h('td', App.formCells(d.form)), h('td.num', o && o.p > 0 ? Math.round(o.p * 100) + '%' : o && !o.alive ? '—' : '<1%'));
      }))));
    const teams = h('table.tbl', h('thead', h('tr', h('th', 'Pos'), h('th', 'Team'), h('th.num', 'Pts'), h('th.num', 'Wins'))), h('tbody', st.teams.map((t) => { const tm = APEX.teamById(t.id); return h('tr', { class: t.id === s.playerTeam ? 'me' : '' }, h('td.pos', String(t.pos)), h('td', h('span.tbar', { style: { background: tm.colour } }), tm.name), h('td.num', String(t.pts)), h('td.num', String(t.wins))); })));
    const cal = h('table.tbl', h('thead', h('tr', h('th', 'Rd'), h('th', 'Grand Prix'), h('th', 'Winner'), h('th', 'You'))), h('tbody', s.calendar.map((e, k) => {
      const r = s.results[k]; const circ = APEX.circuitById(e.circuit);
      const mine = r ? r.race.find((x) => x.id === s.playerId) : null;
      return h('tr', { class: k === s.round ? 'me' : '' }, h('td', String(e.round)), h('td', circ.short + (e.sprint ? ' · S' : '')), h('td', r ? APEX.Season.driver(s, r.race[0].id).code : k === s.round ? 'next' : ''), h('td.pos', mine ? (mine.dnf ? 'DNF' : 'P' + mine.pos) : ''));
    })));
    let scenario = '';
    if (me && remaining) {
      const gap = leader.pts - me.pts;
      scenario = me.pos === 1 ? `You lead by ${me.pts - st.drivers[1].pts} points with ${left} still available.` : gap > left ? 'Mathematically out of the title fight.' : `${gap} points behind the leader with ${left} still available — ${Math.ceil(gap / 25)} win${Math.ceil(gap / 25) > 1 ? 's' : ''}' worth.`;
      if (me.pos === 1 && me.pts - st.drivers[1].pts > left) scenario = 'You have clinched the World Championship!';
    } else if (me) scenario = me.pos === 1 ? 'World Champion!' : `Season complete — P${me.pos}.`;
    return h('div.col.gap-l',
      h('div.row.between', h('div', h('div.eyebrow', `${s.year} FIA Formula One World Championship`), h('h1', 'Championship')), h('div.row.gap', h('span.pill', `${s.round}/${s.calendar.length} rounds`), h('span.pill', `${remaining} remaining`))),
      me ? h('div.stats-row', h('div.stat', h('span.eyebrow', 'Your position'), h('span.v', 'P' + me.pos), h('span.muted', `${me.pts} pts`)), h('div.stat', h('span.eyebrow', 'Gap to leader'), h('span.v', me.pos === 1 ? 'LEADER' : '−' + (leader.pts - me.pts))), mate ? h('div.stat', h('span.eyebrow', 'Vs teammate'), h('span.v', (me.pts - mate.pts >= 0 ? '+' : '') + (me.pts - mate.pts)), h('span.muted', APEX.Season.driver(s, mateId).name)) : null, h('div.stat', h('span.eyebrow', 'Points available'), h('span.v', String(left))), h('div.stat', h('span.eyebrow', 'Title chance'), h('span.v', Math.round(((odds.find((o) => o.id === s.playerId) || {}).p || 0) * 100) + '%'))) : null,
      scenario ? h('div.card.accent', h('b', scenario)) : null,
      h('div.grid.g-main', h('div.card', h('h2', "Drivers' Championship"), drivers), h('div.col.gap', h('div.card', h('h2', "Constructors'"), teams), h('div.card', h('h2', 'Calendar'), cal))),
      c.kind === 'champ' && !remaining ? h('button.btn.primary', { onclick: () => App.nextSeason() }, `Start the ${s.year + 1} season ▸`) : null,
      h('div.card', h('h3', 'Hall of champions'), (D().records.seasons || []).length ? h('table.tbl', h('tbody', D().records.seasons.map((x) => h('tr', h('td', String(x.year)), h('td', x.mode), h('td', x.champion), h('td', APEX.teamById(x.team).name), h('td', x.playerPos ? 'You: P' + x.playerPos : ''))))) : h('p.muted', 'Completed seasons are archived here.')),
      realSeasonView(true));
  };
  function realSeasonView(compact) {
    const R = APEX.REAL2026;
    const top = Object.entries(R.drivers).filter(([, d]) => d.pos <= 22).sort((a, b) => a[1].pos - b[1].pos);
    return h('div.card', h('div.eyebrow', 'Reference'), h('h2', 'The real 2026 season'), h('p.muted', `Final standings as raced (data to ${R.updated}). Your seasons are alternate histories that start from this grid.`),
      h('div.grid.g2', h('div.table-wrap', h('table.tbl', h('thead', h('tr', h('th', 'Pos'), h('th', 'Driver'), h('th.num', 'Pts'), h('th.num', 'Wins'), h('th.num', 'Poles'))), h('tbody', top.slice(0, compact ? 10 : 22).map(([id, d]) => { const drv = APEX.driverById(id); return h('tr', h('td.pos', String(d.pos)), h('td', drv ? drv.name : id), h('td.num', String(d.pts)), h('td.num', String(d.wins)), h('td.num', String(d.poles))); })))),
        h('div.table-wrap', h('table.tbl', h('thead', h('tr', h('th', 'Pos'), h('th', 'Constructor'), h('th.num', 'Pts'), h('th.num', 'Wins'))), h('tbody', R.constructors.map((t) => h('tr', h('td.pos', String(t.pos)), h('td', h('span.tbar', { style: { background: APEX.teamById(t.id).colour } }), APEX.teamById(t.id).name), h('td.num', String(t.pts)), h('td.num', String(t.wins)))))))));
  }

  /* ======================= GARAGE ======================= */
  S.garage = function () {
    const c = App.ctx();
    if (!c) return noSeason('garage');
    const s = c.season;
    const team = APEX.teamById(s.playerTeam);
    const ev = APEX.Season.currentEvent(s) || s.calendar[s.calendar.length - 1];
    const circuitId = ev.circuit;
    const circ = APEX.circuitById(circuitId);
    const setup = Object.assign({}, APEX.DEFAULT_SETUP, s.setups[circuitId] || {});
    const perf = s.teamPerf[team.id], up = s.upgrades[team.id];
    const result = h('div.stats-row');
    const evaluate = () => {
      const tr = APEX.getTrack(circuitId);
      const sp = APEX.buildSpec(perf, up, setup, circ);
      const p = tr.profile(sp.profileSpec(0.985, 'setup' + JSON.stringify(setup)));
      const base = tr.profile(APEX.buildSpec(perf, up, APEX.DEFAULT_SETUP, circ).profileSpec(0.985, 'setupbase'));
      let vmax = 0; for (const v of p.v) vmax = Math.max(vmax, v);
      const bal = (sp.claF / (sp.claF + sp.claR)) * 100;
      result.innerHTML = '';
      result.append(
        h('div.stat', h('span.eyebrow', 'Ideal lap (sim)'), h('span.v', U.fmtLap(p.lapTime * 1.06)), h('span.muted', (p.lapTime - base.lapTime >= 0 ? '+' : '') + (p.lapTime - base.lapTime).toFixed(3) + ' vs default')),
        h('div.stat', h('span.eyebrow', 'Top speed'), h('span.v', Math.round(vmax * 3.6) + ''), h('span.muted', 'km/h (Straight Mode)')),
        h('div.stat', h('span.eyebrow', 'Aero balance'), h('span.v', bal.toFixed(1) + '%'), h('span.muted', bal > 47.5 ? 'oversteer' : bal < 44 ? 'understeer' : 'neutral')),
        h('div.stat', h('span.eyebrow', 'Tyre wear'), h('span.v', (sp.wear * 100).toFixed(0) + '%'), h('span.muted', 'relative')),
        h('div.stat', h('span.eyebrow', 'Downforce'), h('span.v', ((sp.claF + sp.claR)).toFixed(2)), h('span.muted', 'ClA m²')),
        h('div.stat', h('span.eyebrow', 'Drag'), h('span.v', sp.cda.toFixed(3)), h('span.muted', 'CdA m²')));
    };
    const sliders = Object.entries(APEX.SETUP_INFO).map(([k, info]) => {
      const val = h('span.num', String(setup[k]));
      return h('div', h('div.slider-row', h('label', info.name), h('input', { type: 'range', min: info.min, max: info.max, value: setup[k], oninput: (e) => { setup[k] = +e.target.value; val.textContent = String(setup[k]); }, onchange: () => { s.setups[circuitId] = { ...setup }; save(); evaluate(); } }), val), h('div.slider-row', h('span'), h('div.hint', h('span', '◂ ' + info.lo), h('span', info.hi + ' ▸')), h('span')));
    });
    const preset = (name, v) => h('button.btn.small', { onclick: () => { Object.assign(setup, v); s.setups[circuitId] = { ...setup }; save(); App.refresh(); } }, name);
    const rec = { fwing: 2 + circ.df * 1.6 | 0, rwing: 1 + circ.df * 1.8 | 0, bias: 57, susp: circ.type === 'street' ? 4 : 6, pressure: circ.abr >= 4 ? 4 : 5, diff: 6 };
    const ctxCareer = c.career;
    const upg = APEX.UPGRADES.map((u) => {
      const lvl = up[u.id] || 0;
      const running = ctxCareer ? ctxCareer.rd.projects.find((p) => p.area === u.id) : null;
      return h('div.offer', h('div.sw', { style: { background: lvl ? 'var(--green)' : 'var(--surface-3)' } }),
        h('div', h('b', `${u.name} · Lv ${lvl}/${APEX.MAX_UPGRADE}`), h('div.muted', u.desc), App.bar(lvl, APEX.MAX_UPGRADE, 'green'), running ? h('div.gold', `In development — ${running.left} race${running.left > 1 ? 's' : ''} left`) : null),
        ctxCareer ? h('button.btn.small', { disabled: !!running || lvl >= APEX.MAX_UPGRADE, onclick: () => { const err = APEX.Career.rdStart(ctxCareer, u.id); if (err) App.toast(err); else { save(); App.toast(`${u.name} project started`); App.refresh(); } } }, `${U.money(APEX.Career.rdCost(ctxCareer, u.id) * 1e6)} · ${u.races} race${u.races > 1 ? 's' : ''}`) : null);
    });
    const root = h('div.col.gap-l',
      h('div.row.between', h('div', h('div.eyebrow', `${team.full} · ${team.chassis} · ${team.engine} power unit`), h('h1', 'Garage')), h('span.pill', `Setup for ${circ.short}`)),
      h('div.card', App.carCanvas(team, APEX.Season.driver(s, s.playerId).number, { helmet: APEX.Season.driver(s, s.playerId).helmet, compound: 'M' })),
      h('div.grid.g2',
        h('div.card', h('div.card-head', h('h2', 'Car setup'), h('div.row.gap', preset('Default', APEX.DEFAULT_SETUP), preset('Recommended', rec), preset('Low drag', { fwing: 2, rwing: 1, susp: 7 }), preset('High downforce', { fwing: 10, rwing: 11, susp: 5 }))),
          sliders, h('div.mt', result), h('p.muted', 'Lap and speed figures come from the same physics model the race uses.')),
        h('div.card', h('div.card-head', h('h2', 'Development'), ctxCareer ? h('span.pill.gold', `R&D budget ${U.money(ctxCareer.rd.budget * 1e6)}`) : null),
          ctxCareer ? h('p.muted', 'Commission upgrades. Each level has a measurable effect on the car physics. Two projects can run at once.') : h('p.muted', 'Car development is managed by your team in Championship mode. Upgrade levels shown below.'),
          upg,
          h('div.eyebrow.mt', 'Team car ratings (all teams develop through the season)'),
          ['aero', 'power', 'mech', 'eff', 'rel', 'pit'].map((k) => h('div.row.gap', { style: { margin: '4px 0' } }, h('span', { style: { width: '120px' } }, { aero: 'Aerodynamics', power: 'Power unit', mech: 'Mechanical grip', eff: 'Drag efficiency', rel: 'Reliability', pit: 'Pit crew' }[k]), h('div.grow', App.bar(perf[k] - 60, 40)), h('span.num', String(Math.round(perf[k]))))))));
    setTimeout(evaluate, 30);
    return root;
  };

  /* ======================= TEAM MANAGEMENT ======================= */
  S.team = function () {
    const c = App.ctx();
    const s = c ? c.season : null;
    const myTeam = s ? s.playerTeam : null;
    const st = s ? APEX.Season.standings(s) : null;
    const cards = APEX.TEAMS.map((t) => {
      const perf = s ? s.teamPerf[t.id] : t.perf;
      const ids = s ? s.lineup[t.id] : t.drivers;
      const ts = st ? st.teams.find((x) => x.id === t.id) : null;
      return h('div.card' + (t.id === myTeam ? '.accent' : ''), h('div.card-head', h('div', h('div.eyebrow', `${t.engine} · ${t.chassis}`), h('h3', t.full)), ts ? h('span.pill', `P${ts.pos} · ${ts.pts} pts`) : null),
        App.carCanvas(t, (s ? APEX.Season.driver(s, ids[0]) : APEX.driverById(ids[0])).number, { small: true, helmet: (s ? APEX.Season.driver(s, ids[0]) : APEX.driverById(ids[0])).helmet }),
        h('dl.kv', h('dt', 'Principal'), h('dd', t.principal), h('dt', 'Base'), h('dd', t.base), h('dt', 'Drivers'), h('dd', ids.map((id) => (s ? APEX.Season.driver(s, id) : APEX.driverById(id)).name).join(' · ')), h('dt', 'Car rating'), h('dd', String(Math.round(APEX.teamRating(perf)))), h('dt', 'Ambition'), h('dd', APEX.TEAM_EXPECT[t.tier].label)),
        h('button.btn.small.mt', { onclick: () => teamDetail(t, s) }, 'Details'));
    });
    let mine = null;
    if (s) {
      const t = APEX.teamById(myTeam);
      const mateId = s.lineup[t.id].find((id) => id !== s.playerId);
      const mate = APEX.Season.driver(s, mateId);
      const me = st.drivers.find((d) => d.id === s.playerId), md = st.drivers.find((d) => d.id === mateId);
      let qa = 0, qb = 0, ra = 0, rb = 0;
      for (const r of s.results) {
        if (!r) continue;
        if (r.quali) { if (r.quali.indexOf(s.playerId) < r.quali.indexOf(mateId)) qa++; else qb++; }
        const a = r.race.find((x) => x.id === s.playerId), b = r.race.find((x) => x.id === mateId);
        if (a && b) { if (!a.dnf && (b.dnf || a.pos < b.pos)) ra++; else if (!b.dnf) rb++; }
      }
      mine = h('div.grid.g2',
        h('div.card.accent', h('div.eyebrow', 'Your team'), h('h2', t.full), h('p.muted', `Team principal ${t.principal} · ${t.base}`),
          c.career ? h('div', h('div.eyebrow.mt', 'Team relationship'), App.bar(c.career.morale, 100, 'green'), h('p.muted', c.career.morale > 70 ? 'The team believes in you.' : c.career.morale > 40 ? 'Solid working relationship.' : 'Tension in the garage — results needed.')) : null,
          h('div.eyebrow.mt', 'Expectations'), h('p', APEX.TEAM_EXPECT[t.tier].label),
          c.career ? h('ul', (c.career.contract.targets || []).map((x) => h('li', x.desc))) : null),
        h('div.card', h('div.eyebrow', 'Teammate battle'), h('h2', `You vs ${mate.name}`),
          h('div.stats-row.mt', h('div.stat', h('span.eyebrow', 'Qualifying'), h('span.v', `${qa}–${qb}`)), h('div.stat', h('span.eyebrow', 'Races'), h('span.v', `${ra}–${rb}`)), h('div.stat', h('span.eyebrow', 'Points'), h('span.v', `${me ? me.pts : 0}–${md ? md.pts : 0}`))),
          APEX.UI.ratings(mate.r)));
    }
    return h('div.col.gap-l', h('div', h('div.eyebrow', '2026 constructors'), h('h1', 'Team Management')), mine, h('div.grid.g3', cards));
  };
  function teamDetail(t, s) {
    const ids = s ? s.lineup[t.id] : t.drivers;
    const real = APEX.REAL2026.constructors.find((x) => x.id === t.id);
    App.modal(h('div', h('div.eyebrow', t.engine + ' power unit'), h('h2', t.full), App.carCanvas(t, (s ? APEX.Season.driver(s, ids[0]) : APEX.driverById(ids[0])).number, { helmet: (s ? APEX.Season.driver(s, ids[0]) : APEX.driverById(ids[0])).helmet }),
      h('div.grid.g2', ids.map((id) => APEX.UI.driverProfile(s ? APEX.Season.driver(s, id) : APEX.driverById(id)))),
      real ? h('p.muted.mt', `Real 2026 result: P${real.pos} in the Constructors' Championship with ${real.pts} points and ${real.wins} win${real.wins === 1 ? '' : 's'}.`) : null), { wide: true });
  }

  /* ======================= DRIVER MARKET ======================= */
  S.market = function () {
    const c = App.ctx();
    const s = c ? c.season : null;
    const grid = h('div.card', h('h2', 'Current grid'), h('div.table-wrap', h('table.tbl', h('thead', h('tr', h('th', 'Team'), h('th', 'Driver'), h('th', 'Driver'), h('th.num', 'Car'))), h('tbody', APEX.TEAMS.map((t) => {
      const ids = s ? s.lineup[t.id] : t.drivers;
      return h('tr', { class: s && t.id === s.playerTeam ? 'me' : '' }, h('td', h('span.tbar', { style: { background: t.colour } }), t.name), ids.map((id) => { const d = s ? APEX.Season.driver(s, id) : APEX.driverById(id); return h('td', `${d.name} (${APEX.driverOverall(d.r)})`); }), h('td.num', String(Math.round(APEX.teamRating(s ? s.teamPerf[t.id] : t.perf)))));
    })))));
    const seated = new Set(s ? APEX.Season.allDrivers(s) : APEX.TEAMS.flatMap((t) => t.drivers));
    const free = APEX.DRIVERS.filter((d) => !seated.has(d.id) && !(s && s.retired && s.retired.includes(d.id)) && (!d.fictional || (s && s.year >= 2027)));
    const freeCard = h('div.card', h('h3', 'Free agents & reserves'), h('table.tbl', h('tbody', free.map((d) => h('tr', h('td', d.name), h('td.muted', d.nat), h('td.num', String(APEX.driverOverall(d.r))), h('td.muted', d.fictional ? 'F2 graduate (fictional)' : 'Reserve'))))));
    if (!c || c.kind !== 'career') return h('div.col.gap-l', h('div', h('div.eyebrow', 'Transfers & contracts'), h('h1', 'Driver Market')), h('div.card', h('p.muted', 'Contract negotiations are part of Career mode.')), grid, freeCard);
    const car = c.career;
    const open = APEX.Career.marketOpen(car);
    const done = APEX.Season.finished(s);
    if (open && !car.offers.length && !car.pendingMove) APEX.Career.refreshOffers(car);
    const offers = car.offers.map((o) => {
      const t = APEX.teamById(o.teamId);
      return h('div.offer', h('div.sw', { style: { background: t.colour } }), h('div', h('b', t.full), h('div.muted', `${o.years} year${o.years > 1 ? 's' : ''} · ${U.money(o.salary)}/season · ${{ lead: 'Number-one', equal: 'Equal', second: 'Number-two' }[o.status]} status · replaces ${APEX.Season.driver(s, o.replace) ? APEX.Season.driver(s, o.replace).name : 'TBC'}`), h('div.faint', `Car rating ${Math.round(APEX.teamRating(s.teamPerf[t.id]))} · ${APEX.TEAM_EXPECT[t.tier].label}`)),
        h('div.row.gap', h('button.btn.small', { onclick: () => negotiate(car, o) }, 'Negotiate'), h('button.btn.small.primary', { onclick: () => App.confirm(`Sign with ${t.name}?`, `${o.years} year${o.years > 1 ? 's' : ''} at ${U.money(o.salary)} per season.`, 'Sign contract', () => { APEX.Career.signOffer(car, o); save(); App.refresh(); App.toast('Contract signed!'); }) }, 'Sign')));
    });
    return h('div.col.gap-l',
      h('div.row.between', h('div', h('div.eyebrow', 'Transfers & contracts'), h('h1', 'Driver Market')), done ? h('button.btn.primary.big', { onclick: () => App.confirm(`Start the ${s.year + 1} season?`, car.contract.years <= 0 && !car.pendingMove ? 'You have no contract signed for next season — your team decides your future.' : 'Line-ups are finalised and the new season begins.', 'Start season', () => App.nextSeason()) }, `Start ${s.year + 1} season ▸`) : null),
      h('div.grid.g2',
        h('div.card.accent', h('div.eyebrow', 'Your situation'), h('h3', `${APEX.teamById(s.playerTeam).name} · ${car.contract.years} year${car.contract.years === 1 ? '' : 's'} remaining`), h('p.muted', `Reputation ${Math.round(car.rep)} · the market ${open ? 'is open' : 'opens at mid-season'}.`), car.pendingMove ? h('p.gold', `Signed for ${APEX.teamById(car.pendingMove.teamId).name} from ${s.year + 1}.`) : null),
        h('div.card', h('div.eyebrow', 'Team interest'), APEX.TEAMS.map((t) => h('div.row.gap', { style: { margin: '3px 0' } }, h('span', { style: { width: '120px' } }, t.name), h('div.grow', App.bar(U.clamp(APEX.Career.interest(car, t.id) + 20, 0, 100), 100, 'yellow')))))),
      h('div.card', h('h2', 'Offers'), !open ? h('p.muted', 'Teams start talking after the summer break (half-way through the season).') : car.pendingMove ? h('p.muted', 'You have signed for next season.') : offers.length ? offers : h('p.muted', 'No offers right now — improve your results and reputation.'), open && !car.pendingMove ? h('button.btn.small.mt', { onclick: () => { APEX.Career.refreshOffers(car); save(); App.refresh(); } }, 'Ask around the paddock') : null),
      grid, freeCard);
  };
  function negotiate(car, o) {
    let ask = 1, years = o.years, lead = o.status === 'lead';
    const t = APEX.teamById(o.teamId);
    const body = h('div');
    const render = () => {
      body.innerHTML = '';
      body.append(h('div.eyebrow', 'Negotiation'), h('h2', t.full),
        App.select('Salary request', ask, [[0.85, `${U.money(o.salary * 0.85)} (−15%)`], [1, `${U.money(o.salary)} (offer)`], [1.2, `${U.money(o.salary * 1.2)} (+20%)`], [1.4, `${U.money(o.salary * 1.4)} (+40%)`]], (v) => { ask = +v; }),
        App.select('Contract length', years, [[1, '1 year'], [2, '2 years'], [3, '3 years']], (v) => { years = +v; }),
        App.select('Driver status', lead ? 1 : 0, [[0, 'Accept offered status'], [1, 'Demand number-one status']], (v) => { lead = v === '1'; }),
        h('div.row.gap.mt', h('button.btn.primary', { onclick: () => {
          const r = APEX.Career.negotiate(car, o, ask, years, lead);
          if (r.ok) { APEX.Career.signOffer(car, r.offer); save(); App.closeModals(); App.refresh(); App.toast('Deal agreed!'); }
          else { App.toast(r.msg); if (r.p < 0.25) { car.offers = car.offers.filter((x) => x !== o); save(); App.closeModals(); App.refresh(); } }
        } }, 'Make proposal'), h('button.btn', { onclick: () => App.closeModals() }, 'Cancel')));
    };
    render();
    App.modal(body);
  }

  /* ======================= STATISTICS ======================= */
  S.stats = function () {
    const d = D(), st = d.stats;
    APEX.Progress.ensureChallenges();
    const lvl = APEX.Progress.level();
    const recs = Object.entries(d.records.laps).sort((a, b) => a[0].localeCompare(b[0]));
    return h('div.col.gap-l',
      h('div', h('div.eyebrow', 'All modes'), h('h1', 'Statistics & records')),
      h('div.stats-row', [['Driver level', lvl.lvl], ['Races', st.races], ['Wins', st.wins], ['Podiums', st.podiums], ['Poles', st.poles], ['Points', st.points], ['Titles', st.titles], ['Sprint wins', st.sprintWins], ['Fastest laps', st.fl], ['Overtakes', st.overtakes], ['Laps', st.laps], ['Distance', Math.round(st.km) + ' km'], ['DNFs', st.dnfs]].map(([a, b]) => h('div.stat', h('span.eyebrow', a), h('span.v', String(b))))),
      h('div.card', h('div.eyebrow', `Level ${lvl.lvl}`), App.bar(lvl.into, lvl.need, 'purple'), h('p.muted', `${lvl.into}/${lvl.need} XP to the next level — earned from races, challenges and achievements.`)),
      h('div.grid.g2',
        h('div.card', h('h2', 'Daily challenges'), h('p.muted', 'New challenges every day.'), d.challenges.daily.map((ch) => {
          const goal = ch.kind === 'laps' || ch.kind === 'overtakes' ? ch.n : 1;
          return h('div.offer', h('div.sw', { style: { background: ch.done ? 'var(--green)' : 'var(--surface-3)' } }), h('div', h('b', ch.desc), App.bar(Math.min(goal, ch.progress), goal, 'green'), h('div.faint', `${ch.xp} XP`)), ch.kind === 'laptime' && !ch.done ? h('button.btn.small', { onclick: () => modes.timeTrial({ circuit: ch.circuit }) }, 'Go') : ch.done ? h('span.pill.green', 'Done') : null);
        })),
        h('div.card', h('h2', 'Weekly events'), d.challenges.weekly.map((ev) => h('div.offer', h('div.sw', { style: { background: ev.done ? 'var(--green)' : 'var(--red)' } }), h('div', h('b', ev.title), h('div.muted', ev.desc), h('div.faint', `${ev.xp} XP`)), ev.done ? h('span.pill.green', 'Done') : h('button.btn.small.primary', { onclick: () => playEvent(ev) }, 'Play'))))),
      h('div.card', h('h2', 'Achievements'), h('div.ach-grid', Object.entries(APEX.ACHIEVEMENTS).map(([id, a]) => h('div.ach' + (d.achievements[id] ? '.on' : ''), h('div.ic', a.icon), h('div', h('b', a.name), h('div.muted', a.desc)))))),
      h('div.card', h('h2', 'Personal best laps'), recs.length ? h('table.tbl', h('thead', h('tr', h('th', 'Circuit'), h('th.num', 'Time'), h('th', 'Team'), h('th', 'Mode'), h('th', 'Date'), h('th', ''))), h('tbody', recs.map(([cid, r]) => h('tr', h('td', APEX.circuitById(cid).short), h('td.num', U.fmtLap(r.time)), h('td', APEX.teamById(r.team) ? APEX.teamById(r.team).name : ''), h('td.muted', r.mode), h('td.muted', new Date(r.date).toLocaleDateString()), h('td', h('button.btn.small', { onclick: () => modes.timeTrial({ circuit: cid }) }, 'Time trial')))))) : h('p.muted', 'Complete laps to set records.')),
      h('div.card', h('h2', 'Season records'), (d.records.seasons || []).length ? h('table.tbl', h('tbody', d.records.seasons.map((x) => h('tr', h('td', String(x.year)), h('td', x.mode), h('td', 'Champion: ' + x.champion), h('td', x.playerPos ? 'You: P' + x.playerPos : ''))))) : h('p.muted', 'Finish a season to record it here.')));
  };
  function playEvent(ev) {
    const p = ev.preset;
    if (p.mode === 'timetrial') { modes.timeTrial({ circuit: p.circuit }); return; }
    const team = p.team || 'ferrari';
    const driver = APEX.teamById(team).drivers[0];
    App.quickRace({ circuit: p.circuit, team, driver, laps: p.laps, weather: p.weather, difficulty: p.difficulty, startPos: 'quali', rival: p.rival, modeName: ev.title, back: 'stats', onResult: (res, me) => {
      let ok = false;
      if (p.goal === 'win') ok = me && !me.dnf && me.pos === 1;
      if (p.goal === 'points') ok = me && me.points > 0;
      if (p.goal === 'beat') { const rv = res.rows.find((r) => r.id === p.rival); ok = me && !me.dnf && (!rv || rv.dnf || me.pos < rv.pos); }
      if (APEX.Progress.weeklyResult(ev.id, ok)) App.toast(`Weekly event complete: ${ev.title}! +${ev.xp} XP`);
    } });
  }

  /* ======================= SETTINGS ======================= */
  S.settings = function () {
    const st = D().settings;
    const set = (k, v) => { st[k] = v; save(); };
    const vol = (k, label) => h('div.slider-row', h('label', label), h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: st.volume[k], oninput: (e) => { st.volume[k] = +e.target.value; APEX.Audio.setVolumes(st.volume); }, onchange: save }), h('span.num', ''));
    const binds = APEX.Input.binds;
    const bindRows = Object.keys(binds).map((a) => h('div.bind-row', h('span', APEX.Input.labels[a]),
      ...[0, 1].map((slot) => h('button.btn.small.key', { onclick: (e) => { e.target.textContent = 'Press a key…'; APEX.Input.capture = (code) => { binds[a][slot] = code; st.binds = binds; save(); App.refresh(); }; } }, APEX.Input.keyName(binds[a][slot])))));
    return h('div.col.gap-l', h('div', h('div.eyebrow', 'Options'), h('h1', 'Settings')),
      h('div.grid.g2',
        h('div.card', h('h2', 'Racing'),
          App.select('AI difficulty', st.difficulty, APEX.DIFFICULTY.map((x) => [x.value, `${x.name} (${x.value})`]).concat([[st.difficulty, `Custom (${st.difficulty})`]]), (v) => set('difficulty', +v)),
          h('label.field', h('span', `Fine-tune difficulty: ${st.difficulty}`), h('input', { type: 'range', min: 0, max: 110, value: st.difficulty, onchange: (e) => { set('difficulty', +e.target.value); App.refresh(); } })),
          App.select('Race length (career & championship)', st.raceLength, [['short', '5 laps'], ['quarter', '25% distance'], ['half', '50% distance'], ['full', '100% distance'], ['custom', 'Custom laps']], (v) => { set('raceLength', v); App.refresh(); }),
          st.raceLength === 'custom' ? h('label.field', h('span', `Custom laps: ${st.customLaps}`), h('input', { type: 'range', min: 2, max: 30, value: st.customLaps, onchange: (e) => { set('customLaps', +e.target.value); App.refresh(); } })) : null,
          App.select('Weekend format', st.weekend, [['standard', 'Full weekend (3 practices)'], ['short', 'Short (1 practice + qualifying + race)'], ['race', 'Qualifying + race']], (v) => set('weekend', v)),
          App.select('Practice length', st.practiceMins, [[3, '3 minutes'], [5, '5 minutes'], [10, '10 minutes'], [20, '20 minutes']], (v) => set('practiceMins', +v)),
          App.select('Qualifying length', st.qualiMins, [['short', 'Short (6/5/4 min)'], ['medium', 'Medium (9/8/6 min)'], ['full', 'Full (18/15/12 min)']], (v) => set('qualiMins', v)),
          App.select('Tyre wear', st.tyreWear, [[0.5, 'Reduced'], [1, 'Realistic'], [1.5, 'High']], (v) => set('tyreWear', +v))),
        h('div.card', h('h2', 'Assists & view'),
          App.select('Traction control', st.assists.tc, [[0, 'Off'], [1, 'Medium'], [2, 'Full']], (v) => { st.assists.tc = +v; save(); }),
          App.select('Anti-lock brakes', st.assists.abs ? 1 : 0, [[1, 'On'], [0, 'Off']], (v) => { st.assists.abs = v === '1'; save(); }),
          App.select('Steering assist (keyboard friendly)', st.assists.steer ? 1 : 0, [[1, 'On'], [0, 'Off']], (v) => { st.assists.steer = v === '1'; save(); }),
          App.select('Flag speed limiter (SC/VSC/yellow)', st.assists.flagLimiter ? 1 : 0, [[0, 'Off'], [1, 'On']], (v) => { st.assists.flagLimiter = v === '1'; save(); }),
          App.select('Racing line', st.racingLine, [['off', 'Off'], ['corners', 'Corners only'], ['full', 'Full']], (v) => set('racingLine', v)),
          App.select('Camera', st.camera, [['tv', 'Broadcast (angled)'], ['high', 'High'], ['chase', 'Chase'], ['overhead', 'Overhead']], (v) => set('camera', v)),
          App.select('Driver labels', st.labels ? 1 : 0, [[1, 'On'], [0, 'Off']], (v) => set('labels', v === '1')),
          App.select('Speed units', st.units, [['kmh', 'km/h'], ['mph', 'mph']], (v) => set('units', v)),
          App.select('Render quality', st.hiDpi ? 1 : 0, [[1, 'High (HiDPI)'], [0, 'Performance']], (v) => set('hiDpi', v === '1'))),
        h('div.card', h('h2', 'Audio'), vol('master', 'Master'), vol('engine', 'Engines'), vol('sfx', 'Effects'), vol('ambience', 'Ambience'),
          App.select('Team radio voice (speech synthesis)', st.volume.voice ? 1 : 0, [[1, 'On'], [0, 'Off']], (v) => { st.volume.voice = v === '1'; APEX.Audio.setVolumes(st.volume); save(); }),
          h('p.muted', 'All sounds are synthesised in real time by the game.')),
        h('div.card', h('div.card-head', h('h2', 'Controls'), h('button.btn.small', { onclick: () => { st.binds = APEX.Input.defaults(); APEX.Input.setBinds(st.binds); save(); App.refresh(); } }, 'Reset')), bindRows, h('p.muted.mt', 'Gamepads are supported: left stick steers, RT/LT throttle/brake, A boost, B Straight Mode, X pit, Y camera, Start pause.')),
        h('div.card', h('h2', 'Save data'), h('p.muted', 'Progress saves automatically in this browser.'),
          h('div.row.gap', h('button.btn', { onclick: () => { const blob = new Blob([APEX.Save.export()], { type: 'application/json' }); const a = h('a', { href: URL.createObjectURL(blob), download: 'apex-racing-save.json' }); a.click(); } }, 'Export save'),
            h('label.btn', 'Import save', h('input', { type: 'file', accept: 'application/json', hidden: true, onchange: (e) => { const f = e.target.files[0]; if (!f) return; f.text().then((t) => { try { APEX.Save.import(t); App.toast('Save imported'); App.go('home'); } catch (err) { App.toast('Invalid save file'); } }); } })),
            h('button.btn.danger', { onclick: () => App.confirm('Reset everything?', 'Deletes careers, championships, records and settings.', 'Reset all', () => { APEX.Save.reset('all'); location.reload(); }) }, 'Reset all'))),
        h('div.card', h('h2', 'About'), h('p', 'APEX Racing — a 2D Formula 1-inspired racing and career game built on the 2026 season.'), h('p.muted', 'Real 2026 teams, drivers, calendar (Bahrain and Saudi Arabia cancelled; Bahrain GP re-hosted at Sepang), 2026 rules: Active Aero (Straight Mode), Overtake Mode and Boost, 22-car qualifying with six-car cuts, 2026 points.'), h('p.muted', 'Unofficial fan project; not affiliated with Formula 1, the FIA or any team. Artwork is original. Circuit data: bacinger/f1-circuits (MIT).'), h('p', h('a', { href: '../index.html' }, '← Back to the APEX 2026 dashboard')))));
  };
})();
