/* APEX — Career mode: driver profile, entry pathway, contracts & targets, salary and bonuses,
 * reputation and career tiers, personal sponsors, rivalries, news, the driver market (mid-season
 * and end of season), AI driver transfers/retirements and season roll-over. */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const U = APEX.U;
  const C = (APEX.Career = {});

  C.TIERS = [
    { id: 'rookie', name: 'Rookie' },
    { id: 'established', name: 'Established Driver' },
    { id: 'winner', name: 'Race Winner' },
    { id: 'contender', name: 'Championship Contender' },
    { id: 'champion', name: 'World Champion' },
    { id: 'legend', name: 'Motorsport Legend' },
  ];

  C.STYLES = {
    balanced: { name: 'Balanced', desc: 'All-rounder. +5% energy recovery.', r: {} },
    aggressive: { name: 'Aggressive', desc: 'Late-braking attacker. +10% Overtake Mode energy, more rivalries.', r: { aggr: 90, race: 2, cons: -3 } },
    smooth: { name: 'Smooth', desc: 'Tyre whisperer. −6% tyre wear.', r: { tyre: 6, cons: 3, aggr: -12 } },
  };

  const SPONSORS = [
    ['Kestrel Chronographs', '#c8a24a'], ['Northwind Telecom', '#2f7cf6'], ['Solace Energy', '#16a34a'], ['Brightline Logistics', '#f97316'],
    ['Halcyon Bank', '#0ea5e9'], ['Ironpeak Tools', '#ef4444'], ['Lumen Optics', '#a855f7'], ['Cascade Water', '#22d3ee'],
    ['Vantage Cloud', '#6366f1'], ['Ember Coffee Co.', '#b45309'], ['Orbit Mobile', '#ec4899'], ['Atlas Freight', '#64748b'],
  ];

  /* ---------------- creation ---------------- */
  C.playerDriver = function (p, skill) {
    const base = skill || 82;
    const st = C.STYLES[p.style] || C.STYLES.balanced;
    const r = { pace: base, quali: base, race: base, aggr: 75, cons: base - 2, def: base - 2, tyre: base, wet: base };
    for (const k in st.r) r[k] = U.clamp((k === 'aggr' ? st.r[k] : r[k] + st.r[k]), 40, 99);
    return {
      id: 'player', first: p.first, last: p.last, name: `${p.first} ${p.last}`, code: p.code, number: p.number,
      nat: p.nat, cc: p.cc, helmet: p.helmet, avatar: p.avatar, r, titles: 0, wins: 0, style: p.style, bio: 'That\'s you.', isPlayer: true,
    };
  };

  C.initialOffers = function (profile) {
    // a rookie gets chances with the teams that need a new seat filled: the lower half of the grid
    const pool = ['cadillac', 'aston_martin', 'williams', 'haas', 'audi', 'alpine', 'rb'];
    const rng = U.rng('offers:' + profile.name);
    const picks = U.shuffle(pool.slice(), rng).slice(0, 3).sort((a, b) => APEX.teamById(a).tier - APEX.teamById(b).tier);
    return picks.map((tid) => C.makeOffer(tid, 25, rng, { rookie: true }));
  };

  C.makeOffer = function (teamId, rep, rng, o = {}) {
    const t = APEX.teamById(teamId);
    const tierMul = { 1: 1.9, 2: 1.5, 3: 1.15, 4: 0.9, 5: 0.75 }[t.tier];
    const salary = Math.round((0.6 + Math.pow(rep / 100, 2) * 22) * tierMul * 1e6 / 5e4) * 5e4;
    const years = o.rookie ? 1 : 1 + Math.floor(rng() * 3);
    const status = rep > t.prestige - 5 ? 'lead' : rep > t.prestige - 25 ? 'equal' : 'second';
    return {
      teamId, salary, years, status,
      bonusPoint: Math.round(salary * 0.004 / 1000) * 1000 + 5000,
      bonusPodium: Math.round(salary * 0.03 / 1e4) * 1e4 + 50000,
      bonusWin: Math.round(salary * 0.06 / 1e4) * 1e4 + 100000,
      targets: C.targetsFor(t),
      replace: o.replace || C.weakestDriver(teamId),
    };
  };

  C.targetsFor = function (t) {
    const ex = APEX.TEAM_EXPECT[t.tier];
    const pts = { 1: 250, 2: 150, 3: 40, 4: 15, 5: 4 }[t.tier];
    return [
      { kind: 'champPos', value: ex.champPos, desc: `Finish P${ex.champPos} or better in the Drivers' Championship` },
      { kind: 'points', value: pts, desc: `Score ${pts}+ points` },
      { kind: 'teammate', value: 0.5, desc: 'Beat your teammate in at least half the races' },
    ];
  };

  C.weakestDriver = function (teamId, season) {
    const ids = season ? season.lineup[teamId] : APEX.teamById(teamId).drivers;
    let worst = null, wv = 999;
    for (const id of ids) {
      if (id === 'player') continue;
      const d = (season && season.drivers[id]) || APEX.driverById(id);
      const v = APEX.driverOverall(d.r) - (d.titles || 0) * 2;
      if (v < wv) { wv = v; worst = id; }
    }
    return worst;
  };

  C.create = function (profile, offer) {
    const drv = C.playerDriver(profile);
    const season = APEX.Season.create({ mode: 'career', teamId: offer.teamId, playerDriver: drv, replace: offer.replace, playerId: 'player' });
    const c = {
      profile, rep: 25, money: 150000, fans: 2500, skill: 82,
      contract: { ...offer, start: season.year },
      morale: 60, sponsors: [], sponsorOffers: [], offers: [], season,
      seasonHistory: [], stats: { starts: 0, wins: 0, podiums: 0, poles: 0, points: 0, fl: 0, dnfs: 0, titles: 0, best: 99, laps: 0, overtakes: 0 },
      news: [], rd: { budget: APEX.teamById(offer.teamId).devBudget * 0.18, projects: [], spent: 0 },
      tier: 'rookie', h2h: {}, rivalId: null, created: Date.now(),
    };
    const replaced = APEX.driverById(offer.replace);
    C.news(c, 'signing', `${drv.name} joins ${APEX.teamById(offer.teamId).full}`, `The rookie takes the seat${replaced ? ' of ' + replaced.name + ', who moves to a reserve role' : ''} for the ${season.year} season on a ${offer.years}-year deal.`);
    c.sponsorOffers = C.sponsorOffers(c);
    return c;
  };

  C.news = function (c, kind, title, body) {
    c.news.unshift({ kind, title, body, round: c.season.round, year: c.season.year });
    if (c.news.length > 60) c.news.length = 60;
  };

  /* ---------------- sponsors ---------------- */
  C.sponsorOffers = function (c) {
    const rng = U.rng('sp:' + c.season.year + ':' + c.season.round + ':' + c.rep.toFixed(0));
    const have = new Set(c.sponsors.map((s) => s.name));
    const objectives = [
      { kind: 'finish', desc: (v) => `Finish P${v} or better`, val: () => U.clamp(Math.round(16 - c.rep / 8), 1, 18) },
      { kind: 'teammate', desc: () => 'Finish ahead of your teammate', val: () => 1 },
      { kind: 'gain', desc: (v) => `Gain ${v}+ positions in the race`, val: () => 2 + Math.floor(rng() * 3) },
      { kind: 'clean', desc: () => 'Finish with no damage and no penalties', val: () => 1 },
      { kind: 'points', desc: () => 'Score points', val: () => 1 },
    ];
    const out = [];
    for (const [name, color] of U.shuffle(SPONSORS.slice(), rng)) {
      if (have.has(name) || out.length >= 3) continue;
      const ob = rng.pick(objectives);
      const v = ob.val();
      const minRep = Math.floor(rng() * 70);
      const scale = 0.5 + minRep / 50;
      out.push({ name, color, minRep, perRace: Math.round((15000 + rng() * 40000) * scale / 1000) * 1000, bonus: Math.round((40000 + rng() * 120000) * scale / 1000) * 1000, objective: { kind: ob.kind, value: v, desc: ob.desc(v) }, races: 6 + Math.floor(rng() * 8) });
    }
    return out;
  };
  C.signSponsor = function (c, k) {
    const o = c.sponsorOffers[k];
    if (!o || c.sponsors.length >= 3 || c.rep < o.minRep) return false;
    c.sponsors.push({ ...o, left: o.races });
    c.sponsorOffers.splice(k, 1);
    C.news(c, 'sponsor', `${o.name} backs ${c.profile.last}`, `A personal sponsorship worth ${U.money(o.perRace)} per race, plus ${U.money(o.bonus)} each time: ${o.objective.desc.toLowerCase()}.`);
    return true;
  };

  /* ---------------- tier ---------------- */
  C.updateTier = function (c) {
    const st = c.stats;
    let tier = 'rookie';
    if (st.starts >= 8 && (c.rep >= 40 || st.points >= 20)) tier = 'established';
    if (st.wins >= 1) tier = 'winner';
    if (st.wins >= 1 && (c.rep >= 70 || st.wins >= 5)) tier = 'contender';
    if (st.titles >= 1) tier = 'champion';
    if (st.titles >= 3 || (st.titles >= 2 && c.rep >= 95)) tier = 'legend';
    const order = C.TIERS.map((t) => t.id);
    if (order.indexOf(tier) > order.indexOf(c.tier)) {
      c.tier = tier;
      const name = C.TIERS.find((t) => t.id === tier).name;
      C.news(c, 'milestone', `${c.profile.name}: ${name}`, `A new chapter in the career of ${c.profile.name}.`);
      return name;
    }
    return null;
  };

  /* ---------------- after each Grand Prix ---------------- */
  C.afterRound = function (c, res, ctx) {
    const s = c.season;
    const me = res.race.rows.find((r) => r.id === 'player');
    const teamId = s.playerTeam;
    const mateId = s.lineup[teamId].find((id) => id !== 'player');
    const mate = res.race.rows.find((r) => r.id === mateId);
    const sum = { rep: 0, money: 0, lines: [], rivals: [], milestones: [] };
    const st = c.stats;
    st.starts++;
    if (me) {
      st.points += me.points;
      if (res.sprint) { const sp = res.sprint.rows.find((r) => r.id === 'player'); if (sp) st.points += sp.points; }
      if (me.dnf) st.dnfs++;
      else {
        st.best = Math.min(st.best, me.pos);
        if (me.pos === 1) st.wins++;
        if (me.pos <= 3) st.podiums++;
      }
      if (res.race.fastest && res.race.fastest.id === 'player') st.fl++;
    }
    if (res.quali && res.quali[0] === 'player') st.poles++;
    if (ctx && ctx.stats) { st.overtakes += ctx.stats.overtakes || 0; }
    // expected finish from the car's rank
    const ranks = APEX.TEAMS.map((t) => ({ id: t.id, v: APEX.teamRating(s.teamPerf[t.id]) })).sort((a, b) => b.v - a.v);
    const carRank = ranks.findIndex((x) => x.id === teamId) + 1;
    const expected = carRank * 2 - 0.5;
    let rep = 0;
    if (me && !me.dnf) {
      rep += U.clamp((expected - me.pos) * 0.35, -1.5, 4);
      if (me.pos === 1) rep += 3; else if (me.pos <= 3) rep += 1.5;
      if (mate && (mate.dnf || me.pos < mate.pos)) rep += 0.6; else rep -= 0.4;
    } else if (me) rep -= me.dnf === 'Accident' ? 1.5 : 0.2;
    if (res.race.simulated) rep *= 0.6;
    if (res.quali && res.quali[0] === 'player') rep += 1;
    if (me && me.penalties && me.penalties.length) rep -= 0.5 * me.penalties.length;
    c.rep = U.clamp(c.rep + rep, 0, 100);
    sum.rep = rep;
    c.morale = U.clamp(c.morale + rep * 1.5, 0, 100);
    // money
    const k = c.contract;
    const salary = k.salary / s.calendar.length;
    let money = salary;
    sum.lines.push(['Salary', salary]);
    if (me && me.points) { const b = me.points * k.bonusPoint; money += b; sum.lines.push([`Points bonus (${me.points} pts)`, b]); }
    if (me && !me.dnf && me.pos <= 3) { money += k.bonusPodium; sum.lines.push(['Podium bonus', k.bonusPodium]); }
    if (me && !me.dnf && me.pos === 1) { money += k.bonusWin; sum.lines.push(['Victory bonus', k.bonusWin]); }
    for (const sp of c.sponsors) {
      money += sp.perRace; sum.lines.push([`${sp.name}`, sp.perRace]);
      if (me && C.objectiveMet(sp.objective, me, mate, ctx)) { money += sp.bonus; sum.lines.push([`${sp.name} objective`, sp.bonus]); }
      sp.left--;
    }
    const ended = c.sponsors.filter((x) => x.left <= 0);
    c.sponsors = c.sponsors.filter((x) => x.left > 0);
    ended.forEach((x) => C.news(c, 'sponsor', `${x.name} deal concluded`, 'The personal sponsorship has run its course.'));
    c.money += money;
    sum.money = money;
    c.fans = Math.round(c.fans * (1 + Math.max(-0.02, rep * 0.01)) + (me && me.pos <= 3 ? 4000 : 300));
    // teammate head-to-head
    c.h2h.races = (c.h2h.races || 0) + 1;
    if (me && mate && (mate.dnf ? !me.dnf : !me.dnf && me.pos < mate.pos)) c.h2h.ahead = (c.h2h.ahead || 0) + 1;
    // rivalries
    sum.rivals = C.rivalries(c, res, ctx);
    // skill estimate from the player's pace vs. the field (only for physically raced sessions)
    if (ctx && ctx.paceRatio) c.skill = U.clamp(c.skill * 0.8 + (88 + (1 - ctx.paceRatio) * 600) * 0.2, 70, 99);
    s.drivers.player = Object.assign(s.drivers.player, { r: C.playerDriver(c.profile, c.skill).r });
    // R&D progress
    C.rdTick(c);
    // news
    C.raceNews(c, res);
    const tierUp = C.updateTier(c);
    if (tierUp) sum.milestones.push(tierUp);
    if (s.round % 4 === 0) c.sponsorOffers = C.sponsorOffers(c);
    return sum;
  };

  C.objectiveMet = function (ob, me, mate, ctx) {
    switch (ob.kind) {
      case 'finish': return !me.dnf && me.pos <= ob.value;
      case 'teammate': return mate && !me.dnf && (mate.dnf || me.pos < mate.pos);
      case 'gain': return !me.dnf && me.grid - me.pos >= ob.value;
      case 'clean': return !me.dnf && !(me.penalties && me.penalties.length) && !(me.damage > 0.2);
      case 'points': return me.points > 0;
      default: return false;
    }
  };

  C.rivalries = function (c, res, ctx) {
    const s = c.season;
    const me = res.race.rows.find((r) => r.id === 'player');
    const out = [];
    for (const id in s.rivals) s.rivals[id] *= 0.93;
    if (!me) return out;
    const contacts = (ctx && ctx.contacts) || {};
    const mateId = s.lineup[s.playerTeam].find((id) => id !== 'player');
    for (const r of res.race.rows) {
      if (r.id === 'player') continue;
      let add = 0;
      if (!r.dnf && !me.dnf && Math.abs(r.pos - me.pos) <= 2) add += 6;
      if (contacts[r.id]) add += 12 * Math.min(2, contacts[r.id]);
      if (r.id === mateId) add += 3;
      const pref = c.profile.style === 'aggressive' ? 1.2 : 1;
      if (add) s.rivals[r.id] = (s.rivals[r.id] || 0) + add * pref;
      // head to head vs everyone (for rival screen)
      const h = (s.h2h[r.id] = s.h2h[r.id] || { ahead: 0, behind: 0 });
      if (!me.dnf && (r.dnf || me.pos < r.pos)) h.ahead++; else if (!r.dnf) h.behind++;
    }
    let best = null;
    for (const id in s.rivals) if (s.rivals[id] >= 30 && (!best || s.rivals[id] > s.rivals[best])) best = id;
    if (best && best !== c.rivalId) {
      const d = APEX.Season.driver(s, best);
      C.news(c, 'rivalry', `A rivalry is born: ${c.profile.last} vs ${d.last}`, `Repeated wheel-to-wheel battles have made ${d.name} your biggest rival. Beat them to earn extra reputation.`);
      out.push(d.name);
      c.rivalId = best;
    }
    return out;
  };

  C.raceNews = function (c, res) {
    const s = c.season;
    const ev = APEX.circuitById(res.race.circuit);
    const win = res.race.rows[0];
    const me = res.race.rows.find((r) => r.id === 'player');
    if (win) {
      const wd = APEX.Season.driver(s, win.id);
      const team = APEX.teamById(win.teamId);
      if (win.id === 'player') C.news(c, 'win', `VICTORY! ${c.profile.name} wins the ${ev.gp}`, `A sensational drive for ${team.name}. The paddock is talking about the new star.`);
      else C.news(c, 'race', `${wd.name} wins the ${ev.gp}`, `${team.name} take the honours at ${ev.short}.${me ? ` ${c.profile.last} ${me.dnf ? 'retired (' + me.dnf.toLowerCase() + ')' : 'finished P' + me.pos}.` : ''}`);
    }
    if (c.rivalId) {
      const rv = res.race.rows.find((r) => r.id === c.rivalId);
      if (rv && me && (Math.abs((rv.pos || 22) - (me.pos || 22)) <= 3 || Math.random() < 0.25)) {
        const d = APEX.Season.driver(s, c.rivalId);
        const beat = !me.dnf && (rv.dnf || me.pos < rv.pos);
        C.news(c, 'rivalry', beat ? `${c.profile.last} gets one over ${d.last}` : `${d.last} strikes back`, beat ? `Round to ${c.profile.last} in the growing rivalry.` : `${d.name} finished ahead of ${c.profile.last} this time.`);
        if (beat) c.rep = U.clamp(c.rep + 1.2, 0, 100);
      }
    }
    // championship lead
    const st = APEX.Season.standings(s);
    const lead = st.drivers[0];
    if (lead && s.round > 2) {
      const ld = APEX.Season.driver(s, lead.id);
      const gap = lead.pts - (st.drivers[1] ? st.drivers[1].pts : 0);
      if (Math.random() < 0.5) C.news(c, 'champ', `${ld.last} leads the championship by ${gap} points`, `${s.calendar.length - s.round} rounds remain.`);
    }
  };

  /* ---------------- R&D ---------------- */
  C.rdStart = function (c, area) {
    const s = c.season;
    const def = APEX.UPGRADES.find((u) => u.id === area);
    const lvl = (s.upgrades[s.playerTeam][area] || 0) + c.rd.projects.filter((p) => p.area === area).length;
    if (lvl >= APEX.MAX_UPGRADE) return 'Maximum level reached';
    const cost = def.cost * (1 + lvl * 0.25);
    if (c.rd.projects.length >= 2) return 'Two projects already running';
    if (c.rd.budget < cost) return 'Not enough development budget';
    c.rd.budget -= cost; c.rd.spent += cost;
    c.rd.projects.push({ area, races: def.races, left: def.races, cost });
    return null;
  };
  C.rdCost = function (c, area) {
    const s = c.season;
    const def = APEX.UPGRADES.find((u) => u.id === area);
    const lvl = (s.upgrades[s.playerTeam][area] || 0) + c.rd.projects.filter((p) => p.area === area).length;
    return def.cost * (1 + lvl * 0.25);
  };
  C.rdTick = function (c) {
    const s = c.season;
    const done = [];
    for (const p of c.rd.projects) { p.left--; if (p.left <= 0) done.push(p); }
    c.rd.projects = c.rd.projects.filter((p) => p.left > 0);
    for (const p of done) {
      const up = s.upgrades[s.playerTeam];
      up[p.area] = Math.min(APEX.MAX_UPGRADE, (up[p.area] || 0) + 1);
      const def = APEX.UPGRADES.find((u) => u.id === p.area);
      C.news(c, 'upgrade', `${APEX.teamById(s.playerTeam).name} bring a ${def.name.toLowerCase()} upgrade`, `Level ${up[p.area]}: ${def.desc}.`);
    }
    // budget income: team allocation per round plus performance money
    c.rd.budget += APEX.teamById(s.playerTeam).devBudget * 0.012 + c.rep * 0.004;
  };

  /* ---------------- driver market ---------------- */
  C.marketOpen = function (c) {
    const s = c.season;
    return s.round >= Math.floor(s.calendar.length * 0.5) || APEX.Season.finished(s) || c.contract.years <= 0;
  };
  C.interest = function (c, teamId) {
    const t = APEX.teamById(teamId);
    const st = APEX.Season.standings(c.season);
    const me = st.drivers.find((d) => d.id === 'player');
    const form = me ? (me.form.filter((x) => x !== 'R').reduce((a, x) => a + (23 - x), 0) / Math.max(1, me.form.length)) : 5;
    return c.rep + form * 1.2 - (t.prestige - 50) * 0.9 + (c.stats.titles * 10);
  };
  C.refreshOffers = function (c) {
    const rng = U.rng('mkt:' + c.season.year + ':' + c.season.round);
    const out = [];
    for (const t of APEX.TEAMS) {
      if (t.id === c.season.playerTeam && c.contract.years > 1) continue;
      const i = C.interest(c, t.id);
      if (i > 18 + rng() * 10) out.push(C.makeOffer(t.id, c.rep, rng, { replace: C.weakestDriver(t.id, c.season) }));
    }
    // the current team offers a renewal when the relationship is healthy
    const cur = c.season.playerTeam;
    if (c.contract.years <= 1 && c.morale >= 35 && !out.some((o) => o.teamId === cur)) out.push({ ...C.makeOffer(cur, c.rep, rng, { replace: 'player' }), replace: null, renewal: true });
    // there is always somebody willing to run a Formula 1 driver with a superlicence
    if (!out.length) {
      const last = APEX.TEAMS.slice().sort((a, b) => b.tier - a.tier || a.prestige - b.prestige).find((t) => t.id !== cur) || APEX.TEAMS[APEX.TEAMS.length - 1];
      out.push({ ...C.makeOffer(last.id, c.rep, rng, { replace: C.weakestDriver(last.id, c.season) }), years: 1 });
    }
    c.offers = out.sort((a, b) => APEX.teamById(a.teamId).tier - APEX.teamById(b.teamId).tier);
    return c.offers;
  };
  /** negotiate: ask = salary multiplier, wantLead = demand number-one status */
  C.negotiate = function (c, offer, ask, years, wantLead) {
    const margin = C.interest(c, offer.teamId) - 20;
    let p = 0.55 + margin / 60 - (ask - 1) * 1.6 - (wantLead && offer.status !== 'lead' ? 0.25 : 0) + (years > 1 ? 0.05 : 0);
    p = U.clamp(p, 0.03, 0.97);
    const ok = Math.random() < p;
    if (ok) return { ok: true, offer: { ...offer, salary: Math.round(offer.salary * ask / 1e4) * 1e4, years, status: wantLead ? 'lead' : offer.status }, p };
    return { ok: false, p, msg: p < 0.25 ? 'The team walked away from talks.' : 'Rejected — but the original offer still stands.' };
  };
  C.signOffer = function (c, offer) {
    const s = c.season;
    const old = s.playerTeam;
    c.pendingMove = null;
    if (offer.teamId === old) {
      c.contract = { ...offer, start: s.year };
      C.news(c, 'contract', `${c.profile.last} extends with ${APEX.teamById(old).name}`, `A new ${offer.years}-year contract worth ${U.money(offer.salary)} per season.`);
    } else {
      c.pendingMove = { ...offer };
      C.news(c, 'contract', `${c.profile.last} to join ${APEX.teamById(offer.teamId).name}`, `Confirmed for next season on a ${offer.years}-year deal worth ${U.money(offer.salary)} per season.`);
    }
    c.offers = [];
  };

  /* ---------------- end of season ---------------- */
  C.seasonEnd = function (c) {
    const s = c.season;
    const st = APEX.Season.standings(s);
    const me = st.drivers.find((d) => d.id === 'player');
    const champ = st.drivers[0], cons = st.teams[0];
    const out = { champion: champ.id, constructor: cons.id, myPos: me ? me.pos : null, myPts: me ? me.pts : 0, targets: [] };
    if (champ.id === 'player') { c.stats.titles++; c.rep = U.clamp(c.rep + 12, 0, 100); C.news(c, 'title', `${c.profile.name} is WORLD CHAMPION!`, `A historic ${s.year} season ends in glory.`); }
    else { const cd = APEX.Season.driver(s, champ.id); C.news(c, 'title', `${cd.name} wins the ${s.year} World Championship`, `${APEX.teamById(cons.id).name} take the Constructors' title.`); }
    // targets
    for (const tg of c.contract.targets || []) {
      let met = false;
      if (tg.kind === 'champPos') met = me && me.pos <= tg.value;
      if (tg.kind === 'points') met = me && me.pts >= tg.value;
      if (tg.kind === 'teammate') met = (c.h2h.ahead || 0) / Math.max(1, c.h2h.races || 1) >= tg.value;
      out.targets.push({ ...tg, met });
      c.morale = U.clamp(c.morale + (met ? 8 : -10), 0, 100);
    }
    c.seasonHistory.push({ year: s.year, team: s.playerTeam, pos: me ? me.pos : null, pts: me ? me.pts : 0, wins: me ? me.wins : 0, podiums: me ? me.podiums : 0, champion: champ.id, championName: APEX.Season.driver(s, champ.id).name, constructor: cons.id });
    c.contract.years--;
    C.updateTier(c);
    return out;
  };

  /** AI driver market + roll-over to next season */
  C.nextSeason = function (c) {
    const s = c.season;
    const rng = U.rng('ns:' + s.year);
    const n = APEX.Season.nextYear(s);
    const news = [];
    n.retired = (s.retired || []).slice();
    // retirements
    const all = APEX.Season.allDrivers(n).filter((id) => id !== 'player');
    for (const id of all) {
      const d = APEX.Season.driver(n, id);
      const age = APEX.ageOn(d.dob, n.year);
      if (age >= 40 && rng() < 0.35 + (age - 40) * 0.12) {
        const t = APEX.Season.teamOf(n, id);
        n.lineup[t][n.lineup[t].indexOf(id)] = null;
        n.retired.push(id);
        news.push([`${d.name} retires`, `After a remarkable career, ${d.last} hangs up the helmet at ${age}.`]);
      }
    }
    // player move
    if (c.pendingMove) {
      const mv = c.pendingMove;
      const oldT = s.playerTeam;
      n.lineup[oldT][n.lineup[oldT].indexOf('player')] = null;
      const repl = n.lineup[mv.teamId].includes(mv.replace) ? mv.replace : C.weakestDriver(mv.teamId, n);
      const k = n.lineup[mv.teamId].indexOf(repl);
      n.lineup[mv.teamId][k >= 0 ? k : 1] = 'player';
      n.playerTeam = mv.teamId;
      c.contract = { ...mv, start: n.year };
      c.pendingMove = null;
      c.rd = { budget: APEX.teamById(mv.teamId).devBudget * 0.18, projects: [], spent: 0 };
      c.morale = 60;
    } else if (c.contract.years <= 0) {
      // nobody signed: the current team keeps you on a one-year deal if morale allows, else the last team takes you
      if (c.morale >= 40) { c.contract = { ...C.makeOffer(s.playerTeam, c.rep, rng), years: 1, start: n.year }; }
      else {
        const t = APEX.TEAMS.slice().sort((a, b) => b.tier - a.tier)[0];
        const oldT = s.playerTeam;
        n.lineup[oldT][n.lineup[oldT].indexOf('player')] = null;
        const repl = C.weakestDriver(t.id, n);
        n.lineup[t.id][n.lineup[t.id].indexOf(repl)] = 'player';
        n.playerTeam = t.id;
        c.contract = { ...C.makeOffer(t.id, c.rep, rng), years: 1, start: n.year };
        news.push([`${c.profile.last} drops to ${t.name}`, 'Without a renewal, a one-year lifeline keeps the career alive.']);
      }
    }
    if (!c.pendingMove) c.rd.budget += APEX.teamById(n.playerTeam).devBudget * 0.12;
    // AI swaps: top teams poach better drivers
    const free = [];
    const seated = new Set(APEX.Season.allDrivers(n));
    APEX.DRIVERS.forEach((d) => { if (!seated.has(d.id) && !n.retired.includes(d.id) && (!d.fictional || n.year >= 2027)) free.push(d.id); });
    for (const t of APEX.TEAMS.slice().sort((a, b) => a.tier - b.tier)) {
      for (let k = 0; k < 2; k++) {
        if (n.lineup[t.id][k] !== null) continue;
        free.sort((a, b) => APEX.driverOverall(APEX.Season.driver(n, b).r) - APEX.driverOverall(APEX.Season.driver(n, a).r));
        const pick = free.shift();
        if (pick) {
          n.lineup[t.id][k] = pick;
          const d = APEX.Season.driver(n, pick);
          news.push([`${d.name} signs for ${t.name}`, `${d.fictional ? 'The F2 graduate' : d.last} steps into a race seat for ${n.year}.`]);
        }
      }
    }
    for (const t of APEX.TEAMS) n.lineup[t.id] = n.lineup[t.id].map((id) => id || free.shift() || 'tsunoda');
    // driver development: young drivers improve, veterans decline slightly
    for (const id of APEX.Season.allDrivers(n)) {
      if (id === 'player') continue;
      const d = APEX.Season.driver(n, id);
      const age = APEX.ageOn(d.dob, n.year);
      const delta = age < 24 ? 1.2 : age < 30 ? 0.3 : age > 36 ? -0.8 : 0;
      if (!n.drivers[id]) n.drivers[id] = JSON.parse(JSON.stringify(d));
      for (const k of ['pace', 'quali', 'race', 'cons']) n.drivers[id].r[k] = U.clamp(n.drivers[id].r[k] + delta + rng.gauss() * 0.6, 60, 99);
    }
    n.drivers.player = s.drivers.player;
    c.season = n;
    c.h2h = {};
    for (const [t, b] of news) C.news(c, 'market', t, b);
    c.sponsorOffers = C.sponsorOffers(c);
    return n;
  };
})();
