/* APEX — Session: runs a practice, qualifying segment, sprint, Grand Prix or time trial.
 * Owns the cars, timing (laps, sectors, 10 m mini-sectors for live gaps), the start procedure,
 * pit stops, tyre strategy, weather, Overtake Mode detection, slipstream, race control (track
 * limits, collisions, unsafe releases, yellow flags, Safety Car / VSC, retirements), engineer radio
 * and final classification. It has no DOM dependencies so it can be simulated headless. */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const U = APEX.U;
  const MINI = 10;

  /* ---------------- weather ---------------- */
  class Weather {
    constructor(circuit, rng, mode, duration) {
      this.rng = rng;
      this.duration = Math.max(60, duration);
      this.events = [];
      const add = (start, len, peak) => this.events.push({ t0: start * this.duration, t1: (start + len) * this.duration, peak });
      mode = mode || 'auto';
      if (mode === 'auto') {
        if (rng() < circuit.rain) {
          if (rng() < 0.35) add(-0.2, 0.2 + rng() * 0.9, 0.35 + rng() * 0.6);
          else add(0.15 + rng() * 0.55, 0.15 + rng() * 0.4, 0.3 + rng() * 0.65);
        }
      } else if (mode === 'light') add(-0.1, 2, 0.4);
      else if (mode === 'heavy') add(-0.1, 2, 0.9);
      else if (mode === 'changing') add(0.25 + rng() * 0.2, 0.3 + rng() * 0.2, 0.55 + rng() * 0.35);
      this.rain = this.rainAt(0);
      this.W = this.rain > 0.05 ? Math.min(1, this.rain * 1.1) : 0;
      this.temp = circuit.temp;
      this.forecastNoted = false;
    }
    rainAt(t) {
      let r = 0;
      for (const e of this.events) {
        if (t < e.t0 || t > e.t1) continue;
        const edge = Math.min(t - e.t0, e.t1 - t);
        r = Math.max(r, e.peak * U.smoothstep(0, this.duration * 0.04, edge));
      }
      return r;
    }
    /** seconds until rain starts (or null) */
    rainIn(t) {
      for (const e of this.events) if (e.t0 > t) return e.t0 - t;
      return null;
    }
    update(dt, t) {
      this.rain = this.rainAt(t);
      const target = this.rain > 0.02 ? Math.min(1, this.rain * 1.15) : 0;
      const scale = 600 / this.duration; // compress weather for short sessions
      if (this.W < target) this.W = Math.min(target, this.W + dt * 0.012 * (0.4 + this.rain) * Math.max(1, scale * 0.6));
      else this.W = Math.max(target, this.W - dt * 0.0022 * Math.max(1, scale * 0.6));
    }
    get label() {
      if (this.rain > 0.6) return 'Heavy rain';
      if (this.rain > 0.15) return 'Light rain';
      if (this.W > 0.25) return 'Wet track';
      if (this.W > 0.05) return 'Drying';
      return 'Dry';
    }
  }
  APEX.Weather = Weather;

  /* ---------------- session ---------------- */
  class Session extends U.Emitter {
    constructor(cfg) {
      super();
      this.cfg = cfg;
      this.kind = cfg.kind; // race | quali | practice | timetrial
      this.sprint = !!cfg.sprint;
      this.track = APEX.getTrack(cfg.circuitId);
      this.circuit = this.track.c;
      this.rng = U.rng(cfg.seed || (Date.now() & 0xffffff));
      this.difficulty = cfg.difficulty != null ? cfg.difficulty : 50;
      this.errorScale = cfg.errorScale != null ? cfg.errorScale : 1;
      this.totalLaps = cfg.laps || 5;
      this.duration = cfg.duration || 600; // quali/practice seconds
      this.time = 0; this.raceTime = 0;
      this.phase = this.kind === 'race' ? 'grid' : 'green';
      this.startLights = 0; this.lightsOut = false;
      this.messages = [];
      this.flags = { yellow: [], sc: false, vsc: false };
      this.sc = null;
      this.finished = false;
      this.leaderFinished = false;
      this.showLine = cfg.racingLine || false;
      this.labels = cfg.labels !== false;
      const expectDur = this.kind === 'race' ? this.totalLaps * 95 : this.duration;
      this.weather = new Weather(this.circuit, this.rng, cfg.weather || 'auto', expectDur);
      this.fullLaps = this.circuit.laps;
      this.wearMul = this.kind === 'race' ? U.clamp((this.fullLaps / this.totalLaps) * 0.85, 1, 5) * (cfg.tyreWear || 1) : this.kind === 'quali' ? 1.5 : 2.2;
      this.mandatory = this.kind === 'race' && !this.sprint && cfg.mandatory !== false && this.totalLaps >= 8;
      this.cars = [];
      this.order = [];
      this.fastest = null;
      this.bestSectors = [Infinity, Infinity, Infinity];
      this.overtakes = 0;
      this.stats = { overtakes: 0, positionsLost: 0, contacts: 0, maxPos: 99 };
      this._buildCars();
      this._calibrate();
      this._strategies();
      this._lastOrder = null;
      this._msgCool = {};
      if (this.kind !== 'race') this._qualiSetup();
    }

    /* ----- setup ----- */
    _buildCars() {
      const tr = this.track;
      this.cfg.entries.forEach((e, k) => {
        const team = e.team || APEX.teamById(e.teamId);
        const driver = e.driver || APEX.driverById(e.driverId);
        const spec = APEX.buildSpec(e.perf || team.perf, e.upgrades, e.setup, this.circuit);
        const car = new APEX.Car({
          id: driver.id, driver, team, spec, isPlayer: !!e.isPlayer,
          number: e.number || driver.number, code: driver.code, tcamYellow: !!e.tcamYellow,
          assists: e.isPlayer ? Object.assign({ tc: 1, abs: true, steer: true }, this.cfg.assists || {}) : { tc: 1, abs: true, steer: true },
        });
        car.entry = e;
        car.livery = e.livery || null;
        car.helmet = e.helmet || driver.helmet;
        car.teamText = e.teamText || null;
        car.relFactor = spec.relFactor;
        car.ambient = this.weather.temp;
        car.weatherW = this.weather.W;
        car.wearMul = this.wearMul;
        car.sprite = () => APEX.CarArt.sprite({ team, number: car.number, tcamYellow: car.tcamYellow, compound: car.compound, damage: car.damage, helmet: car.helmet, livery: car.livery, teamText: car.teamText, open: car.straightMode, rainLight: this.weather.W > 0.2 });
        // race state
        car.lap = 0; car.lapDist = 0; car.pos = k + 1; car.grid = e.grid || k + 1;
        car.bestLap = Infinity; car.lastLap = null; car.lapStart = null; car.lapValid = true;
        car.sectors = [null, null, null]; car.curSectors = [null, null, null]; car.bestSec = [Infinity, Infinity, Infinity];
        car.sectorStart = null;
        car.pitStops = 0; car.inPit = false; car.wantPit = false; car.nextCompound = null;
        car.compoundsUsed = new Set();
        car.penalty = 0; car.penaltyServed = 0; car.penalties = []; car.strikes = 0;
        car.mini = new Float64Array(Math.ceil(tr.L / MINI) + 2).fill(-1);
        car.miniLap = new Int16Array(car.mini.length).fill(-99);
        car.finished = false; car.finishTime = null; car.totalTime = 0;
        car.gapAhead = null; car.gapLeader = null; car.dnf = null;
        car.otEnergy = 0; car.otUntil = -1;
        car.lapsLed = 0; car.overtakesMade = 0;
        car.fuel = this.kind === 'race' ? Math.min(70, 1.05 * this.totalLaps * tr.L / 5000) : 15;
        car.isRival = !!(this.cfg.rivals && this.cfg.rivals.includes(driver.id));
        if (!car.isPlayer) {
          car.ai = new APEX.AIDriver(car, this);
          if (car.isRival) car.ai.rivalBoost = 12;
        }
        const comp = e.compound || (this.weather.W > 0.65 ? 'W' : this.weather.W > 0.25 ? 'I' : 'M');
        car.setTyres(comp, this.kind === 'race' ? 72 : 70);
        car.compoundsUsed.add(comp);
        this.cars.push(car);
        if (car.isPlayer) this.player = car;
      });
      this.cars.forEach((c) => { c.wearScale = this._wearScale(c.compound); });
      // mechanical failure schedule (races only)
      if (this.kind === 'race') {
        const raceSec = this.totalLaps * 95;
        for (const car of this.cars) {
          const p = 0.035 * car.relFactor * (this.circuit.temp > 28 ? 1.3 * car.spec.heatFail : 1) * Math.min(1, this.totalLaps / 30 + 0.25);
          if (this.rng() < p) car.failAt = (0.1 + this.rng() * 0.85) * raceSec;
        }
      }
      this.lineProfile = this.player ? this.track.profile(this.player.spec.profileSpec(0.97, 'line')) : null;
    }

    _wearScale(comp) {
      const T = APEX.TYRES[comp];
      const abr = U.lerp(0.72, 1.3, (this.circuit.abr - 1) / 4);
      const lapRef = this.track.L / 58;
      return (0.74 * abr) / (T.life * lapRef * 1.25);
    }

    /** measure how close a real AI lap gets to its profile on this circuit */
    _calibrate() {
      const tr = this.track;
      const key = tr.c.id;
      Session.calib = Session.calib || {};
      if (Session.calib[key]) { this.calib = Session.calib[key]; return; }
      const team = APEX.teamById('rb');
      const drv = APEX.driverById('lawson');
      const car = new APEX.Car({ id: 'calib', driver: drv, team, spec: APEX.buildSpec(team.perf, {}, {}, this.circuit), assists: { tc: 1, abs: true } });
      const fake = { track: tr, kind: 'timetrial', phase: 'green', raceTime: 99, difficulty: 100, errorScale: 0, weather: { W: 0 }, neighbours: () => [] };
      car.ai = new APEX.AIDriver(car, fake);
      car.setTyres('M', 95); car.wearScale = 0;
      const sl = tr.slots[0];
      car.place(sl.x, sl.y, sl.ang, 0); car.startD = sl.d;
      const dt = 1 / 120;
      let t = 0, lastS = null, start = null, lap = null;
      while (t < 400 && lap == null) {
        car.ai.update(dt); car.step(dt, tr); t += dt; car.events.length = 0;
        const s = car.trackPos.s;
        if (lastS != null && lastS > tr.L - 80 && s < 80) { if (start == null) start = t; else lap = t - start; }
        lastS = s;
      }
      const ratio = lap ? U.clamp(lap / car.ai.profile.lapTime, 1.0, 1.2) : 1.08;
      this.calib = Session.calib[key] = { ratio };
    }

    /** expected lap time for a car/driver (used for simulated quali times and strategy) */
    expectedLap(car, quali) {
      const ai = car.ai || new APEX.AIDriver(car, this);
      return ai.profile.lapTime * this.calib.ratio * (quali ? 0.997 : 1.0);
    }

    _strategies() {
      if (this.kind !== 'race') return;
      const laps = this.totalLaps;
      for (const car of this.cars) {
        const life = (c) => (APEX.TYRES[c].life / this.wearMul) * U.lerp(1.3, 0.75, (this.circuit.abr - 1) / 4) * (0.85 + car.driver.r.tyre / 400);
        let plan;
        if (this.weather.W > 0.25) plan = { stints: [[car.compound, laps]] };
        else if (!this.mandatory && life('M') >= laps * 0.95) plan = { stints: [[car.compound, laps]] };
        else if (life('M') + life('H') >= laps * 1.05) {
          const startSoft = this.rng() < 0.3 && car.grid <= 12;
          const a = startSoft ? 'S' : 'M', b = 'H';
          const l1 = Math.max(1, Math.min(laps - 1, Math.round(Math.min(life(a) * 0.92, laps * (startSoft ? 0.36 : 0.45)) + (this.rng() - 0.5) * 2)));
          plan = { stints: [[a, l1], [b, laps - l1]] };
        } else {
          const l1 = Math.max(1, Math.round(laps * 0.3)), l2 = Math.max(1, Math.round(laps * 0.35));
          plan = { stints: [['M', l1], ['H', l2], ['M', Math.max(1, laps - l1 - l2)]] };
        }
        car.plan = plan;
        car.stint = 0;
        if (!car.isPlayer && this.weather.W <= 0.25) {
          car.setTyres(plan.stints[0][0], 72);
          car.compoundsUsed = new Set([plan.stints[0][0]]);
        }
        car.wearScale = this._wearScale(car.compound);
      }
      if (this.player && this.player.plan) {
        const p = this.player.plan.stints;
        this.player.nextCompound = p[1] ? p[1][0] : (this.player.compound === 'H' ? 'M' : 'H');
      }
    }

    _qualiSetup() {
      // AI traffic + simulated laps; the player starts in the garage
      const tr = this.track;
      const ai = this.cars.filter((c) => !c.isPlayer);
      const onTrack = this.kind === 'timetrial' ? [] : U.shuffle(ai.slice(), this.rng).slice(0, Math.min(7, ai.length));
      for (const car of ai) {
        car.simRuns = [];
        if (onTrack.includes(car)) {
          car.qState = 'out';
          const s = this.rng() * tr.L;
          const pt = tr.pointAt(s, tr.rlo[tr.idx(s)]);
          car.place(pt.x, pt.y, pt.ang, 30);
          car.trackPos.i = -1;
          car.lap = 1; car.lapStart = null;
          car.ai.push = 0.84;
          car.pushing = false;
        } else {
          car.hidden = true; car.qState = 'garage';
          const base = this.expectedLap(car, true);
          const runs = this.kind === 'practice' ? 3 : 2;
          for (let r = 0; r < runs; r++) {
            const tt = this.duration * (0.2 + 0.7 * ((r + 0.2 + this.rng() * 0.6) / runs));
            const cons = car.driver.r.cons;
            const noise = Math.abs(this.rng.gauss()) * (0.004 + (100 - cons) * 0.00025) + (this.kind === 'practice' ? 0.006 + this.rng() * 0.01 : 0);
            const evo = (runs - r) * 0.0015;
            car.simRuns.push({ t: tt, lap: base * (1 + noise + evo) });
          }
        }
      }
      if (this.player) this._toGarage(this.player);
    }

    _toGarage(car) {
      car.inGarage = true; car.inPit = false; car.hidden = false;
      const u = this.track.pit.boxes[car.team.id] || this.track.pit.len / 2;
      const p = this.track.pitPoint(u, 3.8);
      car.place(p.x, p.y, p.ang, 0);
      car.pitU = u;
      car.pitState = 'garage';
      car.lapStart = null;
    }

    /** player leaves the garage */
    leaveGarage(compound) {
      const car = this.player;
      if (!car || !car.inGarage) return;
      if (compound) { car.setTyres(compound, 70); car.compoundsUsed.add(compound); car.wearScale = this._wearScale(compound); }
      car.inGarage = false;
      car.inPit = true; car.pitState = 'release'; car.pitTimer = 0; car.pitU0 = car.pitU; car.pitSpeed = 0;
      car.lapValid = false; car.outLap = true;
      this.say('engineer', `Out you go. ${APEX.TYRES[car.compound].name}s on. Build tyre temperature on the out-lap.`, 'go');
    }

    /* ----- messaging ----- */
    say(kind, text, key, cool = 12) {
      if (key) {
        const t = this._msgCool[key];
        if (t != null && this.time - t < cool) return;
        this._msgCool[key] = this.time;
      }
      const m = { kind, text, t: this.time };
      this.messages.push(m);
      if (this.messages.length > 40) this.messages.shift();
      this.emit('msg', m);
    }

    /* ----- queries ----- */
    neighbours(car, ahead, behind) {
      const out = [];
      const tr = this.track, L = tr.L;
      for (const o of this.cars) {
        if (o === car || o.hidden || o.inPit || o.inGarage) continue;
        let ds = o.trackPos.s - car.trackPos.s;
        if (ds > L / 2) ds -= L; else if (ds < -L / 2) ds += L;
        if (ds <= ahead && ds >= -behind) out.push({ car: o, ds });
      }
      return out;
    }

    /* ======================= main step ======================= */
    update(dt) {
      if (this.finished) return;
      const sub = 2, h = dt / sub;
      this.time += dt;
      this._phase(dt);
      this.weather.update(dt, this.kind === 'race' ? this.raceTime : this.time);
      for (const car of this.cars) {
        car.weatherW = Math.min(1, this.weather.W + (Math.abs(car.trackPos.d - this.track.rlo[Math.max(0, car.trackPos.i)]) > 2.5 ? 0.12 : 0));
        if (car.inGarage) continue;
        if (car.inPit) { this._pitMove(car, dt); continue; }
        if (car.ai && !car.hidden) car.ai.update(dt);
        this._caps(car);
      }
      for (let k = 0; k < sub; k++) {
        for (const car of this.cars) {
          if (car.inPit || car.inGarage || car.hidden) continue;
          if (car.frozen) {
            car.vx = car.vy = car.r = 0; car.speed = 0; car.u = 0;
            car.rpm = U.smoothTo(car.rpm, 4200 + 7600 * (car.in.throttle || (car.ai ? 0.45 + 0.2 * Math.sin(this.time * 3 + car.number) : 0)), 8, h);
            car.throttle = car.in.throttle; car.updateSurfaces(this.track); continue;
          }
          car.step(h, this.track);
        }
        this._collisions();
      }
      if (this.sc && this.sc.active) this._scMove(dt);
      for (const car of this.cars) this._timing(car, dt);
      this._order();
      this._raceControl(dt);
      this._systems(dt);
      if (this.kind === 'race') this._strategy(dt);
      else this._qualiTick(dt);
      this._engineer(dt);
      this._finishCheck(dt);
    }

    _phase(dt) {
      if (this.kind !== 'race') return;
      if (this.phase === 'grid') {
        this.gridT = (this.gridT || 0) + dt;
        for (const c of this.cars) c.frozen = true;
        if (this.gridT > (this.cfg.gridTime || 3)) { this.phase = 'lights'; this.lightT = 0; this.say('control', 'Formation lap complete — cars on the grid.'); }
        return;
      }
      if (this.phase === 'lights') {
        this.lightT += dt;
        const n = Math.min(5, Math.floor(this.lightT / 1.0) + 1);
        if (n !== this.startLights) { this.startLights = n; this.emit('light', n); }
        for (const c of this.cars) c.frozen = true;
        if (!this.holdT) this.holdT = 5 + 0.3 + this.rng() * 2.4;
        if (this.lightT >= this.holdT) {
          this.phase = 'green'; this.lightsOut = true; this.raceTime = 0;
          for (const c of this.cars) c.frozen = false;
          this.emit('lightsout');
          this.say('control', 'LIGHTS OUT AND AWAY WE GO!');
        }
        return;
      }
      if (this.phase === 'green' || this.phase === 'sc' || this.phase === 'vsc' || this.phase === 'chequered') this.raceTime += dt;
    }

    /** speed caps for flags, SC, VSC, pit limiter, quali push state */
    _caps(car) {
      car.capSpeed = 0;
      const prof = car.ai ? car.ai.profile.v : this.lineProfile ? this.lineProfile.v : null;
      if (this.phase === 'vsc' && prof) car.capSpeed = prof[car.trackPos.i] * 0.62;
      if (this.phase === 'sc' && this.sc && prof) {
        const ahead = this._carAheadOnRoad(car);
        const vsc = prof[car.trackPos.i] * 0.8;
        if (ahead && ahead.gap < 60) car.capSpeed = Math.max(5, Math.min(vsc, ahead.car.speed + (ahead.gap - 16) * 0.5));
        else car.capSpeed = vsc;
      }
      // local yellow: lift
      for (const y of this.flags.yellow) {
        const d = this.track.fwd(car.trackPos.s, y.s);
        if (d < 180 || d > this.track.L - 40) { if (prof) car.capSpeed = car.capSpeed ? Math.min(car.capSpeed, prof[car.trackPos.i] * 0.88) : prof[car.trackPos.i] * 0.88; }
      }
      if (car.isPlayer) car.limiter = car.capSpeed && this.cfg.assists && this.cfg.assists.flagLimiter ? car.capSpeed : 0;
    }

    _carAheadOnRoad(car) {
      let best = null;
      const ahead = this.sc && this.sc.active ? [{ car: this.sc.car, s: this.sc.s }] : [];
      for (const o of this.cars) if (o !== car && !o.retired && !o.hidden && !o.inPit && !o.inGarage) ahead.push({ car: o, s: o.trackPos.s });
      for (const a of ahead) {
        const g = this.track.fwd(car.trackPos.s, a.s);
        if (g > 0.5 && g < 300 && (!best || g < best.gap)) best = { car: a.car, gap: g };
      }
      return best;
    }

    _collisions() {
      const cs = this.cars;
      for (let a = 0; a < cs.length; a++) {
        const A = cs[a];
        if (A.inPit || A.inGarage || A.hidden || A.frozen) continue;
        for (let b = a + 1; b < cs.length; b++) {
          const B = cs[b];
          if (B.inPit || B.inGarage || B.hidden || B.frozen) continue;
          if (Math.abs(A.x - B.x) > 7 || Math.abs(A.y - B.y) > 7) continue;
          if (this.kind !== 'race' && !(A.isPlayer || B.isPlayer)) continue;
          const imp = APEX.Car.collide(A, B);
          if (imp > 1.5) this._contact(A, B, imp);
        }
      }
    }

    _contact(A, B, imp) {
      this.emit('contact', { a: A, b: B, imp });
      if (A.isPlayer || B.isPlayer) this.stats.contacts++;
      if (this.kind !== 'race' || this.phase === 'grid' || this.phase === 'lights') return;
      if (imp < 4) return;
      // fault: the car that is behind and hit with its front
      const behind = A.lapDist < B.lapDist ? A : B, front = behind === A ? B : A;
      const hitFront = behind.contact && behind.contact.where > 1;
      if (!hitFront) return;
      const key = behind.id + front.id;
      this._investigate = this._investigate || {};
      if (this._investigate[key] && this.time - this._investigate[key].t < 5) return;
      this._investigate[key] = { t: this.time, culprit: behind, victim: front, imp, victimPos: front.pos };
      if (behind.isPlayer || front.isPlayer) this.say('control', `Incident involving ${behind.code} and ${front.code} noted.`, 'inc' + key, 5);
    }

    _scMove(dt) {
      const sc = this.sc, tr = this.track;
      const i = tr.idx(sc.s);
      const prof = this.lineProfile ? this.lineProfile.v : null;
      const target = Math.min(62, (prof ? prof[i] : 45) * 0.72);
      sc.v = U.smoothTo(sc.v, target, 1.5, dt);
      sc.s = tr.wrapS(sc.s + sc.v * dt);
      const p = tr.pointAt(sc.s, tr.rlo[tr.idx(sc.s)]);
      sc.x = p.x; sc.y = p.y;
      const c = sc.car;
      c.x = p.x; c.y = p.y; c.yaw = p.ang; c.speed = sc.v; c.vx = Math.cos(p.ang) * sc.v; c.vy = Math.sin(p.ang) * sc.v;
      c.trackPos.s = sc.s; c.trackPos.i = tr.idx(sc.s); c.trackPos.d = tr.rlo[c.trackPos.i];
      if (sc.inThisLap && tr.fwd(sc.s, tr.pit.sEntry) < 15) {
        sc.active = false;
        this.say('control', 'Safety Car in — race leader controls the restart.');
        this.restartPending = true;
      }
    }

    /* ----- timing ----- */
    _timing(car, dt) {
      if (car.inGarage) return;
      const tr = this.track;
      const s = car.trackPos.s;
      const prev = car.prevS;
      car.prevS = s;
      if (prev == null) { car.lapDist = (car.lap - 1) * tr.L + s; return; }
      // mini-sectors
      let a = Math.floor(prev / MINI), b = Math.floor(s / MINI);
      const crossedLine = prev > tr.L - 150 && s < 150;
      const crossedBack = prev < 150 && s > tr.L - 150;
      if (!crossedBack && (b !== a)) {
        const lapNo = crossedLine ? car.lap + 1 : car.lap;
        if (crossedLine) { for (let k = a + 1; k < car.mini.length; k++) { car.mini[k] = this.time; car.miniLap[k] = car.lap; } a = -1; }
        for (let k = a + 1; k <= b; k++) { car.mini[k] = this.time; car.miniLap[k] = lapNo; }
      }
      // sectors
      const sec = (x) => (x < tr.sectors[0] ? 0 : x < tr.sectors[1] ? 1 : 2);
      if (!crossedLine && !crossedBack && sec(prev) !== sec(s) && sec(s) === sec(prev) + 1 && car.sectorStart != null) {
        const k = sec(prev);
        const st = this.time - car.sectorStart;
        car.curSectors[k] = st;
        car.sectorStart = this.time;
        this._sectorDone(car, k, st);
      }
      if (crossedBack) { car.lap -= 1; car.lapValid = false; car.lapStart = null; car.sectorStart = null; }
      if (crossedLine) this._crossLine(car);
      car.lapDist = (car.lap - 1) * tr.L + s;
      // overtake mode detection
      if (this.kind === 'race' && prev < tr.detection && s >= tr.detection && !crossedLine) this._detect(car);
      if (car.otUntil > 0 && car.lapDist > car.otUntil) { car.otEnergy = 0; car.otUntil = -1; }
    }

    _sectorDone(car, k, st) {
      if (!car.lapValid) return;
      if (st < car.bestSec[k]) car.bestSec[k] = st;
      if (st < this.bestSectors[k]) { this.bestSectors[k] = st; car.purple = car.purple || [0, 0, 0]; }
    }

    _crossLine(car) {
      const tr = this.track;
      const now = this.time;
      if (this.kind === 'race') {
        if (car.lap >= 1 && car.lapStart != null) {
          const lt = now - car.lapStart;
          car.lastLap = lt;
          car.curSectors[2] = car.sectorStart != null ? now - car.sectorStart : null;
          if (car.curSectors[2] != null) this._sectorDone(car, 2, car.curSectors[2]);
          car.sectors = car.curSectors.slice();
          if (lt < car.bestLap) car.bestLap = lt;
          if (lt > this.track.L / 110 && (!this.fastest || lt < this.fastest.time)) {
            const had = this.fastest;
            this.fastest = { time: lt, car };
            if (had && car.isPlayer) this.say('engineer', `Fastest lap! ${U.fmtLap(lt)}.`, 'fl', 20);
          }
          car.tyreAge++;
          if (car.pos === 1) car.lapsLed++;
          this.emit('lap', car);
        }
        car.lap++;
        car.lapStart = now; car.sectorStart = now; car.curSectors = [null, null, null];
        if (this.leaderFinished || (car.lap > this.totalLaps && this.phase !== 'grid')) {
          if (!car.finished && car.lap > 1) this._finishCar(car);
        }
        if (this.restartPending && car.pos === 1) { this.restartPending = false; this.phase = 'green'; this.say('control', 'GREEN FLAG — racing resumes!'); }
        if (this.sc && this.sc.active && car.pos === 1) {
          this.sc.lapsDone = (this.sc.lapsDone || 0) + 1;
          if (this.sc.lapsDone >= this.sc.laps && !this.sc.inThisLap) { this.sc.inThisLap = true; this.say('control', 'SAFETY CAR IN THIS LAP'); this.say('engineer', 'Safety car in this lap. Get ready for the restart.', 'scin'); }
        }
        if (car.isPlayer && car.lap === this.totalLaps && this.totalLaps > 1 && !car.finished) this.say('engineer', 'Final lap. Give it everything!', 'final', 999);
      } else {
        // quali / practice / time trial
        if (car.lapStart != null && !car.outLap) {
          const lt = now - car.lapStart;
          car.curSectors[2] = car.sectorStart != null ? now - car.sectorStart : null;
          if (car.lapValid) {
            if (car.curSectors[2] != null) this._sectorDone(car, 2, car.curSectors[2]);
            car.lastLap = lt;
            car.sectors = car.curSectors.slice();
            (car.progTyres = car.progTyres || new Set()).add(car.compound);
            car.validLaps = (car.validLaps || 0) + 1;
            const pb = lt < car.bestLap;
            if (pb) car.bestLap = lt;
            if (!this.fastest || lt < this.fastest.time) this.fastest = { time: lt, car };
            this.emit('lap', car);
            if (car.isPlayer) this.say('engineer', `${U.fmtLap(lt)}${pb ? ' — personal best' : ''}. ${this._qualiPosText(car)}`, null);
          } else {
            car.lastLap = lt;
            if (car.isPlayer) this.say('control', `Lap time deleted — track limits.`, null);
          }
          car.laps = (car.laps || 0) + 1;
        }
        car.outLap = false;
        car.lapValid = true;
        car.lapStart = now; car.sectorStart = now; car.curSectors = [null, null, null];
        car.lap++;
        if (this.timeUp && car.isPlayer) this._playerSessionDone();
        if (this.timeUp && !car.isPlayer && car.ai) { car.hidden = true; car.qState = 'done'; }
      }
      if (car.inPitLapPending) car.inPitLapPending = false;
    }

    _qualiPosText(car) {
      const list = this.cars.map((c) => ({ c, t: this._bestOf(c) })).filter((x) => isFinite(x.t)).sort((a, b) => a.t - b.t);
      const p = list.findIndex((x) => x.c === car) + 1;
      if (!p) return '';
      return `That's P${p}.`;
    }
    _bestOf(c) {
      let t = c.bestLap;
      if (c.simRuns) for (const r of c.simRuns) if (r.t <= this.time && r.lap < t) t = r.lap;
      return t;
    }

    _detect(car) {
      if (this.phase !== 'green' || car.lap < 2) return;
      const ahead = this._carAheadOnRoad(car);
      if (!ahead || ahead.car.isSC) return;
      const gapT = ahead.gap / Math.max(20, car.speed);
      if (gapT <= APEX.RULES.overtakeGap) {
        car.otEnergy = APEX.RULES.overtakeEnergy;
        car.otUntil = car.lapDist + this.track.L;
        if (car.isPlayer) this.say('engineer', 'Overtake Mode available — use it with Boost.', 'ot', 30);
      }
    }

    _order() {
      const L = this.track.L;
      if (this.kind === 'race') {
        const list = this.cars.slice().sort((a, b) => {
          if (a.finished && b.finished) return a.finishOrder - b.finishOrder;
          if (a.finished !== b.finished) {
            // a finished car is ahead unless the other is a lap+ ahead (impossible)
            return a.finished ? -1 : 1;
          }
          if (!!a.dnf !== !!b.dnf) return a.dnf ? 1 : -1;
          if (a.dnf && b.dnf) return b.lapDist - a.lapDist;
          return b.lapDist - a.lapDist;
        });
        list.forEach((c, k) => (c.pos = k + 1));
        this.order = list;
        // gaps
        const leader = list[0];
        for (let k = 0; k < list.length; k++) {
          const c = list[k];
          if (k === 0) { c.gapAhead = null; c.gapLeader = 0; continue; }
          const a = list[k - 1];
          c.gapAhead = this._gap(c, a);
          c.gapLeader = this._gap(c, leader);
          c.lapsDown = Math.floor((leader.lapDist - c.lapDist) / L);
        }
        if (this.phase === 'green' && leader && leader.lap >= 1) leader.lapsLed += 0; // counted on lap events
      } else {
        const list = this.cars.slice().sort((a, b) => this._bestOf(a) - this._bestOf(b));
        list.forEach((c, k) => (c.pos = k + 1));
        this.order = list;
      }
    }

    /** time gap of car `c` behind car `a` */
    _gap(c, a) {
      if (c.finished && a.finished) return c.finishTime - a.finishTime;
      if (c.dnf) return null;
      const k = Math.floor(c.trackPos.s / MINI);
      const t = a.mini[k];
      if (t < 0) return null;
      const lapsBehind = a.lapDist - c.lapDist;
      if (lapsBehind > this.track.L) return { laps: Math.floor(lapsBehind / this.track.L) };
      const frac = (c.trackPos.s - k * MINI) / Math.max(5, c.speed);
      return Math.max(0, this.time - t - frac);
    }

    /* ----- race control ----- */
    _raceControl(dt) {
      const tr = this.track;
      for (const car of this.cars) {
        if (car.inPit || car.inGarage || car.hidden || car.retired) continue;
        // track limits (at corners only)
        const i = car.trackPos.i;
        const recovering = car.spin || (car.ai && car.ai.recoverT > 0) || car.speed < 12 || Math.abs(car.trackPos.d) > tr.hw[i] + 4.5;
        const outside = Math.sign(car.trackPos.d) === -Math.sign(tr.k[i]);
        const wellOff = Math.min(Math.abs(car.dF), Math.abs(car.dR)) - 0.95 > tr.hw[i] + 0.45;
        if (car.allWheelsOff && wellOff && outside && !car.isSC && !recovering && Math.abs(tr.k[i]) > 1 / 400 && this.phase !== 'sc' && this.weather.W < 0.3) {
          if (!car.tlT || this.time - car.tlT > 4) {
            car.tlT = this.time;
            this._trackLimit(car);
          }
        }
        // stuck AI recovery (beached / facing a wall for too long)
        if (!car.isPlayer && (this.phase === 'green' || this.phase === 'chequered' || this.kind !== 'race')) {
          if (car.speed < 2) car.stuckT = (car.stuckT || 0) + dt; else car.stuckT = 0;
          car.progT = (car.progT || 0) + dt;
          if (car.progT > 12) { const moved = car.lapDist - (car.progD != null ? car.progD : car.lapDist); car.progD = car.lapDist; car.progT = 0; if (moved < 60 && !car.frozen) this._respawn(car); }
          if (car.stuckT > 7) this._respawn(car);
        }
        // contacts → crashes / damage
        for (const e of car.events) {
          if (!e || typeof e !== 'object') { if (e === 'puncture' && car.isPlayer) this.say('engineer', 'Puncture! Bring it back to the pits.', 'punct', 10); continue; }
          if (e.t === 'wall' && e.v > 9 && car.isPlayer) this.say('engineer', e.v > 16 ? 'Big hit! Are you okay? Check the damage.' : 'Contact with the wall — front wing damage.', 'wall', 6);
          if (e.t === 'crash' && !car.retired && this.kind === 'race') this._retire(car, 'Accident');
        }
      }
      // collision investigations
      if (this._investigate) {
        for (const key in this._investigate) {
          const inv = this._investigate[key];
          if (inv.done || this.time - inv.t < 2.5) continue;
          inv.done = true;
          const v = inv.victim, c = inv.culprit;
          const victimHurt = v.retired || v.spin || v.pos > inv.victimPos || (v.damage.fw > 0.4) || v.flat.some((f) => f);
          const severe = v.retired || v.spin || v.damage.fw > 0.4 || v.flat.some((f) => f);
          if (victimHurt && inv.imp > 6 && c.pos < (inv.victimPos + 3)) {
            const pen = v.retired ? 10 : 5;
            if ((c.isPlayer && (severe || v.pos > inv.victimPos)) || (!c.isPlayer && severe && this.rng() < 0.5)) this._penalise(c, pen, `Causing a collision with ${v.code}`);
          }
        }
      }
      // yellow flags expire / SC decisions for stopped cars
      this.flags.yellow = this.flags.yellow.filter((y) => this.time < y.until);
      // mechanical failures
      if (this.kind === 'race' && this.phase !== 'grid' && this.phase !== 'lights') {
        for (const car of this.cars) {
          if (car.failAt && !car.retired && !car.finished && this.raceTime > car.failAt) {
            car.failAt = null;
            const kinds = ['Power unit', 'Gearbox', 'Hydraulics', 'Brakes', 'Electrical', 'Cooling'];
            const why = kinds[Math.floor(this.rng() * kinds.length)];
            this._retire(car, why, true);
          }
        }
      }
    }

    _trackLimit(car) {
      if (this.kind !== 'race') {
        if (car.lapValid) { car.lapValid = false; if (car.isPlayer) this.say('control', 'Track limits — lap time will be deleted.', 'tl', 3); }
        return;
      }
      if (!car.isPlayer && this.rng() < 0.5) return; // the stewards don't see everything
      car.strikes++;
      const max = APEX.RULES.trackLimitStrikes;
      if (car.strikes < max) { if (car.isPlayer) this.say('control', `Track limits warning ${car.strikes}/${max}.`, null); }
      else if (car.strikes === max) { if (car.isPlayer) this.say('control', 'BLACK AND WHITE FLAG — final warning for track limits.', null); }
      else if ((car.strikes - max) % 3 === 1) this._penalise(car, 5, 'Track limits');
    }

    _penalise(car, sec, why) {
      car.penalty += sec;
      car.penalties.push({ sec, why });
      this.say('control', `${sec} SECOND TIME PENALTY — ${car.code} — ${why}`, null);
      if (car.isPlayer) this.say('engineer', `We have a ${sec}-second penalty: ${why.toLowerCase()}.`, null);
      this.emit('penalty', { car, sec, why });
    }

    _respawn(car) {
      const tr = this.track;
      const s = car.trackPos.s;
      const pt = tr.pointAt(s, U.clamp(car.trackPos.d, -tr.hw[car.trackPos.i] + 1.5, tr.hw[car.trackPos.i] - 1.5) * 0.6);
      car.place(pt.x, pt.y, pt.ang, 0);
      car.trackPos.i = -1;
      tr.project(car.x, car.y, -1, car.trackPos);
      car.stuckT = 0;
      if (car.ai) { car.ai.recoverT = 0; car.ai.bias = 0; }
    }

    _retire(car, why, mechanical) {
      if (car.retired || car.finished) return;
      car.retired = true; car.dnf = why;
      car.retireTime = this.time;
      car.in.throttle = 0;
      this.say('control', `${car.driver.name.toUpperCase()} (${car.code}) RETIRES — ${why}`, null);
      if (car.isPlayer) this.say('engineer', mechanical ? `We have a ${why.toLowerCase()} failure. Pull over and stop the car. I'm sorry.` : 'Box... no. The car is too damaged. Retire the car.', null);
      this.emit('retire', car);
      // flag decisions
      const onTrack = Math.abs(car.trackPos.d) < this.track.hw[car.trackPos.i] + 4;
      if (this.kind === 'race' && this.phase === 'green' && this.raceTime > 5) {
        const remain = this.totalLaps - (this.order[0] ? this.order[0].lap : 0);
        if (onTrack && remain > 2 && this.rng() < 0.75) this._deploySC(this.rng() < 0.6 && remain > 4 ? 'sc' : 'vsc');
        else this.flags.yellow.push({ s: car.trackPos.s, until: this.time + 40 });
      }
      setTimeout(() => {}, 0);
    }

    _deploySC(kind) {
      if (this.phase !== 'green' || this.totalLaps < 3) return;
      if (kind === 'vsc') {
        this.phase = 'vsc';
        this.vscUntil = this.raceTime + 30 + this.rng() * 30;
        this.say('control', 'VIRTUAL SAFETY CAR DEPLOYED');
        this.emit('vsc');
        return;
      }
      this.phase = 'sc';
      const leader = this.order[0];
      const s = this.track.wrapS(leader.trackPos.s + 120);
      const p = this.track.pointAt(s, 0);
      const scCar = { isSC: true, code: 'SC', x: p.x, y: p.y, yaw: p.ang, speed: 0, vx: 0, vy: 0, team: { id: 'sc', colour: '#ffb800' }, trackPos: { s, i: this.track.idx(s), d: 0 }, brake: 0, retired: false };
      const scTeam = { id: 'sc', name: 'SAFETY CAR', colour: '#ffb800', livery: { pattern: 'player', base: '#d9dde2', second: '#1a1a1a', accent: '#ffb800', wing: '#1a1a1a', wingText: '#ffb800', halo: '#1a1a1a', num: '#111', nose: '#d9dde2' }, shape: APEX.TEAMS[0].shape };
      scCar.sprite = () => APEX.CarArt.sprite({ team: scTeam, number: 'SC', compound: 'M', teamText: 'SAFETY CAR' });
      const remainLaps = this.totalLaps - (leader.lap || 0);
      this.sc = { active: true, s, v: 30, x: p.x, y: p.y, car: scCar, laps: Math.max(1, Math.min(1 + Math.floor(this.rng() * 2), remainLaps - 3)), lapsDone: 0, inThisLap: false };
      this.say('control', 'SAFETY CAR DEPLOYED');
      this.say('engineer', 'Safety car, safety car. Stay above the delta, no overtaking.', 'sc', 30);
      this.emit('sc');
    }

    /* ----- ERS / slipstream / misc per-car systems ----- */
    _systems(dt) {
      const tr = this.track;
      for (const car of this.cars) {
        if (car.inPit || car.inGarage || car.hidden || car.retired) { car.tow = 0; continue; }
        // slipstream
        let tow = 0;
        for (const o of this.cars) {
          if (o === car || o.inPit || o.hidden || o.inGarage || o.retired) continue;
          const g = tr.fwd(car.trackPos.s, o.trackPos.s);
          if (g > 4 && g < 60 && Math.abs(o.trackPos.d - car.trackPos.d) < 2.2) tow = Math.max(tow, 1 - (g - 4) / 56);
        }
        car.tow = U.smoothTo(car.tow, tow * (car.speed > 35 ? 1 : 0.3), 4, dt);
        car.fuel = Math.max(0, car.fuel - dt * 0.0105);
        if (car.contact) { car.contact.t += dt; if (car.contact.t > 0.5) car.contact = null; }
        car.events.length = 0;
        // retired cars pull off and are removed by marshals
        if (car.retired && this.time - car.retireTime > 9) car.hidden = true;
      }
      for (const car of this.cars) {
        if (car.retired && !car.hidden && this.time - car.retireTime > 9) car.hidden = true;
        if (car.retired) {
          car.in.throttle = 0; car.in.brake = 0.6;
          car.in.steer = U.clamp((car.trackPos.d > 0 ? 1 : -1) * 0.4, -1, 1);
        }
      }
      // VSC end
      if (this.phase === 'vsc' && this.raceTime > this.vscUntil) {
        if (!this.vscEnding) { this.vscEnding = true; this.vscGreen = this.raceTime + 6; this.say('control', 'VSC ENDING'); }
        else if (this.raceTime > this.vscGreen) { this.phase = 'green'; this.vscEnding = false; this.say('control', 'GREEN FLAG'); }
      }
      // SC restart once SC is in and leader crosses the line (handled in _crossLine)
      if (this.phase === 'sc' && this.sc && !this.sc.active && !this.restartPending) this.phase = 'green';
    }

    /* ----- pit lane ----- */
    _pitEntryCheck(car) {
      const tr = this.track, p = tr.pit;
      if (!car.wantPit || car.inPit) return;
      const prev = car._pitPrevS, s = car.trackPos.s;
      car._pitPrevS = s;
      if (prev == null) return;
      const crossed = tr.fwd(prev, p.sEntry) < tr.fwd(prev, s) && tr.fwd(prev, s) < 100;
      if (!crossed) return;
      const onSide = car.trackPos.d * p.side > -0.5;
      if (!onSide) { if (car.isPlayer) this.say('engineer', 'You missed the pit entry! Stay out, we go next lap.', 'misspit', 5); return; }
      if (this.phase === 'grid' || this.phase === 'lights') return;
      car.inPit = true; car.pitState = 'in'; car.pitU = 0;
      car.pitSpeed = Math.min(car.speed, 60);
      car.wantPit = false;
      this.emit('pitIn', car);
      if (car.isRival && !car.isPlayer && this.player) this.say('engineer', `Your rival ${car.driver.last} is in the pits.`, 'rivalpit' + car.id, 30);
    }

    _pitMove(car, dt) {
      const tr = this.track, p = tr.pit;
      const box = p.boxes[car.team.id];
      car.tow = 0;
      switch (car.pitState) {
        case 'in': case 'lane': case 'out': case 'release': {
          let target = p.limit;
          let lat = 0;
          if (car.pitState === 'in') {
            if (car.pitU < p.limitIn) target = U.lerp(car.pitSpeed, p.limit, U.clamp(car.pitU / p.limitIn, 0, 1));
            const toBox = box - car.pitU;
            if (toBox < 26) { target = Math.max(3, toBox * 0.75); lat = U.smoothstep(26, 4, toBox) * 3.8; }
            if (toBox <= 0.6) {
              if (this.kind !== 'race' && car.isPlayer) { this._toGarage(car); this.emit('garage', car); return; }
              car.pitState = 'stop'; car.pitTimer = 0; this._service(car);
            }
          } else if (car.pitState === 'release') {
            lat = 3.8 * U.smoothstep(10, 0, car.pitU - car.pitU0);
            target = Math.min(p.limit, 6 + (car.pitU - car.pitU0) * 0.9);
            if (car.pitU - car.pitU0 > 10) car.pitState = car.pitU > p.limitOut ? 'out' : 'lane';
          } else if (car.pitState === 'lane' && car.pitU > p.limitOut) car.pitState = 'out';
          if (car.pitState === 'out') {
            // accelerate out of the lane but never faster than the corner the exit feeds into
            if (p.exitV == null) {
              const prof = this.lineProfile || (this.cars.find((c) => c.ai) || {}).ai?.profile;
              let v = 60;
              if (prof) for (let u = 0; u < 140; u += 6) v = Math.min(v, prof.v[tr.idx(p.sExit + u)] * 0.72);
              p.exitV = Math.max(p.limit, v);
            }
            target = Math.min(p.exitV, p.limit + (car.pitU - p.limitOut) * 0.45);
          }
          car.pitSpeed = U.smoothTo(car.pitSpeed, target, 2.5, dt);
          car.pitU += car.pitSpeed * dt;
          const pt = tr.pitPoint(car.pitU, lat);
          car.x = pt.x; car.y = pt.y; car.yaw = pt.ang;
          car.vx = Math.cos(pt.ang) * car.pitSpeed; car.vy = Math.sin(pt.ang) * car.pitSpeed;
          car.speed = car.pitSpeed; car.u = car.pitSpeed; car.v = 0; car.r = 0;
          car.trackPos.s = pt.s; car.trackPos.i = tr.idx(pt.s); car.trackPos.d = p.side * (tr.hw[0] + 5);
          car.gear = Math.max(1, Math.min(3, Math.round(car.pitSpeed / 8))); car.rpm = 6500;
          car.throttle = 0.3; car.brake = 0;
          if (car.pitU >= p.len - 3) this._pitExit(car);
          break;
        }
        case 'stop': {
          car.speed = 0; car.vx = car.vy = 0; car.pitSpeed = 0;
          car.pitTimer += dt;
          if (car.pitTimer >= car.pitStopTime) {
            car.pitState = 'release'; car.pitU0 = car.pitU;
            // unsafe release check: another car approaching in the fast lane
            for (const o of this.cars) {
              if (o === car || !o.inPit || o.pitState === 'stop') continue;
              const d = car.pitU - o.pitU;
              if (d > 0 && d < 14 && this.rng() < 0.4 && this.kind === 'race') { this._penalise(car, 5, 'Unsafe release'); break; }
            }
            this.emit('pitRelease', car);
          }
          break;
        }
        case 'garage': default: break;
      }
    }

    _service(car) {
      const crew = car.team.perf.pit;
      let t = 2.1 + (100 - crew) * 0.025 + Math.abs(this.rng.gauss()) * 0.35;
      if (this.rng() < 0.04) { t += 2 + this.rng() * 6; if (car.isPlayer) this.say('engineer', 'Slow stop, sorry — problem with the front-left.', null); }
      if (car.damage.fw > 0.3) { t += 6.5; car.damage.fw = 0; }
      if (car.damage.rw > 0.3) { t += 8; car.damage.rw = 0; }
      const serve = car.penalty - car.penaltyServed;
      if (serve > 0 && this.kind === 'race') { t += serve; car.penaltyServed += serve; if (car.isPlayer) this.say('engineer', `Serving the ${serve}-second penalty.`, null); }
      car.pitStopTime = t;
      car.lastStopTime = t;
      if (this.kind === 'race') car.pitStops++;
      // tyres
      let comp = car.nextCompound;
      if (!comp) comp = this._aiNextCompound(car);
      car.setTyres(comp, 70);
      car.compoundsUsed.add(comp);
      car.wearScale = this._wearScale(comp);
      car.flat = [false, false, false, false];
      car.stint = (car.stint || 0) + 1;
      this.emit('pitStop', car);
      if (car.isPlayer && this.kind === 'race') this.say('engineer', `${APEX.TYRES[comp].name}s on. Stationary ${t.toFixed(1)}s.`, null);
      if (car.isPlayer && this.kind === 'race' && car.plan) {
        const nxt = car.plan.stints[car.stint + 1];
        car.nextCompound = nxt ? nxt[0] : (comp === 'H' ? 'M' : 'H');
      }
    }

    _aiNextCompound(car) {
      const W = this.weather.W;
      if (W > 0.7) return 'W';
      if (W > 0.28) return 'I';
      if (car.plan && car.plan.stints[(car.stint || 0) + 1]) return car.plan.stints[(car.stint || 0) + 1][0];
      const remain = this.totalLaps - car.lap;
      const used = car.compoundsUsed;
      if (this.mandatory && ![...used].some((c) => APEX.DRY.includes(c) && c !== car.compound)) return car.compound === 'H' ? 'M' : 'H';
      return remain < 10 ? 'S' : remain < 20 ? 'M' : 'H';
    }

    _pitExit(car) {
      const tr = this.track, p = tr.pit;
      car.inPit = false; car.pitState = null;
      const s = p.sExit;
      const d = p.side * (tr.hw[tr.idx(s)] - 1.6);
      const pt = tr.pointAt(s, d);
      car.place(pt.x, pt.y, pt.ang, Math.min(Math.max(16, car.pitSpeed), p.exitV || 40));
      car.trackPos.i = -1;
      tr.project(car.x, car.y, -1, car.trackPos);
      car.prevS = car.trackPos.s;
      if (this.kind !== 'race') { car.outLap = true; car.lapValid = false; }
      if (car.ai) { car.ai.bias = d - tr.rlo[tr.idx(s)]; car.ai.push = this.kind === 'race' ? 1 : 0.84; }
      this.emit('pitOut', car);
    }

    /* ----- AI race strategy ----- */
    _strategy(dt) {
      if (this.phase === 'grid' || this.phase === 'lights') return;
      this._stratT = (this._stratT || 0) + dt;
      for (const car of this.cars) this._pitEntryCheck(car);
      if (this._stratT < 0.5) return;
      this._stratT = 0;
      const W = this.weather.W;
      for (const car of this.cars) {
        if (car.isPlayer || car.retired || car.inPit || car.finished || car.wantPit) continue;
        const remain = this.totalLaps - car.lap + 1;
        if (remain <= 1) continue;
        const wear = Math.max(...car.tyreWear);
        const slick = APEX.DRY.includes(car.compound);
        const wetSkill = car.driver.r.wet;
        let want = false;
        const wetTrend = this.weather.rainAt(this.raceTime + 60) > 0.1;
        if (slick && W > 0.3 + (wetSkill - 85) * 0.004 && (wetTrend || W > 0.4)) want = this.rng() < 0.6;
        else if (car.compound === 'I' && W > 0.86 && remain > 3) want = this.rng() < 0.3;
        else if (car.compound === 'W' && W < 0.5 && remain > 2) want = this.rng() < 0.35;
        else if (!slick && W < 0.14 && !wetTrend && remain > 2) want = this.rng() < 0.45;
        else if (car.flat.some((f) => f) || car.damage.fw > 0.5) want = true;
        else if (W < 0.25 && slick) {
          const plan = car.plan && car.plan.stints[car.stint || 0];
          const planned = plan ? car.plan.stints.slice(0, (car.stint || 0) + 1).reduce((a, s) => a + s[1], 0) : 999;
          if (car.lap >= planned && remain > 1) want = true;
          if (wear > 0.86 && remain > 1) want = true;
          if (wear > 0.95) want = true;
          if ((this.phase === 'sc' || this.phase === 'vsc') && remain > 3 && plan && car.lap >= planned - Math.max(3, this.totalLaps * 0.3) && !car.scPitted) { want = this.rng() < 0.7; car.scPitted = true; }
          // mandatory compound safety net
          if (this.mandatory && remain <= 3 && car.compoundsUsed.size < 2 && slick) want = true;
        }
        if (want) { car.wantPit = true; car.nextCompound = null; }
      }
      // player strategy hints
      const pl = this.player;
      if (pl && !pl.retired && !pl.finished) {
        const wear = Math.max(...pl.tyreWear);
        if (wear > 0.6 && wear < 0.8) this.say('engineer', 'Tyres are starting to lose grip.', 'tyre60', 120);
        if (wear > 0.8) this.say('engineer', 'Your tyres are gone — box this lap? Press P to confirm.', 'tyre80', 60);
        const slick = APEX.DRY.includes(pl.compound);
        if (slick && W > 0.32) this.say('engineer', 'It is getting wet — intermediates would be faster now. Box, box?', 'gowet', 45);
        if (!slick && W < 0.15) this.say('engineer', 'Track is drying. Slicks would be quicker.', 'godry', 45);
      }
    }

    /* ----- quali / practice ----- */
    _qualiTick(dt) {
      const tr = this.track;
      for (const car of this.cars) this._pitEntryCheck(car);
      if (!this.timeUp && this.time >= this.duration) {
        this.timeUp = true;
        this.say('control', 'CHEQUERED FLAG — session over. Finish your lap.');
        if (this.player && (this.player.inGarage || this.player.inPit || this.player.outLap || this.player.lapStart == null)) this._playerSessionDone();
      }
      for (const car of this.cars) {
        if (!car.ai || car.qState === 'garage' || car.hidden) continue;
        // traffic cars cycle: out-lap -> push -> cool-down -> (box or go again)
        const prevPush = car.pushing;
        if (car.qState === 'out' && car.lapStart != null && !car.outLap && !car.pushing && car.lap >= 2) { car.qState = 'push'; }
        if (car.qState === 'out' && car.prevLapForState !== car.lap) { car.prevLapForState = car.lap; if (car.lap >= 2) car.qState = 'push'; }
        if (car.qState === 'push' && car.lastPushLap == null) car.lastPushLap = car.lap;
        if (car.qState === 'push' && car.lap > car.lastPushLap) { car.qState = 'cool'; car.lastPushLap = null; car.coolLap = car.lap; }
        if (car.qState === 'cool' && car.lap > car.coolLap) car.qState = 'push';
        car.pushing = car.qState === 'push';
        car.ai.push = car.pushing ? 1 : car.qState === 'out' ? 0.86 : 0.78;
        if (prevPush !== car.pushing) car.ai.updatePace();
        car.lapValid = car.lapValid && true;
      }
      // simulated runs appear on the timing screens as they happen
      for (const car of this.cars) {
        if (!car.simRuns) continue;
        for (const r of car.simRuns) {
          if (!r.shown && this.time >= r.t) {
            r.shown = true;
            if (r.lap < car.bestLap) car.bestLap = r.lap;
            car.lastLap = r.lap;
            if (!this.fastest || r.lap < this.fastest.time) this.fastest = { time: r.lap, car };
            this.emit('simlap', car);
          }
        }
      }
      void tr;
    }

    _playerSessionDone() {
      if (this.playerDone) return;
      this.playerDone = true;
      this.emit('playerDone');
    }

    /** finish the session now (player chose to skip the remainder) */
    simulateRest() {
      for (const car of this.cars) if (car.simRuns) for (const r of car.simRuns) if (!r.shown) { r.shown = true; if (r.lap < car.bestLap) car.bestLap = r.lap; }
      // physical traffic cars get one simulated lap as well
      for (const car of this.cars) {
        if (car.isPlayer || car.simRuns && car.simRuns.length) continue;
        const t = this.expectedLap(car, true) * (1 + Math.abs(this.rng.gauss()) * 0.006);
        if (t < car.bestLap) car.bestLap = t;
      }
      this.time = Math.max(this.time, this.duration);
      this._order();
      this.finished = true;
      this.emit('finished');
    }

    /* ----- engineer radio ----- */
    _engineer(dt) {
      const pl = this.player;
      if (!pl || pl.retired || pl.finished || this.kind !== 'race' || this.phase === 'grid' || this.phase === 'lights') return;
      this._engT = (this._engT || 0) + dt;
      if (this._engT < 1) return;
      this._engT = 0;
      if (this.phase !== 'green') {
        if (this._lastPos != null && pl.pos < this._lastPos && (this.phase === 'sc' || this.phase === 'vsc')) {
          const passed = this.order[pl.pos];
          if (passed && !passed.inPit && !passed.retired && !passed.hidden && !pl.inPit) this._penalise(pl, 5, 'Overtaking under Safety Car');
        }
        this._lastPos = pl.pos;
        // respect the SC / VSC delta
        if (pl.capSpeed && !pl.inPit && pl.speed > pl.capSpeed * 1.12 + 2) {
          pl.deltaViol = (pl.deltaViol || 0) + 1;
          if (pl.deltaViol === 3) this.say('control', 'Car ' + pl.number + ' — too fast under the ' + (this.phase === 'vsc' ? 'VSC' : 'Safety Car') + '. Respect the delta.', null);
          if (pl.deltaViol >= 7) { pl.deltaViol = 0; this._penalise(pl, 5, 'Failing to respect the ' + (this.phase === 'vsc' ? 'VSC' : 'Safety Car') + ' delta'); }
        } else if (pl.deltaViol) pl.deltaViol = Math.max(0, pl.deltaViol - 0.5);
        return;
      }
      const ahead = this.order[pl.pos - 2];
      if (ahead && typeof pl.gapAhead === 'number') {
        const prev = this._prevGapAhead;
        if (prev != null && pl.gapAhead < 1.6 && prev - pl.gapAhead > 0.08 && this._prevAheadId === ahead.id) this.say('engineer', `You're gaining on ${ahead.driver.last} — ${pl.gapAhead.toFixed(1)}s.`, 'gain', 25);
        this._prevGapAhead = pl.gapAhead; this._prevAheadId = ahead.id;
      }
      const behind = this.order[pl.pos];
      if (behind && typeof behind.gapAhead === 'number' && behind.gapAhead < 0.9) this.say('engineer', `${behind.driver.last} is ${behind.gapAhead.toFixed(1)}s behind. Defend.`, 'defend', 35);
      if (pl.soc < 0.5) this.say('engineer', 'Battery is low — harvest, lift a little earlier.', 'batt', 60);
      const rin = this.weather.rainIn(this.raceTime);
      if (rin != null && rin < 200 && rin > 20) {
        const lapsAway = Math.max(1, Math.round(rin / (this.expectedLap(pl.ai ? pl : this.cars.find((c) => c.ai), false) || 90)));
        this.say('engineer', `Rain expected in the next ${lapsAway} lap${lapsAway > 1 ? 's' : ''}.`, 'rainsoon', 400);
      }
      if (this.weather.rain > 0.1) this.say('engineer', 'It is raining now. Careful on the white lines.', 'raining', 300);
      // position change callouts
      if (this._lastPos != null && pl.pos < this._lastPos) {
        this.stats.overtakes += this._lastPos - pl.pos;
        this.say('engineer', pl.pos === 1 ? 'P1! You are leading the race!' : `Good move. P${pl.pos}.`, 'posgain', 6);
      } else if (this._lastPos != null && pl.pos > this._lastPos) this.stats.positionsLost += pl.pos - this._lastPos;
      this._lastPos = pl.pos;
      this.stats.maxPos = Math.min(this.stats.maxPos, pl.pos);
    }

    /* ----- finish ----- */
    _finishCar(car) {
      car.finished = true;
      car.finishTime = this.raceTime;
      car.lapsCompleted = car.lap - 1;
      this.finishCount = (this.finishCount || 0) + 1;
      car.finishOrder = this.finishCount;
      if (!this.leaderFinished) {
        this.leaderFinished = true;
        this.phase = 'chequered';
        this.chequerT = this.time;
        this.say('control', `CHEQUERED FLAG — ${car.driver.name.toUpperCase()} WINS!`);
        this.emit('chequered', car);
      }
      if (car.isPlayer) { this.say('engineer', car.finishOrder === 1 ? 'YES! P1! You won the race! Incredible!' : `Chequered flag. P${car.finishOrder}.`, null); this.emit('playerFinished', car); }
      if (car.ai) car.ai.push = 0.6;
    }

    _finishCheck(dt) {
      if (this.kind !== 'race') {
        if (this.timeUp) {
          const pl = this.player;
          const playerOut = !pl || this.playerDone;
          const aiBusy = this.cars.some((c) => c.ai && c.pushing && !c.hidden && c.qState === 'push');
          if (playerOut && (!aiBusy || this.time > this.duration + 150)) {
            this.simulateRest();
          }
        }
        if (this.kind === 'timetrial') return;
        return;
      }
      if (!this.leaderFinished) return;
      const running = this.cars.filter((c) => !c.finished && !c.dnf);
      if (!running.length || this.time - this.chequerT > 150) this._complete();
    }

    /** fast-forward the remaining field to the flag (player finished or retired) */
    fastForward() { this.ff = true; }

    _complete() {
      if (this.finished) return;
      // classify anyone still running by distance
      const L = this.track.L;
      const running = this.cars.filter((c) => !c.finished && !c.dnf).sort((a, b) => b.lapDist - a.lapDist);
      const leader = this.cars.find((c) => c.finishOrder === 1);
      for (const c of running) {
        c.finished = true;
        this.finishCount = (this.finishCount || 0) + 1;
        c.finishOrder = this.finishCount;
        c.lapsCompleted = Math.max(0, c.lap - 1);
        const lapsDown = leader ? Math.max(0, Math.floor(((leader.lapsCompleted || this.totalLaps) * L - c.lapDist) / L)) : 0;
        c.lapsDown = lapsDown;
        c.finishTime = this.raceTime + (lapsDown ? 0 : (leader ? (leader.lapDist - c.lapDist) / 60 : 0));
      }
      this.finished = true;
      this._order();
      this.emit('finished');
    }

    /* ----- results ----- */
    results() {
      const R = APEX.RULES;
      if (this.kind === 'race') {
        const leader = this.cars.find((c) => c.finishOrder === 1);
        const fin = this.cars.filter((c) => c.finished && !c.dnf).map((c) => {
          const unserved = Math.max(0, c.penalty - c.penaltyServed);
          let tyrePen = 0;
          if (this.mandatory && ![...c.compoundsUsed].some((x) => !APEX.DRY.includes(x)) && c.compoundsUsed.size < 2) { tyrePen = 30; c.penalties.push({ sec: 30, why: 'Did not use two dry compounds' }); }
          const lapsDown = leader && c !== leader ? Math.max(0, (leader.lapsCompleted || this.totalLaps) - (c.lapsCompleted != null ? c.lapsCompleted : c.lap - 1)) : 0;
          return { car: c, time: c.finishTime + unserved + tyrePen, lapsDown, pen: unserved + tyrePen };
        });
        fin.sort((a, b) => (a.lapsDown - b.lapsDown) || (a.time - b.time));
        const dnf = this.cars.filter((c) => c.dnf).sort((a, b) => b.lapDist - a.lapDist);
        const pts = this.sprint ? R.sprintPoints : R.points;
        const out = [];
        fin.forEach((f, k) => {
          const c = f.car;
          out.push({ pos: k + 1, id: c.id, teamId: c.team.id, code: c.code, name: c.driver.name, number: c.number, isPlayer: c.isPlayer, grid: c.grid, laps: c.lap - 1, time: f.time, gap: k === 0 ? 0 : f.lapsDown ? null : f.time - fin[0].time, lapsDown: f.lapsDown, best: isFinite(c.bestLap) ? c.bestLap : null, stops: c.pitStops, points: pts[k] || 0, pen: f.pen, penalties: c.penalties.slice(), compounds: [...c.compoundsUsed], dnf: null, lapsLed: c.lapsLed || 0, damage: c.damage.fw + c.damage.susp });
        });
        dnf.forEach((c) => out.push({ pos: out.length + 1, id: c.id, teamId: c.team.id, code: c.code, name: c.driver.name, number: c.number, isPlayer: c.isPlayer, grid: c.grid, laps: Math.max(0, c.lap - 1), time: null, gap: null, best: isFinite(c.bestLap) ? c.bestLap : null, stops: c.pitStops, points: 0, pen: 0, penalties: c.penalties.slice(), compounds: [...c.compoundsUsed], dnf: c.dnf }));
        const fl = this.fastest ? { id: this.fastest.car.id, time: this.fastest.time } : null;
        return { kind: 'race', sprint: this.sprint, circuit: this.circuit.id, laps: this.totalLaps, rows: out, fastest: fl, stats: this.stats, weather: this.weather.label, wet: this.weather.W > 0.2 || this.weather.events.length > 0 };
      }
      const rows = this.cars.map((c) => ({ id: c.id, teamId: c.team.id, code: c.code, name: c.driver.name, number: c.number, isPlayer: c.isPlayer, best: isFinite(this._bestOf(c)) ? this._bestOf(c) : null, laps: c.laps || 0 }))
        .sort((a, b) => (a.best == null) - (b.best == null) || (a.best - b.best));
      rows.forEach((r, k) => (r.pos = k + 1));
      return { kind: this.kind, circuit: this.circuit.id, rows, fastest: this.fastest ? { id: this.fastest.car.id, time: this.fastest.time } : null, stats: this.stats };
    }

    /* ----- placing ----- */
    placeOnGrid() {
      const tr = this.track;
      const order = this.cars.slice().sort((a, b) => a.grid - b.grid);
      order.forEach((car, k) => {
        const sl = tr.slots[k];
        car.place(sl.x, sl.y, sl.ang, 0);
        car.gridX = sl.x; car.gridY = sl.y;
        car.startD = sl.d;
        car.trackPos.i = -1;
        tr.project(car.x, car.y, -1, car.trackPos);
        car.prevS = car.trackPos.s;
        car.lap = 0;
        car.lapDist = car.trackPos.s - tr.L;
      });
    }
  }

  APEX.Session = Session;
})();
