/* APEX — vehicle physics.
 * Dynamic bicycle model with combined-slip tyres (friction circle + saturating lateral curve),
 * aero downforce/drag with 2026 active aero (Corner/Straight mode), longitudinal load transfer,
 * brake bias & lock-ups, traction limits, 2026-style ERS (350 kW MGU-K with high-speed taper,
 * Boost and Overtake Mode), tyre temperature/wear, surfaces, damage and collisions. */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const U = APEX.U;
  const G = 9.81;
  const RHO = 1.225;
  const WB = 3.4, CG_A = 1.85, CG_B = WB - CG_A, CG_H = 0.3;
  const HALF_W = 0.95;
  const GEARS_KMH = [88, 128, 163, 197, 231, 266, 302, 350];

  /** Build the physical spec of a car from team ratings, upgrades, setup and circuit. */
  APEX.buildSpec = function (perf, upgrades, setup, circuit) {
    const up = Object.assign({ aero: 0, fwing: 0, rwing: 0, engine: 0, susp: 0, brakes: 0, chassis: 0, cooling: 0, tyre: 0, rel: 0 }, upgrades || {});
    const st = Object.assign({}, APEX.DEFAULT_SETUP, setup || {});
    const rho = RHO * ((circuit && circuit.rho) || 1);
    const r = (v) => (v - 85);
    const sp = {};
    sp.mass = 800 - 1.5 * up.chassis;
    let cla = 4.5 * (1 + r(perf.aero) * 0.0055) * (1 + 0.014 * up.aero) * (1 + 0.004 * (st.susp - 6));
    let cda = 1.22 * (1 - r(perf.eff) * 0.003) * (1 + 0.0045 * up.aero);
    // wing levels
    const fw = 0.85 + 0.03 * st.fwing, rw = 0.85 + 0.03 * st.rwing;
    let claF = cla * 0.455 * fw * (1 + 0.02 * up.fwing);
    let claR = cla * 0.545 * rw * (1 + 0.016 * up.rwing);
    cda *= (1 + 0.006 * (st.fwing - 6)) * (1 + 0.018 * (st.rwing - 6)) * (1 - 0.005 * up.rwing);
    sp.claF = claF; sp.claR = claR; sp.cda = cda; sp.rho = rho;
    sp.pIce = 400000 * (1 + r(perf.power) * 0.0045) * (1 + 0.011 * up.engine);
    sp.harvest = 1 + 0.03 * up.engine;
    sp.mu = 2.12 * ((circuit && circuit.grip) || 1) * (1 + r(perf.mech) * 0.0017) * (1 + 0.006 * up.susp) * (1 - 0.0025 * (st.susp - 6)) * (1 - 0.004 * (st.pressure - 5));
    sp.muRear = 1.04;
    sp.kerbStab = (1 + 0.08 * up.susp) * (1 - 0.06 * (st.susp - 6));
    sp.tyreB = 17 * (1 + 0.035 * (st.susp - 6)) * (1 + 0.02 * up.chassis);
    sp.brakeMax = 40000 * (1 + 0.02 * up.brakes);
    sp.lockMargin = 1 + 0.02 * up.brakes;
    sp.bias = st.bias / 100;
    sp.Iz = 1900 * (1 - 0.02 * up.chassis);
    sp.wear = (1 - 0.04 * up.tyre) * (1 + 0.05 * (st.pressure - 5));
    sp.warm = 1 + 0.06 * (st.pressure - 5);
    sp.tempCtl = 1 + 0.05 * up.tyre;
    sp.cooling = 1 + 0.1 * up.cooling;
    sp.traction = Math.min(0.995, 0.88 + 0.011 * st.diff);
    sp.diff = st.diff;
    sp.relFactor = Math.pow(0.88, up.rel) * (1 - (perf.rel - 85) * 0.03);
    sp.heatFail = Math.pow(0.92, up.cooling);
    // profile spec (for AI speed targets & lap-time estimates)
    const kDown = (0.5 * rho * (claF + claR)) / sp.mass;
    const kDrag = (0.5 * rho * cda) / sp.mass;
    const pIce = sp.pIce;
    sp.profileSpec = (muScale, tag) => ({
      key: `${tag}|${(sp.mu * muScale).toFixed(4)}|${kDown.toFixed(6)}|${kDrag.toFixed(6)}|${Math.round(pIce)}`,
      mu: sp.mu * muScale * 0.985, kDown, kDrag, kDragSM: kDrag * 0.72, mass: sp.mass, vTop: 100,
      brakeMax: sp.brakeMax / sp.mass, brakeEff: 0.97,
      power: (v) => pIce * 0.97 + 170000 * APEX.ersTaper(v, false),
    });
    return sp;
  };

  /** speed-sensitive steering lock (rad); the assist keeps high-speed inputs near the grip peak */
  APEX.maxSteer = (v, assist) => {
    const m = 0.45 / (1 + Math.pow(Math.max(0, v - 8) / 22, 1.5));
    return Math.max(assist === false ? 0.12 : 0.09, assist === false ? m * 1.25 : m);
  };

  APEX.ersTaper = (v, ot) => {
    const R = APEX.RULES;
    const a = ot ? R.taperStartOT : R.taperStart;
    if (v <= a) return 1;
    return U.clamp(1 - (v - a) / (R.taperEnd - a), 0, 1);
  };

  const tyreCurve = (alpha, B) => {
    const x = B * alpha;
    return Math.sin(1.6 * Math.atan(x));
  };

  class Car {
    constructor(opts) {
      this.id = opts.id;
      this.driver = opts.driver; // driver data object
      this.team = opts.team; // team data
      this.isPlayer = !!opts.isPlayer;
      this.spec = opts.spec;
      this.number = opts.number;
      this.code = opts.code;
      this.tcamYellow = !!opts.tcamYellow;
      // physical state
      this.x = 0; this.y = 0; this.yaw = 0;
      this.vx = 0; this.vy = 0; this.r = 0;
      this.u = 0; this.v = 0; this.speed = 0;
      this.ax = 0; this.ay = 0;
      this.steer = 0; this.delta = 0;
      this.throttle = 0; this.brake = 0;
      this.gear = 1; this.rpm = 4000; this.shiftT = 0;
      this.fuel = 0;
      // controls
      this.in = { throttle: 0, brake: 0, steer: 0, boost: false, aero: false, handbrake: false };
      // systems
      this.compound = 'M';
      this.tyreTemp = [70, 70, 70, 70];
      this.tyreWear = [0, 0, 0, 0];
      this.tyreAge = 0; // laps
      this.flat = [false, false, false, false];
      this.soc = APEX.RULES.batteryMJ * 0.9;
      this.otEnergy = 0; this.otActive = false;
      this.straightMode = false;
      this.damage = { fw: 0, rw: 0, floor: 0, susp: 0, engine: 0 };
      this.surf = ['track', 'track'];
      this.slipF = 0; this.slipR = 0; this.lockF = false; this.lockR = false; this.spin = false;
      this.wheelspin = 0;
      this.tow = 0; // slipstream factor 0..1
      this.limiter = 0; // speed cap m/s (0 = none)
      this.retired = false;
      this.wallHit = 0;
      this.offTrack = false;
      this.kerb = 0;
      this.weatherW = 0; this.ambient = 24;
      this.assists = Object.assign({ tc: 1, abs: true, steer: true }, opts.assists || {});
      this.wearScale = 0; this.wearMul = 1;
      this.events = [];
      this.trackPos = { i: -1, s: 0, d: 0 };
    }

    place(x, y, yaw, speed = 0) {
      this.x = x; this.y = y; this.yaw = yaw;
      this.vx = Math.cos(yaw) * speed; this.vy = Math.sin(yaw) * speed;
      this.r = 0; this.u = speed; this.v = 0; this.speed = speed;
      this.ax = 0; this.ay = 0; this.steer = 0; this.delta = 0; this.wheelspin = 0; this.lastFyr = 0;
      this.lockF = this.lockR = false; this.spin = false;
      this.trackPos.i = -1;
    }

    setTyres(compound, temp) {
      this.compound = compound;
      const t = temp != null ? temp : compound === 'W' || compound === 'I' ? 55 : 72;
      this.tyreTemp = [t, t, t, t];
      this.tyreWear = [0, 0, 0, 0];
      this.flat = [false, false, false, false];
      this.tyreAge = 0;
    }

    tyreGrip(k) {
      const T = APEX.TYRES[this.compound];
      const [lo, hi] = T.window;
      const t = this.tyreTemp[k];
      let fT = 1;
      if (t < lo) fT = Math.max(0.8, 1 - 0.0042 * (lo - t));
      else if (t > hi) fT = Math.max(0.86, 1 - 0.0045 * (t - hi));
      const w = this.tyreWear[k];
      const fW = 1 - 0.06 * w - 1.25 * Math.max(0, w - 0.74) ** 2;
      const wetC = U.curve(T.wet, this.weatherW);
      const base = APEX.DRY.includes(this.compound) ? T.grip * wetC : wetC;
      return base * fT * fW * (this.flat[k] ? 0.32 : 1);
    }

    surfaceGrip(kind) {
      const W = this.weatherW;
      switch (kind) {
        case 'track': return 1;
        case 'kerb': return 0.93 - 0.04 * W;
        case 'tarmac': return 0.9 - 0.05 * W;
        case 'grass': return 0.52 - 0.14 * W;
        case 'gravel': return 0.5;
        default: return 1;
      }
    }
    surfaceDrag(kind) {
      return kind === 'gravel' ? 7.5 : kind === 'grass' ? 1.6 : kind === 'tarmac' ? 0.05 : 0;
    }

    /** decide surfaces under each axle from the track-relative position */
    updateSurfaces(track) {
      const tp = this.trackPos, i = tp.i;
      const rel = U.wrapAngle(this.yaw - track.ang[i]);
      const sn = Math.sin(rel);
      const dF = tp.d + CG_A * sn, dR = tp.d - CG_B * sn;
      const hw = track.hw[i];
      const kind = (d) => {
        const ad = Math.abs(d);
        if (ad <= hw) return 'track';
        const right = d > 0;
        if (ad <= hw + track.kerbW && (right ? track.kerbR[i] : track.kerbL[i])) return 'kerb';
        const run = right ? track.runR[i] : track.runL[i];
        if (track.cross[i]) return 'tarmac';
        return run === 1 ? 'gravel' : run === 2 ? 'tarmac' : 'grass';
      };
      const ax = (d) => {
        // two wheels per axle: average their grip/drag, report worst surface
        const a = kind(d - HALF_W * 0.9), b = kind(d + HALF_W * 0.9);
        return [a, b];
      };
      this.wheelsF = ax(dF);
      this.wheelsR = ax(dR);
      const worst = (p) => (p[0] === 'track' ? p[1] : p[1] === 'track' ? p[0] : p[0] === 'gravel' || p[1] === 'gravel' ? 'gravel' : p[0]);
      this.surf = [worst(this.wheelsF), worst(this.wheelsR)];
      // all four wheels beyond the white line?
      const hwLine = hw + 0.05;
      const minAbs = Math.min(Math.abs(dF) - HALF_W, Math.abs(dR) - HALF_W);
      this.allWheelsOff = minAbs > hwLine && Math.sign(dF) === Math.sign(dR);
      this.offTrack = this.surf[0] !== 'track' && this.surf[0] !== 'kerb' && this.surf[1] !== 'track' && this.surf[1] !== 'kerb';
      this.kerb = (this.wheelsF.includes('kerb') ? 0.5 : 0) + (this.wheelsR.includes('kerb') ? 0.5 : 0);
      this.dF = dF; this.dR = dR;
    }

    /** advance physics by dt */
    step(dt, track) {
      const sp = this.spec;
      const inp = this.in;
      const R = APEX.RULES;
      if (this.retired) { this._coast(dt); return; }
      this.updateSurfaces(track);

      const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      let u = this.vx * c + this.vy * s;
      let v = -this.vx * s + this.vy * c;
      let r = this.r;
      const spd = Math.hypot(u, v);
      const mass = sp.mass + this.fuel;

      // ---- steering (speed sensitive, rate limited)
      const target = U.clamp(inp.steer, -1, 1);
      const rate = this.isPlayer ? (Math.abs(target) < Math.abs(this.steer) || Math.sign(target) !== Math.sign(this.steer) ? 9 : 4.2) : 7 / (1 + spd / 45);
      this.steer += U.clamp(target - this.steer, -rate * dt, rate * dt);
      let dlt = this.steer * APEX.maxSteer(spd, this.assists.steer);
      // steering assist: never ask the front tyres for more than their peak slip angle
      if (this.assists.steer !== false && Math.abs(u) > 8) {
        const betaF = Math.atan2(v + CG_A * r, Math.abs(u));
        const aPk = 1.45 / sp.tyreB;
        dlt = U.clamp(dlt, betaF - aPk, betaF + aPk);
      }
      this.delta = dlt + (this.damage.susp > 0.2 ? this.damage.susp * 0.02 : 0);
      const delta = this.delta;

      // ---- aero
      this.straightMode = !!inp.aero && track.inZone(this.trackPos.s) && inp.brake < 0.05 && !this.limiter;
      const smDrag = this.straightMode ? 0.72 : 1, smDown = this.straightMode ? 0.55 : 1;
      const q = 0.5 * sp.rho * u * u;
      const dmgF = 1 - 0.45 * this.damage.fw, dmgR = 1 - 0.4 * this.damage.rw, dmgFl = 1 - 0.3 * this.damage.floor;
      const towDrag = 1 - 0.28 * this.tow;
      const downF = q * sp.claF * smDown * dmgF * dmgFl * (1 - 0.07 * this.tow);
      const downR = q * sp.claR * smDown * dmgR * dmgFl * (1 - 0.03 * this.tow);
      const drag = q * sp.cda * smDrag * towDrag * (1 + 0.08 * this.damage.fw + 0.05 * this.damage.floor) * Math.sign(u);

      // ---- loads
      let Nf = mass * G * (CG_B / WB) + downF - (mass * this.ax * CG_H) / WB;
      let Nr = mass * G * (CG_A / WB) + downR + (mass * this.ax * CG_H) / WB;
      Nf = Math.max(Nf, 600); Nr = Math.max(Nr, 600);

      // ---- grip
      const gF = (this.tyreGrip(0) + this.tyreGrip(1)) / 2;
      const gR = (this.tyreGrip(2) + this.tyreGrip(3)) / 2;
      const surfF = (this.surfaceGrip(this.wheelsF[0]) + this.surfaceGrip(this.wheelsF[1])) / 2;
      const surfR = (this.surfaceGrip(this.wheelsR[0]) + this.surfaceGrip(this.wheelsR[1])) / 2;
      const kerbPen = this.kerb > 0 ? 1 - 0.05 * this.kerb / sp.kerbStab : 1;
      const muF = sp.mu * gF * surfF * kerbPen * (1 - 0.15 * this.damage.susp);
      const muR = sp.mu * sp.muRear * gR * surfR * kerbPen * (1 - 0.15 * this.damage.susp);

      // ---- powertrain
      const vg = GEARS_KMH.map((k) => k / 3.6);
      const absU = Math.abs(u);
      if (this.shiftT > 0) this.shiftT -= dt;
      const rpmFor = (g) => 12000 * absU / vg[g - 1];
      if (u > -0.5) {
        if (this.gear < 8 && rpmFor(this.gear) > 11850) { this.gear++; this.shiftT = 0.04; this.events.push('upshift'); if (this.isPlayer) (this._audioEvents = this._audioEvents || []).push('shift'); }
        else if (this.gear > 1 && rpmFor(this.gear - 1) < 10600) { this.gear--; this.shiftT = 0.03; this.events.push('downshift'); }
      }
      let rpm = Math.max(4200, rpmFor(this.gear));
      if (this.gear === 1 && absU < 18) rpm = Math.max(rpm, 4200 + 7000 * inp.throttle);
      this.rpm = U.smoothTo(this.rpm, Math.min(rpm, 12400), 25, dt);
      const pIce = sp.pIce * (0.55 + 0.45 * U.smoothstep(5200, 10500, this.rpm)) * (1 - 0.35 * this.damage.engine);

      // ERS
      let pK = 0;
      const cap = R.batteryMJ * 1e6;
      const socJ = this.soc * 1e6;
      const boosting = inp.boost && inp.throttle > 0.5;
      if (inp.throttle > 0.85 && u > 3) {
        const ot = boosting && this.otEnergy > 0;
        const taper = APEX.ersTaper(u, ot);
        if (boosting) pK = R.mguKkW * 1000 * taper;
        else pK = R.mguKkW * 1000 * taper * U.smoothstep(0.12, 0.62, socJ / cap) * 0.85;
        const need = pK * dt;
        if (ot) {
          this.otEnergy = Math.max(0, this.otEnergy - need / 1e6);
          this.otActive = true;
        } else {
          this.otActive = false;
          if (socJ - need <= 0) pK = Math.max(0, socJ / dt);
          this.soc = Math.max(0, this.soc - (pK * dt) / 1e6);
        }
      } else this.otActive = false;
      this.pK = pK;
      // harvest
      let harvest = 0;
      if (inp.brake > 0.05 && u > 8) harvest = R.mguKkW * 1000 * Math.min(1, inp.brake * 1.4) * Math.min(1, u / 25);
      else if (inp.throttle < 0.3 && u > 15) harvest = 110000;
      else if (inp.throttle < 0.85 && u > 15) harvest = 45000;
      this.soc = Math.min(R.batteryMJ, this.soc + (harvest * 0.8 * sp.harvest * dt) / 1e6);

      // ---- longitudinal forces
      let throttle = inp.throttle;
      if (this.limiter > 0 && u > this.limiter) throttle = 0;
      if (this.shiftT > 0) throttle *= 0.3;
      if (this.wheelsR.includes('gravel') && throttle > 0) throttle *= 0.7;
      const reverse = inp.brake > 0.3 && inp.throttle < 0.1 && u < 0.6 && this.reverseOK;
      let Fdrive = 0;
      if (reverse) Fdrive = u > -7 ? -5000 * inp.brake : 0;
      else if (throttle > 0) {
        Fdrive = Math.min(14500 * (this.gear <= 2 ? 1 : 0.9), ((pIce + pK) * throttle) / Math.max(absU, 6));
      }
      const latUse = U.clamp(Math.abs(this.lastFyr || 0) / Math.max(1, muR * Nr), 0, 0.97);
      const tcK = this.assists.tc >= 2 ? 0.9 : this.assists.tc === 1 ? sp.traction : 1;
      const tractionMax = muR * Nr * (this.assists.tc >= 1 ? tcK * Math.sqrt(Math.max(0.12, 1 - latUse * latUse * 0.92)) : 1);
      this.wheelspin = 0;
      if (Fdrive > tractionMax) {
        if (this.assists.tc >= 1) Fdrive = tractionMax;
        else { this.wheelspin = Math.min(1, (Fdrive - tractionMax) / tractionMax); Fdrive = tractionMax * 0.86; }
      }
      // brakes
      const Fb = (reverse ? 0 : inp.brake) * sp.brakeMax;
      let Fbf = Fb * sp.bias, Fbr = Fb * (1 - sp.bias);
      // brake-by-wire: the rear axle sheds braking when its tyres are busy cornering
      const latUseR = U.clamp(Math.abs(this.lastFyr || 0) / Math.max(1, muR * Nr), 0, 1);
      if (this.assists.abs || !this.isPlayer) Fbr *= 1 - 0.75 * latUseR * latUseR;
      if (inp.handbrake) Fbr += 9000;
      this.lockF = false; this.lockR = false;
      const capF = muF * Nf * sp.lockMargin, capR = muR * Nr * sp.lockMargin;
      if (Fbf > capF * 0.98) {
        if (this.assists.abs) Fbf = capF * 0.97;
        else { this.lockF = absU > 3; Fbf = capF * 0.84; }
      }
      if (Fbr > capR * 0.98) {
        if (this.assists.abs && !inp.handbrake) Fbr = capR * 0.97;
        else { this.lockR = absU > 3; Fbr = capR * 0.84; }
      }
      const sgnU = u >= 0 ? 1 : -1;
      const Fxf = absU > 0.3 ? -Fbf * sgnU : 0;
      const Fxr = Fdrive - (absU > 0.3 ? Fbr * sgnU : 0) - (throttle < 0.05 && !reverse ? 420 * sgnU * Math.min(1, absU / 10) : 0);
      const rolling = (180 + (this.surfaceDrag(this.surf[0]) + this.surfaceDrag(this.surf[1])) * mass * 0.5) * Math.min(1, absU / 2) * sgnU;

      // ---- lateral forces
      const uEff = Math.max(absU, 10);
      const alphaF = Math.atan2(v + CG_A * r, uEff) - delta * sgnU;
      const alphaR = Math.atan2(v - CG_B * r, uEff);
      const FyFmax = Math.sqrt(Math.max(0, (muF * Nf) ** 2 - Fxf * Fxf)) * (this.lockF ? 0.28 : 1);
      let FyRmax = Math.sqrt(Math.max(0, (muR * Nr) ** 2 - Fxr * Fxr)) * (this.lockR ? 0.3 : 1) * (1 - 0.55 * this.wheelspin);
      if (inp.handbrake) FyRmax *= 0.45;
      const B = sp.tyreB;
      const Fyf = -FyFmax * tyreCurve(alphaF, B);
      const Fyr = -FyRmax * tyreCurve(alphaR, B * 1.05);
      this.slipF = Math.abs(alphaF); this.slipR = Math.abs(alphaR);
      this.lastFyr = Fyr;

      const cd = Math.cos(delta), sd = Math.sin(delta);
      const Flong = Fxr + Fxf * cd - Fyf * sd - drag - rolling;
      const Flat = Fyr + Fyf * cd + Fxf * sd;
      let torque = CG_A * (Fyf * cd + Fxf * sd) - CG_B * Fyr;
      // differential: locked diff resists rotation on throttle
      torque -= r * (sp.diff * 55) * throttle * Math.min(1, absU / 20);
      // aerodynamic yaw damping (floor + rear wing) keeps high-speed slides catchable
      torque -= r * 42 * absU;

      // ---- integrate (semi-implicit)
      const ax = Flong / mass, ay = Flat / mass;
      if (spd > 4) {
        u += (ax + v * r) * dt;
        v += (ay - u * r) * dt;
        r += (torque / sp.Iz) * dt;
      } else {
        // low-speed kinematic blend
        u += ax * dt;
        const kb = U.smoothstep(1.5, 4, spd);
        const rk = (u * Math.tan(delta)) / WB;
        const vd = v + (ay - u * r) * dt, rd = r + (torque / sp.Iz) * dt;
        v = U.lerp(v * 0.6, vd, kb);
        r = U.lerp(rk, rd, kb);
      }
      if (Math.abs(u) < 0.05 && inp.throttle < 0.05 && !reverse) { u = 0; if (spd < 0.5) { v *= 0.8; r *= 0.8; } }
      if (!reverse && u < 0 && inp.brake > 0 && !this.reverseOK) u = Math.min(0, u + 8 * dt);
      // yaw rate sanity
      r = U.clamp(r, -6, 6);
      this.ax = U.smoothTo(this.ax, ax, 20, dt);
      this.ay = ay;
      this.yaw = U.wrapAngle(this.yaw + r * dt);
      const c2 = Math.cos(this.yaw), s2 = Math.sin(this.yaw);
      this.vx = u * c2 - v * s2;
      this.vy = u * s2 + v * c2;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.u = u; this.v = v; this.r = r;
      this.speed = Math.hypot(u, v);
      this.throttle = throttle; this.brake = inp.brake;
      this.spin = Math.abs(Math.atan2(v, Math.max(1, absU))) > 0.6 && this.speed > 8;
      this.reverseOK = absU < 0.6 ? (inp.brake > 0.3 ? true : this.reverseOK) : u < 0 ? this.reverseOK : false;

      this._tyres(dt, Fyf, Fyr, Fbf, Fbr);
      this._walls(track);
    }

    _coast(dt) {
      const k = Math.max(0, 1 - 1.8 * dt);
      this.vx *= k; this.vy *= k; this.r *= k;
      this.x += this.vx * dt; this.y += this.vy * dt;
      this.speed = Math.hypot(this.vx, this.vy);
    }

    _tyres(dt, Fyf, Fyr, Fbf, Fbr) {
      const T = APEX.TYRES[this.compound];
      const sp = this.spec;
      const g = Math.abs(this.ay) / G, gl = Math.abs(this.ax) / G;
      const slide = Math.min(0.5, (this.lockF ? 0.3 : 0) + (this.lockR ? 0.3 : 0) + this.wheelspin * 0.3 + Math.max(0, this.slipR - 0.09) * 2 + Math.max(0, this.slipF - 0.1) * 2);
      const work = Math.min(1.25, (g + gl) / 4.2 + 0.18 * this.speed / 80 + slide);
      const wet = this.weatherW;
      const target = this.ambient + 26 + 88 * work * sp.warm - 38 * wet * (APEX.DRY.includes(this.compound) ? 1 : 0.4) - (this.compound === 'W' || this.compound === 'I' ? 10 * (1 - wet) * -1 : 0);
      const tau = 9 / (T.warm * sp.warm);
      const turnR = this.ay > 0; // turning right loads the left side
      for (let k = 0; k < 4; k++) {
        const left = k === 0 || k === 2;
        const outside = (turnR && left) || (!turnR && !left);
        const tk = target + (outside ? 6 : -4) * Math.min(1, g);
        this.tyreTemp[k] = U.smoothTo(this.tyreTemp[k], tk / (k < 2 ? 1 : 1.0), 1 / tau, dt);
        if (this.tyreTemp[k] > T.window[1] + 5) this.tyreTemp[k] -= (sp.tempCtl - 1) * 4 * dt;
        // wear
        const over = Math.max(0, this.tyreTemp[k] - T.window[1]) / 15;
        const wetDry = !APEX.DRY.includes(this.compound) ? (wet < 0.25 ? 2.2 * (1 - wet / 0.25) + 1 : 1) : 1;
        const dw = this.wearScale * this.wearMul * sp.wear * (0.25 + work * (outside ? 1.15 : 0.85)) * (1 + over * 0.8) * wetDry * dt;
        this.tyreWear[k] = Math.min(1, this.tyreWear[k] + dw);
        if (this.tyreWear[k] > 0.97 && !this.flat[k] && Math.random() < dt * 0.05) { this.flat[k] = true; this.events.push('puncture'); }
      }
    }

    /** barrier collision against the local track walls */
    _walls(track) {
      const tp = track.project(this.x, this.y, this.trackPos.i, this.trackPos);
      const i = tp.i;
      const rel = U.wrapAngle(this.yaw - track.ang[i]);
      const ext = Math.abs(Math.sin(rel)) * 2.6 + Math.abs(Math.cos(rel)) * HALF_W; // half extent across the track
      const lim = tp.d > 0 ? track.bR[i] : track.bL[i];
      const pen = Math.abs(tp.d) + ext - lim;
      if (pen > 0) {
        const side = tp.d > 0 ? 1 : -1;
        const nx = track.nx[i] * side, ny = track.ny[i] * side; // outward normal
        this.x -= nx * pen; this.y -= ny * pen;
        const vn = this.vx * nx + this.vy * ny;
        if (vn > 0) {
          const e = 0.22;
          this.vx -= (1 + e) * vn * nx; this.vy -= (1 + e) * vn * ny;
          const keep = Math.max(0.45, 1 - 0.1 - vn / 45);
          this.vx *= keep; this.vy *= keep;
          // yaw kick: nose turned away from wall
          const head = Math.cos(rel) >= 0 ? 1 : -1;
          this.r += -side * head * Math.min(2.5, vn * 0.12);
          this.wallHit = vn;
          if (vn > 3) this.events.push({ t: 'wall', v: vn });
          this._impactDamage(vn, Math.abs(Math.cos(rel)) > 0.6 && (Math.cos(rel) > 0) ? 'front' : 'side');
        }
      }
      // update projection after any correction
      track.project(this.x, this.y, this.trackPos.i, this.trackPos);
    }

    _impactDamage(dv, where, carContact) {
      if (dv < 4) return;
      const sev = (dv - 4) / 16;
      if (where === 'front') this.damage.fw = Math.min(1, this.damage.fw + sev * 0.9);
      else if (where === 'rear') this.damage.rw = Math.min(1, this.damage.rw + sev * 0.6);
      this.damage.susp = Math.min(1, this.damage.susp + Math.max(0, (dv - (carContact ? 15 : 14)) / 24));
      this.damage.floor = Math.min(1, this.damage.floor + sev * 0.2);
      if (dv > (carContact ? 7 : 10) && Math.random() < (carContact ? 0.12 : 0.2)) { this.flat[Math.floor(Math.random() * 4)] = true; this.events.push('puncture'); }
      if (dv > 33 || this.damage.susp >= 1) this.events.push({ t: 'crash', v: dv });
    }

    /** circles approximating the car body for collisions */
    circles() {
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      return [1.72, 0, -1.72].map((o) => ({ x: this.x + c * o, y: this.y + s * o, o }));
    }
  }

  const RAD = 0.98;
  /** resolve contact between two cars; returns impact speed or 0 */
  Car.collide = function (A, B) {
    const dx = B.x - A.x, dy = B.y - A.y;
    if (dx * dx + dy * dy > 49) return 0;
    let maxImpact = 0;
    const ca = A.circles(), cb = B.circles();
    for (const p of ca) {
      for (const q of cb) {
        let nx = q.x - p.x, ny = q.y - p.y;
        const d = Math.hypot(nx, ny);
        const pen = 2 * RAD - d;
        if (pen <= 0 || d < 1e-4) continue;
        nx /= d; ny /= d;
        // separate
        A.x -= nx * pen * 0.5; A.y -= ny * pen * 0.5;
        B.x += nx * pen * 0.5; B.y += ny * pen * 0.5;
        const cx = p.x + nx * RAD, cy = p.y + ny * RAD;
        const rax = cx - A.x, ray = cy - A.y, rbx = cx - B.x, rby = cy - B.y;
        const vax = A.vx - A.r * ray, vay = A.vy + A.r * rax;
        const vbx = B.vx - B.r * rby, vby = B.vy + B.r * rbx;
        const rvx = vbx - vax, rvy = vby - vay;
        const vn = rvx * nx + rvy * ny;
        if (vn >= 0) continue;
        const mA = A.spec.mass, mB = B.spec.mass, IA = A.spec.Iz * 3, IB = B.spec.Iz * 3;
        const raxn = rax * ny - ray * nx, rbxn = rbx * ny - rby * nx;
        const e = 0.18;
        const j = (-(1 + e) * vn) / (1 / mA + 1 / mB + (raxn * raxn) / IA + (rbxn * rbxn) / IB);
        A.vx -= (j * nx) / mA; A.vy -= (j * ny) / mA; A.r -= (raxn * j) / IA;
        B.vx += (j * nx) / mB; B.vy += (j * ny) / mB; B.r += (rbxn * j) / IB;
        // friction
        let tx = rvx - vn * nx, ty = rvy - vn * ny;
        const tl = Math.hypot(tx, ty);
        if (tl > 1e-3) {
          tx /= tl; ty /= tl;
          const jt = Math.min(tl * 0.5 * Math.min(mA, mB) * 0.5, j * 0.35);
          A.vx += (jt * tx) / mA; A.vy += (jt * ty) / mA;
          B.vx -= (jt * tx) / mB; B.vy -= (jt * ty) / mB;
        }
        const imp = -vn;
        maxImpact = Math.max(maxImpact, imp);
        if (imp > 4) {
          A._impactDamage(imp * 0.6, p.o > 1 ? 'front' : p.o < -1 ? 'rear' : 'side', true);
          B._impactDamage(imp * 0.6, q.o > 1 ? 'front' : q.o < -1 ? 'rear' : 'side', true);
        }
        A.contact = { other: B, imp, where: p.o, t: 0 };
        B.contact = { other: A, imp, where: q.o, t: 0 };
      }
    }
    if (maxImpact > 0) {
      // refresh body-frame velocity caches
      for (const C of [A, B]) {
        const c = Math.cos(C.yaw), s = Math.sin(C.yaw);
        C.u = C.vx * c + C.vy * s; C.v = -C.vx * s + C.vy * c;
        C.speed = Math.hypot(C.vx, C.vy);
      }
    }
    return maxImpact;
  };

  Car.WB = WB; Car.CG_A = CG_A; Car.CG_B = CG_B; Car.GEARS_KMH = GEARS_KMH;
  APEX.Car = Car;
})();
