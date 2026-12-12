/* APEX — RaceView: hosts a Session on screen. Fixed-timestep loop, player input, camera,
 * effects, audio, HUD, garage panel (practice/qualifying), pause menu, time-trial ghost,
 * fast-forward after retirement/finish, and the hand-off of results to the game layer. */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const U = APEX.U, h = U.h;
  const STEP = 1 / 60;

  class RaceView {
    constructor(cfg, cb) {
      this.cfg = cfg;
      this.cb = cb || {};
      this.settings = APEX.Save.data.settings;
      this.root = h('div.race-root');
      this.canvas = h('canvas.race-canvas');
      this.root.appendChild(this.canvas);
      this.overlay = h('div.race-overlay');
      this.root.appendChild(this.overlay);
      document.body.appendChild(this.root);
      document.body.classList.add('racing');
      cfg.assists = this.settings.assists;
      cfg.racingLine = this.settings.racingLine === 'off' ? false : this.settings.racingLine;
      cfg.labels = this.settings.labels;
      cfg.difficulty = cfg.difficulty != null ? cfg.difficulty : this.settings.difficulty;
      cfg.tyreWear = this.settings.tyreWear;
      this.session = new APEX.Session(cfg);
      const s = this.session;
      this.player = s.player;
      if (s.kind === 'race') s.placeOnGrid();
      if (s.kind === 'timetrial') this._flyingStart();
      this.renderer = new APEX.Renderer(this.canvas, s.track, { hiDpi: this.settings.hiDpi });
      this.renderer.cam.mode = this.settings.camera || 'tv';
      this.hud = new APEX.HUD(this);
      this.focus = this.player || s.cars[0];
      this.paused = false; this.done = false; this.ff = 1;
      this.acc = 0; this.last = performance.now();
      this.ghost = s.kind === 'timetrial' ? APEX.Save.ghost(s.circuit.id) : null;
      this.ghostRec = [];
      this.ghostDelta = null;
      this.contacts = {};
      this._wire();
      this._resize = () => this.renderer.resize();
      window.addEventListener('resize', this._resize);
      this.renderer.resize();
      this.renderer.cam.follow(this.focus, 0, true);
      APEX.Input.active = true;
      if (s.kind !== 'race' && s.kind !== 'timetrial' && this.player) this._garagePanel();
      this.hud.flash(cfg.title || s.circuit.gp, cfg.subtitle || s.circuit.name, '#e10600', 3200);
      this._raf = requestAnimationFrame((t) => this._frame(t));
    }

    _flyingStart() {
      const s = this.session, tr = s.track, car = this.player;
      const st = tr.wrapS(-420);
      const p = tr.pointAt(st, tr.rlo[tr.idx(st)]);
      car.place(p.x, p.y, p.ang, 55);
      car.trackPos.i = -1; tr.project(car.x, car.y, -1, car.trackPos);
      car.prevS = car.trackPos.s;
      car.lap = 0; car.outLap = true; car.lapStart = null; car.lapValid = false;
      car.setTyres('S', 95); car.wearScale = 0;
      car.soc = APEX.RULES.batteryMJ;
      car.inGarage = false;
    }

    _wire() {
      const s = this.session;
      s.on('msg', (m) => {
        this.hud.push(m);
        if (m.kind === 'engineer') { APEX.Audio.play('radio'); if (this.settings.volume.voice) APEX.Audio.speak(m.text); }
      });
      s.on('light', () => APEX.Audio.play('beep'));
      s.on('lightsout', () => { APEX.Audio.play('go'); this.hud.flash('LIGHTS OUT', 'And away we go!', '#00d26a', 1600); });
      s.on('contact', ({ a, b, imp }) => {
        if (a === this.player || b === this.player) {
          APEX.Audio.play(imp > 8 ? 'crash' : 'bump', Math.min(1, imp / 15));
          this.renderer.cam.shake = Math.min(1.5, imp * 0.08);
          const o = a === this.player ? b : a;
          this.contacts[o.id] = (this.contacts[o.id] || 0) + 1;
        }
        if (imp > 6) this._debris((a.x + b.x) / 2, (a.y + b.y) / 2, imp);
      });
      s.on('pitStop', (car) => { if (car === this.player || Math.hypot(car.x - this.focus.x, car.y - this.focus.y) < 80) APEX.Audio.play('gun'); });
      s.on('chequered', (winner) => { APEX.Audio.play('cheer'); this.hud.flash('CHEQUERED FLAG', `${winner.driver.name} wins!`, '#ffffff', 3500); });
      s.on('playerFinished', (car) => {
        this.hud.flash(car.finishOrder === 1 ? 'VICTORY!' : `P${car.finishOrder}`, car.finishOrder <= 3 ? 'Podium finish!' : 'Race complete', car.finishOrder === 1 ? '#e8c14a' : '#e10600', 4000);
        setTimeout(() => this._endPrompt('finished'), 1800);
      });
      s.on('retire', (car) => { if (car === this.player) setTimeout(() => this._endPrompt('retired'), 1500); });
      s.on('penalty', ({ car, sec, why }) => { if (car === this.player) this.hud.flash(`${sec}s PENALTY`, why, '#ffd400'); });
      s.on('sc', () => this.hud.flash('SAFETY CAR', 'No overtaking — keep the delta', '#ffb800'));
      s.on('vsc', () => this.hud.flash('VIRTUAL SAFETY CAR', 'Slow down — respect the delta', '#ffb800'));
      s.on('garage', () => this._garagePanel());
      s.on('playerDone', () => this._endPrompt('session'));
      s.on('finished', () => this._finish());
      s.on('lap', (car) => {
        if (car !== this.player) return;
        if (car.lastLap && (s.kind !== 'race' ? car.lapValid !== false : true)) {
          const pb = APEX.Progress.lap(s.circuit.id, car.lastLap, { team: car.team.id, mode: s.kind, driver: car.driver.name });
          if (s.kind === 'timetrial' && pb) this.hud.flash('PERSONAL BEST', U.fmtLap(car.lastLap), '#b138dd');
        }
        if (s.kind === 'timetrial') {
          this._ghostLap(car);
          if (car.lastLap && car.lapValid !== false) {
            const gold = APEX.Progress.targetTime(s.circuit.id, 1.0);
            if (car.lastLap <= gold && APEX.Progress.unlock('tt_gold')) APEX.App.celebrate(['tt_gold']);
            for (const ev of APEX.Save.data.challenges.weekly || []) {
              if (ev.preset && ev.preset.mode === 'timetrial' && ev.preset.circuit === s.circuit.id && car.lastLap <= ev.preset.target && APEX.Progress.weeklyResult(ev.id, true)) APEX.App.toast(`Weekly event complete: ${ev.title}! +${ev.xp} XP`);
            }
          }
        }
      });
    }

    /* ---------------- loop ---------------- */
    _frame(t) {
      if (this.destroyed) return;
      this._raf = requestAnimationFrame((tt) => this._frame(tt));
      this.tick(t);
    }

    /** advance and draw one frame at timestamp t (ms) */
    tick(t) {
      const dt = Math.min(0.1, (t - this.last) / 1000);
      this.last = t;
      this._input(dt);
      const s = this.session;
      if (!this.paused && !this.done) {
        this.acc += dt * this.ff;
        let n = 0;
        const maxSteps = this.ff > 1 ? 40 : 5;
        while (this.acc >= STEP && n < maxSteps) {
          this._applyControls();
          s.update(STEP);
          this._effects(STEP);
          if (s.kind === 'timetrial') this._ghostTick();
          this.acc -= STEP; n++;
          if (s.finished) break;
        }
        if (n >= maxSteps) this.acc = 0;
      }
      // camera follows player, or the leader after retirement
      if (this.player && this.player.retired && this.focus === this.player && s.order.length) this.focus = s.order.find((c) => !c.retired) || this.player;
      if (this.player && this.player.hidden && this.focus === this.player) this.focus = s.order[0];
      const cam = this.renderer.cam;
      cam.follow(this.focus, dt, false);
      cam.shake = Math.max(0, cam.shake - dt * 3);
      s.showLine = this.settings.racingLine === 'off' ? false : this.settings.racingLine;
      this.renderer.updateFx(this.paused ? 0 : dt * this.ff, s.weather);
      this.renderer.draw(s, this.focus, dt);
      if (this.ghost && s.kind === 'timetrial') this._drawGhost();
      const ctx = this.renderer.ctx;
      this.hud.draw(ctx, this.renderer.W, this.renderer.H, s, this.focus, this.settings);
      APEX.Audio.update(s, this.focus, cam, dt, this.paused || this.done || this.ff > 2);
      APEX.Input.endFrame();
    }

    _input(dt) {
      const I = APEX.Input;
      if (I.take('pause')) { if (this.paused) this.resume(); else this.pause(); }
      if (this.paused || this.done) return;
      const s = this.session, car = this.player;
      if (I.take('camera')) {
        const modes = ['tv', 'high', 'chase', 'overhead'];
        const cam = this.renderer.cam;
        cam.mode = modes[(modes.indexOf(cam.mode) + 1) % modes.length];
        this.settings.camera = cam.mode;
        this.hud.flash('CAMERA', { tv: 'Broadcast', high: 'High', chase: 'Chase', overhead: 'Overhead' }[cam.mode], '#a9a9b8', 900);
      }
      if (I.take('line')) {
        const modes = ['off', 'corners', 'full'];
        this.settings.racingLine = modes[(modes.indexOf(this.settings.racingLine) + 1) % modes.length];
        this.hud.flash('RACING LINE', this.settings.racingLine.toUpperCase(), '#a9a9b8', 900);
      }
      if (I.held('zoomIn')) this.renderer.cam.zoom = U.clamp(this.renderer.cam.zoom - dt * 0.6, 0.55, 1.8);
      if (I.held('zoomOut')) this.renderer.cam.zoom = U.clamp(this.renderer.cam.zoom + dt * 0.6, 0.55, 1.8);
      if (!car) return;
      if (I.take('pit')) {
        if (car.inGarage) return;
        car.wantPit = !car.wantPit;
        if (s.kind === 'race') {
          if (!car.nextCompound) car.nextCompound = car.compound === 'H' ? 'M' : 'H';
          s.say('engineer', car.wantPit ? `Box, box. ${APEX.TYRES[car.nextCompound].name}s ready. Stay to the ${s.track.pit.side > 0 ? 'right' : 'left'} for pit entry.` : 'Understood, stay out.', null);
        } else s.say('engineer', car.wantPit ? 'Bring it in. Pit entry at the end of the lap.' : 'Okay, continue.', null);
        APEX.Audio.play('click');
      }
      if (I.take('tyre') && s.kind === 'race') {
        const opts = ['S', 'M', 'H', 'I', 'W'];
        car.nextCompound = opts[(opts.indexOf(car.nextCompound || 'M') + 1) % opts.length];
        this.hud.flash('NEXT TYRE', APEX.TYRES[car.nextCompound].name.toUpperCase(), APEX.TYRES[car.nextCompound].color, 900);
      }
      if (I.take('reset') && !car.inPit && !car.inGarage && !car.retired) {
        if (car.speed < 15 || s.kind !== 'race') {
          s._respawn(car);
          this.hud.flash('CAR RESET', s.kind === 'race' ? 'Back on track' : 'Lap invalidated', '#a9a9b8', 900);
          if (s.kind !== 'race') car.lapValid = false;
        }
      }
    }

    _applyControls() {
      const car = this.player;
      if (!car || car.retired || car.inPit || car.inGarage) return;
      if (APEX.debugAutopilot) {
        // developer/testing autopilot: the AI drives the player's car
        if (!car._auto) car._auto = new APEX.AIDriver(car, this.session);
        car._auto.update(STEP);
        return;
      }
      const d = APEX.Input.driving();
      const s = this.session;
      if (s.phase === 'grid') { car.in.throttle = 0; car.in.brake = 1; car.in.steer = 0; return; }
      if (s.phase === 'lights') { car.in.throttle = d.throttle; car.in.brake = 1; car.in.steer = 0; return; }
      car.in.throttle = d.throttle;
      car.in.brake = d.brake;
      car.in.steer = d.steer;
      car.in.boost = d.boost;
      car.in.aero = d.aero;
      car.in.handbrake = d.handbrake;
      // style perks
      if (this.cfg.playerStyle === 'smooth') car.wearMul = s.wearMul * 0.94;
    }

    /* ---------------- effects ---------------- */
    _effects(dt) {
      const r = this.renderer, s = this.session, cam = r.cam;
      const wet = s.weather.W;
      for (const car of s.cars) {
        if (car.hidden || car.inGarage || car.inPit) continue;
        if (Math.abs(car.x - cam.x) > 350 || Math.abs(car.y - cam.y) > 350) continue;
        const c = Math.cos(car.yaw), sn = Math.sin(car.yaw);
        const rx = car.x - c * 1.7, ry = car.y - sn * 1.7;
        const sliding = car.lockF || car.lockR || car.wheelspin > 0.2 || car.slipR > 0.12 || car.slipF > 0.14;
        if (sliding && car.speed > 6 && car.surf[1] === 'track') {
          if (Math.random() < 0.55) r.emit({ kind: 'smoke', x: rx + (Math.random() - 0.5), y: ry + (Math.random() - 0.5), z: 0.3, vx: car.vx * 0.2, vy: car.vy * 0.2, r: 0.8, grow: 2.2, life: 1.4, max: 1.4, a: 0.32, col: 'rgba(225,225,230,A)', drag: 2 });
          const k = car._skid;
          const wx = car.lockF ? car.x + c * 1.75 : rx, wy = car.lockF ? car.y + sn * 1.75 : ry;
          if (k) r.addSkid(k[0], k[1], wx, wy, 1);
          car._skid = [wx, wy];
        } else car._skid = null;
        if (car.offTrack && car.speed > 8 && wet < 0.4) {
          const gravel = car.surf.includes('gravel');
          if (Math.random() < 0.7) r.emit({ kind: 'dust', x: rx, y: ry, z: 0.3, vx: car.vx * 0.3 + (Math.random() - 0.5) * 4, vy: car.vy * 0.3 + (Math.random() - 0.5) * 4, r: 0.9, grow: 3, life: 1.6, max: 1.6, a: 0.38, col: gravel ? 'rgba(200,180,130,A)' : 'rgba(120,100,70,A)', drag: 1.5 });
        }
        if (car.kerb > 0 && car.speed > 55 && Math.random() < 0.25) {
          r.emit({ kind: 'spark', x: car.x, y: car.y, z: 0.05, vx: car.vx * 0.85 + (Math.random() - 0.5) * 8, vy: car.vy * 0.85 + (Math.random() - 0.5) * 8, r: 0.1, life: 0.35, max: 0.35, a: 1, drag: 0.5 });
        }
        if (wet > 0.15 && car.speed > 25 && Math.random() < wet * 0.55) {
          r.emit({ kind: 'spray', x: rx - c * 1.5, y: ry - sn * 1.5, z: 0.4, vx: car.vx * 0.55 + (Math.random() - 0.5) * 3, vy: car.vy * 0.55 + (Math.random() - 0.5) * 3, vz: 1.2, r: 1.0, grow: 3, life: 0.9, max: 0.9, a: 0.1 * wet + 0.04, col: 'rgba(215,224,236,A)', drag: 2.5 });
        }
        if (car.retired && Math.random() < 0.3 && s.time - car.retireTime < 8) r.emit({ kind: 'smoke', x: car.x, y: car.y, z: 1, vx: 0, vy: 0, vz: 2, r: 1, grow: 2.5, life: 2.5, max: 2.5, a: 0.4, col: 'rgba(60,60,64,A)', drag: 1 });
      }
    }
    _debris(x, y, imp) {
      for (let k = 0; k < Math.min(30, imp * 2); k++) {
        const a = Math.random() * U.TAU, v = 4 + Math.random() * imp;
        this.renderer.emit({ kind: 'debris', x, y, z: 0.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 3 + Math.random() * 4, g: true, r: 0.15 + Math.random() * 0.2, life: 2 + Math.random() * 2, max: 4, a: 1, drag: 1.2 });
        if (k % 2) this.renderer.emit({ kind: 'spark', x, y, z: 0.2, vx: Math.cos(a) * v * 1.5, vy: Math.sin(a) * v * 1.5, r: 0.1, life: 0.5, max: 0.5, a: 1, drag: 0.8 });
      }
    }

    /* ---------------- time-trial ghost ---------------- */
    _ghostTick() {
      const car = this.player, s = this.session;
      if (car.lapStart == null) { this.ghostDelta = null; return; }
      const t = s.time - car.lapStart;
      if (!this._gt || t - this._gt >= 0.05 || t < this._gt) { this._gt = t; this.ghostRec.push([+car.trackPos.s.toFixed(1), +t.toFixed(3), +car.x.toFixed(2), +car.y.toFixed(2), +car.yaw.toFixed(3)]); }
      if (this.ghost && this.ghost.pts && this.ghost.pts.length) {
        // delta at the same track position
        const g = this.ghost.pts, sNow = car.trackPos.s;
        let lo = 0, hi = g.length - 1;
        while (lo < hi) { const m = (lo + hi) >> 1; if (g[m][0] < sNow) lo = m + 1; else hi = m; }
        if (lo > 0 && lo < g.length && sNow < s.track.L - 30) {
          const a = g[lo - 1], b = g[lo];
          const f = (sNow - a[0]) / Math.max(0.01, b[0] - a[0]);
          this.ghostDelta = t - U.lerp(a[1], b[1], U.clamp(f, 0, 1));
        }
      }
    }
    _ghostLap(car) {
      const valid = car.lastLap && car.lapValid !== false;
      const rec = this.ghostRec;
      this.ghostRec = [];
      this._gt = null;
      if (!valid || rec.length < 20) return;
      // strip samples from the previous lap (s near the end at t≈0)
      const pts = rec.filter((p, k) => !(k < 10 && p[0] > this.session.track.L * 0.5));
      if (!this.ghost || car.lastLap < this.ghost.time) {
        this.ghost = { time: car.lastLap, team: car.team.id, pts };
        APEX.Save.ghost(this.session.circuit.id, this.ghost);
      }
    }
    _drawGhost() {
      const car = this.player, s = this.session;
      if (car.lapStart == null || !this.ghost.pts) return;
      const t = s.time - car.lapStart;
      const g = this.ghost.pts;
      let lo = 0, hi = g.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (g[m][1] < t) lo = m + 1; else hi = m; }
      const p = g[lo];
      if (!p) return;
      const team = APEX.teamById(this.ghost.team) || car.team;
      const ghostCar = { x: p[2], y: p[3], yaw: p[4] };
      const cam = this.renderer.cam, o = {}, ox = {}, oy = {};
      cam.project(ghostCar.x, ghostCar.y, 0.45, o);
      if (!o.ok) return;
      const c = Math.cos(ghostCar.yaw), sn = Math.sin(ghostCar.yaw);
      cam.project(ghostCar.x + c, ghostCar.y + sn, 0.45, ox); cam.project(ghostCar.x - sn, ghostCar.y + c, 0.45, oy);
      if (!ox.ok || !oy.ok) return;
      const spr = APEX.CarArt.sprite({ team, number: car.number, compound: 'S', helmet: car.helmet });
      const ctx = this.renderer.ctx, dpr = this.renderer.dpr;
      ctx.save();
      ctx.globalAlpha = 0.38;
      ctx.setTransform(dpr * (ox.x - o.x), dpr * (ox.y - o.y), dpr * (oy.x - o.x), dpr * (oy.y - o.y), dpr * o.x, dpr * o.y);
      ctx.drawImage(spr, -spr.mW / 2, -spr.mH / 2, spr.mW, spr.mH);
      ctx.restore();
    }

    /* ---------------- overlays ---------------- */
    _clearOverlay() { this.overlay.innerHTML = ''; }

    _garagePanel() {
      const s = this.session, car = this.player;
      this._clearOverlay();
      const choose = h('div.seg');
      let pick = car.compound;
      const opts = s.weather.W > 0.25 ? ['I', 'W', 'S', 'M', 'H'] : ['S', 'M', 'H', 'I', 'W'];
      opts.forEach((c) => {
        const b = h('button.tyre-btn', { onclick: () => { pick = c; U.$$('.tyre-btn', choose).forEach((x) => x.classList.toggle('on', x.dataset.c === c)); } }, h('span.tyre-dot', { style: { background: APEX.TYRES[c].color } }, c), APEX.TYRES[c].name);
        b.dataset.c = c;
        if (c === pick) b.classList.add('on');
        choose.appendChild(b);
      });
      const best = this._sessionTable();
      const left = Math.max(0, s.duration - s.time);
      const panel = h('div.garage-panel.card',
        h('div.eyebrow', `${s.cfg.label || s.kind.toUpperCase()} · ${s.circuit.short}`),
        h('h2', 'Garage'),
        h('p.muted', s.timeUp ? 'The session is over.' : `${U.fmtClock(left)} remaining · ${s.weather.label} · Track ${Math.round(s.weather.temp)}°C air`),
        h('div.eyebrow', 'Tyres'),
        choose,
        this.cfg.programme ? h('div.programme', h('div.eyebrow', 'Practice programme'), h('p', this.cfg.programme.desc), h('div.muted', this.cfg.programme.status ? this.cfg.programme.status() : '')) : null,
        this._setupMini(),
        best,
        h('div.row.gap',
          s.timeUp ? null : h('button.btn.primary', { onclick: () => { this._clearOverlay(); s.leaveGarage(pick); APEX.Audio.play('click'); } }, 'Go out ▸'),
          h('button.btn', { onclick: () => { this._clearOverlay(); s.simulateRest(); } }, s.timeUp ? 'Finish session' : 'Skip rest of session'),
        ),
      );
      this.overlay.appendChild(panel);
    }

    /** quick setup changes between runs (front/rear wing, brake bias) */
    _setupMini() {
      const car = this.player;
      if (!car || !car.entry) return null;
      const setup = Object.assign({}, APEX.DEFAULT_SETUP, car.entry.setup || {});
      const rebuild = () => {
        car.entry.setup = { ...setup };
        car.spec = APEX.buildSpec(car.entry.perf || car.team.perf, car.entry.upgrades, setup, this.session.circuit);
        if (this.cb.onSetup) this.cb.onSetup({ ...setup });
        if (car === this.player) this.session.lineProfile = this.session.track.profile(car.spec.profileSpec(0.97, 'line'));
      };
      const row = (k) => {
        const info = APEX.SETUP_INFO[k];
        const val = h('span.num', String(setup[k]));
        return h('div.slider-row', { style: { gridTemplateColumns: '110px 1fr 34px' } }, h('label', info.name), h('input', { type: 'range', min: info.min, max: info.max, value: setup[k], oninput: (e) => { setup[k] = +e.target.value; val.textContent = setup[k]; }, onchange: rebuild }), val);
      };
      return h('div.programme', { style: { borderLeftColor: 'var(--red)' } }, h('div.eyebrow', 'Setup changes'), row('fwing'), row('rwing'), row('bias'), h('div.faint', 'Applies when you leave the garage. Full setup lives in the Garage screen.'));
    }

    _sessionTable() {
      const s = this.session;
      s._order();
      const rows = s.order.slice(0, 22).map((c, k) => {
        const t = s._bestOf(c);
        return h('tr', { class: c === this.player ? 'me' : '' }, h('td', String(k + 1)), h('td', h('span.tbar', { style: { background: c.team.colour } }), c.code), h('td.num', isFinite(t) ? U.fmtLap(t) : '—'));
      });
      return h('div.mini-table', h('table', h('tbody', rows)));
    }

    _endPrompt(kind) {
      if (this.done || this.prompted === kind) return;
      this.prompted = kind;
      const s = this.session;
      if (kind === 'session') {
        // quali/practice: player's run is over; finish the session
        if (!s.finished) setTimeout(() => { if (!s.finished) s.simulateRest(); }, 1200);
        return;
      }
      this._clearOverlay();
      const box = h('div.end-prompt.card',
        h('h2', kind === 'retired' ? 'Retired' : 'Race complete'),
        h('p.muted', kind === 'retired' ? 'Your race is over. Watch the rest at high speed or jump to the results.' : 'The rest of the field is still finishing.'),
        h('div.row.gap',
          h('button.btn.primary', { onclick: () => { this.ff = 8; this._clearOverlay(); } }, 'Fast-forward ▸▸'),
          h('button.btn', { onclick: () => this._simulateToEnd() }, 'Skip to results'),
        ));
      this.overlay.appendChild(box);
    }

    _simulateToEnd() {
      const s = this.session;
      this._clearOverlay();
      let guard = 0;
      while (!s.finished && guard++ < 60 * 60 * 20) s.update(STEP);
      if (!s.finished) s._complete && s._complete();
    }

    pause() {
      if (this.done) return;
      this.paused = true;
      APEX.Audio.quiet();
      const s = this.session;
      const canRestart = !!this.cb.onRestart;
      const menu = h('div.pause-menu.card',
        h('div.eyebrow', 'Paused'),
        h('h2', s.circuit.gp),
        h('div.col.gap',
          h('button.btn.primary', { onclick: () => this.resume() }, 'Resume'),
          s.kind === 'race' && this.player && !this.player.retired ? h('button.btn', { onclick: () => this._strategyPanel() }, 'Strategy & pit plan') : null,
          h('button.btn', { onclick: () => this._quickSettings() }, 'Camera & assists'),
          canRestart ? h('button.btn', { onclick: () => { this.destroy(); this.cb.onRestart(); } }, 'Restart session') : null,
          s.kind === 'race' && this.player && !this.player.retired ? h('button.btn', { onclick: () => { this.resume(); s._retire(this.player, 'Retired by driver'); } }, 'Retire from race') : null,
          h('button.btn.danger', { onclick: () => { if (s.kind === 'race' && this.cb.mustFinish) { this.resume(); this._simulateToEnd(); } else { this.destroy(); if (this.cb.onQuit) this.cb.onQuit(); } } }, this.cb.mustFinish ? 'Simulate to the end' : 'Quit to menu'),
        ),
        h('div.keys', this._keyHelp()));
      this._clearOverlay();
      this.overlay.appendChild(h('div.pause-backdrop', menu));
    }
    resume() { this.paused = false; this._clearOverlay(); this.last = performance.now(); if (this.player && this.player.inGarage && this.session.kind !== 'race') this._garagePanel(); }

    _keyHelp() {
      const I = APEX.Input;
      const k = (a) => I.binds[a].map((c) => I.keyName(c)).join(' / ');
      return h('div.keyhelp', [['Drive', `${k('accel')} · ${k('brake')} · ${k('left')} · ${k('right')}`], ['Boost / Overtake', k('boost')], ['Straight Mode (aero)', k('aero')], ['Pit request', k('pit')], ['Next tyre', k('tyre')], ['Camera', k('camera')], ['Racing line', k('line')], ['Reset car', k('reset')]].map(([a, b]) => h('div', h('span', a), h('b', b))));
    }

    _strategyPanel() {
      const car = this.player, s = this.session;
      const panel = h('div.pause-menu.card',
        h('div.eyebrow', 'Strategy'),
        h('h2', 'Pit plan'),
        h('p.muted', `Lap ${Math.max(1, car.lap)}/${s.totalLaps} · ${APEX.TYRES[car.compound].name}s, ${car.tyreAge} laps old, ${Math.round((1 - Math.max(...car.tyreWear)) * 100)}% life left · stops ${car.pitStops}`),
        car.plan ? h('p', 'Engineer plan: ' + car.plan.stints.map((st) => `${APEX.TYRES[st[0]].name} (${st[1]} laps)`).join(' → ')) : null,
        s.mandatory ? h('p.muted', 'Dry race: you must use two different dry compounds.') : null,
        h('div.eyebrow', 'Next compound'),
        h('div.seg', ['S', 'M', 'H', 'I', 'W'].map((c) => h('button.tyre-btn' + (car.nextCompound === c ? '.on' : ''), { onclick: (e) => { car.nextCompound = c; U.$$('.tyre-btn', e.target.closest('.seg')).forEach((x) => x.classList.remove('on')); e.target.closest('button').classList.add('on'); } }, h('span.tyre-dot', { style: { background: APEX.TYRES[c].color } }, c), APEX.TYRES[c].name))),
        h('div.row.gap',
          h('button.btn.primary', { onclick: () => { car.wantPit = true; s.say('engineer', `Box this lap for ${APEX.TYRES[car.nextCompound || 'H'].name}s.`, null); this.resume(); } }, 'Box this lap'),
          h('button.btn', { onclick: () => { car.wantPit = false; this.resume(); } }, 'Stay out'),
          h('button.btn', { onclick: () => this.pause() }, 'Back')));
      this._clearOverlay();
      this.overlay.appendChild(h('div.pause-backdrop', panel));
    }

    _quickSettings() {
      const st = this.settings;
      const sel = (label, value, opts, on) => h('label.field', h('span', label), h('select', { onchange: (e) => on(e.target.value) }, opts.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value) }, t))));
      const panel = h('div.pause-menu.card',
        h('div.eyebrow', 'Settings'), h('h2', 'Camera & assists'),
        sel('Camera', this.renderer.cam.mode, [['tv', 'Broadcast (angled)'], ['high', 'High'], ['chase', 'Chase'], ['overhead', 'Overhead']], (v) => { this.renderer.cam.mode = v; st.camera = v; }),
        sel('Racing line', st.racingLine, [['off', 'Off'], ['corners', 'Corners only'], ['full', 'Full']], (v) => { st.racingLine = v; }),
        sel('Traction control', st.assists.tc, [[0, 'Off'], [1, 'Medium'], [2, 'Full']], (v) => { st.assists.tc = +v; if (this.player) this.player.assists.tc = +v; }),
        sel('ABS', st.assists.abs ? 1 : 0, [[1, 'On'], [0, 'Off']], (v) => { st.assists.abs = v === '1'; if (this.player) this.player.assists.abs = st.assists.abs; }),
        sel('Steering assist', st.assists.steer ? 1 : 0, [[1, 'On'], [0, 'Off']], (v) => { st.assists.steer = v === '1'; if (this.player) this.player.assists.steer = st.assists.steer; }),
        sel('Radio voice', st.volume.voice ? 1 : 0, [[1, 'On'], [0, 'Off']], (v) => { st.volume.voice = v === '1'; APEX.Audio.setVolumes(st.volume); }),
        h('div.row.gap', h('button.btn.primary', { onclick: () => { APEX.Save.write(); this.pause(); } }, 'Done')));
      this._clearOverlay();
      this.overlay.appendChild(h('div.pause-backdrop', panel));
    }

    _finish() {
      if (this.done) return;
      this.done = true;
      const s = this.session;
      const res = s.results();
      const pl = this.player;
      // pace ratio for the career skill estimate: player's best vs. the median AI best
      let paceRatio = null;
      if (pl && isFinite(pl.bestLap)) {
        const ai = s.cars.filter((c) => c.ai && isFinite(c.bestLap)).map((c) => c.bestLap).sort((a, b) => a - b);
        if (ai.length) paceRatio = pl.bestLap / ai[Math.floor(ai.length / 2)];
      }
      const ctx = { stats: s.stats, contacts: this.contacts, paceRatio, session: s };
      setTimeout(() => {
        this.destroy();
        if (this.cb.onFinish) this.cb.onFinish(res, ctx);
      }, s.kind === 'race' ? 600 : 200);
    }

    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      cancelAnimationFrame(this._raf);
      window.removeEventListener('resize', this._resize);
      APEX.Audio.quiet();
      APEX.Input.active = false;
      APEX.Save.write();
      this.root.remove();
      document.body.classList.remove('racing');
    }
  }
  APEX.RaceView = RaceView;
})();
