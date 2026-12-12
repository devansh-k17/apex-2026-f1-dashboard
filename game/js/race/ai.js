/* APEX — AI drivers. Each AI drives the same physics as the player: it follows the racing line
 * with a pure-pursuit controller, targets speeds from a grip-scaled speed profile, and layers
 * racecraft on top (slipstream, overtakes on the inside, one-move defence, side-by-side avoidance,
 * blue flags, quali traffic, pit entry, boost / straight-mode usage) plus personality-driven mistakes. */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const U = APEX.U;

  class AIDriver {
    constructor(car, session) {
      this.car = car;
      this.s = session;
      const r = car.driver.r;
      this.r = r;
      this.bias = 0; this.biasTarget = 0;
      this.mode = 'race';
      this.reaction = 0.18 + (100 - r.race) * 0.004 + Math.random() * 0.12;
      this.errorT = 0; this.errorKind = null; this.errorMul = 1;
      this.inBrakeZone = false;
      this.defendUsed = false;
      this.overtakeSide = 0; this.overtakeT = 0;
      this.launch = 0.85 + Math.random() * 0.3; // start quality
      this.lastProfileKey = null;
      this.push = 1; // 1 = push, <1 = cruise (out-laps, cool-down, under flags)
      this.rivalBoost = 0; // extra aggression vs the player when rivals
      this.updatePace();
    }

    /** pace scale from difficulty and the driver's own skill */
    updatePace() {
      const s = this.s;
      const diff = s.difficulty; // 0..110
      const base = 0.905 + 0.092 * Math.min(diff, 100) / 100 + Math.max(0, diff - 100) * 0.0006;
      const skill = (this.r.pace - 88) * 0.0008;
      const wet = s.weather ? s.weather.W : 0;
      const wetSkill = wet > 0.15 ? (this.r.wet - 85) * 0.0012 * wet : 0;
      const q = s.kind === 'quali' ? (this.r.quali - this.r.pace) * 0.0008 : 0;
      const raceMargin = s.kind === 'race' ? 0.008 : 0; // a little in hand over a race distance
      this.paceMu = U.clamp(base + skill + wetSkill + q - raceMargin, 0.82, 1.01);
      this.profileFor();
    }

    profileFor(gripScale) {
      const car = this.car;
      const step = 0.004;
      this.profGs = gripScale || 1;
      const mu = Math.round((this.paceMu * this.profGs) / step) * step;
      const spec = car.spec.profileSpec(mu, car.team.id);
      this.profile = this.s.track.profile(spec);
      this.refGrip = APEX.TYRES.M.grip; // profile assumes fresh-ish dry mediums
    }

    /** current grip relative to the profile's assumption (tyres, weather) */
    gripScale() {
      const c = this.car;
      const g = (c.tyreGrip(0) + c.tyreGrip(1) + c.tyreGrip(2) + c.tyreGrip(3)) / 4;
      const dmg = 1 - 0.28 * c.damage.fw - 0.12 * c.damage.rw - 0.15 * c.damage.floor - 0.2 * c.damage.susp;
      return U.clamp((g * dmg) / (this.refGrip * 0.985), 0.4, 1.06);
    }
    /** grip relative to the grip the current profile was built for */
    relGrip() {
      const g = this.gripScale();
      // rebuild the speed profile when conditions drift a lot (rain, worn tyres)
      if (Math.abs(g - this.profGs) > 0.05 && (!this.lastProf || this.s.time - this.lastProf > 2)) {
        this.lastProf = this.s.time;
        this.profileFor(U.clamp(g, 0.45, 1.05));
      }
      return g / this.profGs;
    }

    update(dt) {
      const car = this.car, s = this.s, tr = s.track, N = tr.N;
      const inp = car.in;
      if (car.retired) { inp.throttle = 0; inp.brake = 1; inp.steer = 0; return; }
      if (s.phase === 'grid' || s.phase === 'lights') { inp.throttle = 0.25; inp.brake = 1; inp.steer = 0; return; }
      if (car.trackPos.i < 0) tr.project(car.x, car.y, -1, car.trackPos);
      const tp = car.trackPos;
      const i = tp.i;
      const speed = car.speed;

      // ---------- target speed ----------
      const lead = Math.max(1, Math.round((speed * 0.32) / tr.ds));
      const prof = this.profile.v;
      let vt = prof[(i + lead) % N];
      const gs = this.relGrip();
      vt *= Math.pow(gs, 0.55);
      vt *= this.push;
      // look further ahead when carrying extra speed (tow, Boost): brake for the corner physically
      if (speed > vt + 1) {
        const gsc = Math.pow(gs, 0.55) * this.push;
        const aB = 30;
        const horizon = Math.min(N - 1, Math.ceil((speed * speed) / (2 * aB) / tr.ds) + lead + 4);
        for (let m = lead; m < horizon; m += 2) {
          const vp = prof[(i + m) % N] * gsc;
          const allow = Math.sqrt(vp * vp + 2 * aB * Math.max(0, m * tr.ds - speed * 0.12));
          if (allow < vt) vt = allow;
        }
      }
      // dirty air from a car ahead costs front downforce in corners
      if (car.tow > 0.1 && Math.abs(tr.rk[(i + lead) % N]) > 1 / 400) vt *= 1 - 0.035 * car.tow;
      // braking-zone mistakes
      const vNow = prof[i], vAhead = prof[(i + Math.round(90 / tr.ds)) % N];
      const braking = vAhead < vNow * 0.8;
      if (braking && !this.inBrakeZone) {
        this.inBrakeZone = true;
        this.defendUsed = false;
        const wet = s.weather ? s.weather.W : 0;
        const pressure = car.pressure || 0;
        const p = (0.002 + Math.pow(1 - this.r.cons / 100, 2) * 0.12 * (1 + wet * 2.5) * (1 + pressure)) * s.errorScale;
        if (Math.random() < p && s.kind !== 'timetrial') {
          this.errorKind = Math.random() < 0.6 ? 'late' : 'wide';
          this.errorMul = this.errorKind === 'late' ? 1.03 + Math.random() * 0.05 : 1.03;
          this.errorT = 3;
          car.mistakes = (car.mistakes || 0) + 1;
        }
      } else if (!braking) this.inBrakeZone = false;
      if (this.errorT > 0) { this.errorT -= dt; vt *= this.errorMul; }

      // ---------- racecraft ----------
      const rl = tr.rlo;
      let desiredBias = 0;
      let follow = Infinity; // speed cap from a car ahead
      let attack = false, defend = false;
      const myD = tp.d;
      const lookOT = s.kind === 'race' && s.phase === 'green';
      const neigh = s.neighbours(car, 170, 45);
      // lateral corridor: cars alongside fence us in (hold your lane, never squeeze into a car)
      let minD = -tr.hw[i] + 1.1, maxD = tr.hw[i] - 1.1;
      let squeezedBy = null;
      let blocked = null;
      const lap1 = s.kind === 'race' && s.raceTime < 30;
      const aggr = U.clamp((this.r.aggr + this.rivalBoost) / 100, 0.2, 1.1) * (lap1 ? 0.6 : 1);
      for (const o of neigh) {
        const ds = o.ds; // >0 ahead
        const od = o.car.trackPos.d;
        const overlapLen = ds < 0 ? 9.5 : 8.5; // nose-to-tail zone where moving across causes contact
        if (Math.abs(ds) < overlapLen) {
          if (od <= myD) minD = Math.max(minD, od + 2.55);
          else maxD = Math.min(maxD, od - 2.55);
          if (Math.abs(od - myD) < 2.3 && (!squeezedBy || Math.abs(ds) < Math.abs(squeezedBy.ds))) squeezedBy = o;
        }
        const lane = Math.min(Math.abs(od - (rl[i] + this.bias)), Math.abs(od - myD));
        const relYaw = U.wrapAngle(o.car.yaw - tr.ang[o.car.trackPos.i]);
        const ext = Math.abs(Math.sin(relYaw)) * 2.8 + Math.abs(Math.cos(relYaw)) * 0.95;
        o.ext = ext;
        if (ds >= 5.8 && ds < 170 && lane < 1.45 + ext) {
          // nearest car that will matter first (accounting for closing speed)
          const along = Math.max(0, o.car.speed * Math.cos(relYaw));
          const vAllowed = Math.sqrt(along * along + 2 * 26 * Math.max(0, ds - 8));
          o.vAllowed = vAllowed;
          if (!blocked || vAllowed < blocked.vAllowed) blocked = o;
        }
        // blue flags / quali traffic: yield to faster car behind
        if (ds < 0 && ds > -60) {
          const lapping = s.kind === 'race' && o.car.lapDist - car.lapDist > tr.L * 0.5;
          const qTraffic = s.kind !== 'race' && o.car.pushing && !car.pushing;
          if (lapping || qTraffic) {
            const side = U.sign(myD - od || 1);
            desiredBias += side * 2.4;
            vt *= 0.94;
          } else if (lookOT && ds > -22 && o.car.speed > speed - 2 && this.r.def > 60) {
            defend = true;
            if (braking && !this.defendUsed && ds > -14 && ds < -6.5) {
              // one move: cover the inside of the coming corner
              const kk = tr.k[(i + Math.round(80 / tr.ds)) % N];
              this.defendSide = kk > 0 ? 1 : -1;
              this.defendUsed = true;
              this.defendT = 2.2;
            }
          }
        }
      }
      if (this.defendT > 0) {
        this.defendT -= dt;
        const want = this.defendSide * (tr.hw[i] - 2.2) - rl[i];
        desiredBias += want * U.clamp(this.r.def / 100, 0.3, 1);
      }

      if (blocked) {
        const o = blocked.car;
        const gap = blocked.ds;
        const closing = speed - o.speed;
        const canPass = lookOT && s.raceTime > 6 && (this.paceMu >= (o.ai ? o.ai.paceMu - 0.01 : 0.9) || closing > 2 || o.slow || o.lapDist < car.lapDist - tr.L * 0.5);
        if (canPass && gap < 45) {
          attack = true;
          if (this.overtakeT <= 0) {
            const kAhead = tr.k[(i + Math.round(Math.min(220, 40 + speed * 2) / tr.ds)) % N];
            const od = o.trackPos.d;
            let side = Math.abs(kAhead) > 1 / 300 ? (kAhead > 0 ? 1 : -1) : (od > 0 ? -1 : 1);
            const room = side > 0 ? tr.hw[i] - od : tr.hw[i] + od;
            if (room < 3.6) side = -side;
            this.overtakeSide = side;
            this.overtakeT = 2.5 + aggr * 2;
          }
          const want = o.trackPos.d + this.overtakeSide * (2.9 + (1 - aggr) * 0.6) - rl[i];
          desiredBias += want;
        }
        // don't rear-end: physical stopping distance to the car ahead + a following gap
        const latNow = Math.abs(o.trackPos.d - myD);
        const danger = latNow < 1.3 + (blocked.ext || 0.95);
        const safe = 7 + (lap1 ? 2.5 : 0) + speed * (0.08 + (1 - aggr) * 0.05);
        if (danger) {
          follow = Math.min(follow, blocked.vAllowed);
          if (gap < safe + Math.max(0, closing) * 1.2 + 4) follow = Math.min(follow, Math.max(0, o.speed + (gap - safe) * 0.7));
        }
        // a much slower / stopped / spun car ahead: steer around it
        if ((closing > 12 || o.spin || o.speed < 15) && gap < 130 && !car.wantPit) {
          const od = o.trackPos.d;
          const roomR = tr.hw[i] - (od + (blocked.ext || 1)), roomL = (od - (blocked.ext || 1)) + tr.hw[i];
          const side = roomR > roomL ? 1 : -1;
          if (Math.max(roomR, roomL) > 2.4) desiredBias = od + side * ((blocked.ext || 1) + 1.6) - rl[i];
        }
      }
      if (this.overtakeT > 0) this.overtakeT -= dt;
      // squeezed with nowhere to go: back out of it rather than hit the other car
      if (minD > maxD - 0.2 && squeezedBy) {
        follow = Math.min(follow, squeezedBy.car.speed - (squeezedBy.ds > 0 ? 3 : -1));
        const mid = (minD + maxD) / 2;
        minD = maxD = U.clamp(mid, -tr.hw[i] + 1.1, tr.hw[i] - 1.1);
      }

      // pit entry: move to the pit side
      if (car.wantPit && !car.inPit) {
        const dE = tr.fwd(tp.s, tr.pit.sEntry);
        if (dE < 320) {
          const want = tr.pit.side * (tr.hw[i] - 1.6) - rl[i];
          desiredBias = want;
          if (dE < 140) vt = Math.min(vt, Math.max(tr.pit.limit + 8, dE * 0.5));
        }
      }
      // starting: hold the grid lane until the field has strung out a little
      if (s.kind === 'race' && s.raceTime < 5.5) desiredBias = car.startD - rl[i];

      // driving off the racing line (side by side, defending, overtaking): respect that path's corner speed
      {
        const tgtNow = U.clamp(rl[i] + this.bias, this.minD != null ? Math.max(minD, -tr.hw[i]) : -tr.hw[i], Math.min(maxD, tr.hw[i]));
        if (Math.abs(tgtNow - rl[i]) > 0.8 || Math.abs(myD - rl[i]) > 1.2) {
          const sp = car.spec;
          const mu = sp.mu * this.paceMu * this.profGs * gs * 0.97;
          const kd = (0.5 * sp.rho * (sp.claF + sp.claR)) / sp.mass;
          const dUse = (tgtNow + myD) / 2;
          for (let m = 2; m < 34; m += 3) {
            const q = (i + m) % N;
            const kc = tr.k[q];
            const off = U.lerp(dUse, rl[q], U.clamp(m / 34, 0, 1) * 0.5);
            const kp = Math.abs(kc / Math.max(0.2, 1 - kc * off));
            const den = kp - mu * kd;
            if (den <= 1e-5) continue;
            const vc = Math.sqrt((mu * 9.81) / den);
            const dist = m * tr.ds;
            const vAllow = Math.sqrt(vc * vc + 2 * 28 * Math.max(0, dist - 6));
            if (vAllow < vt) vt = vAllow;
          }
        }
      }

      // safety car / VSC handled by caps in session
      if (car.capSpeed) vt = Math.min(vt, car.capSpeed);
      vt = Math.min(vt, follow);

      // lane changes are progressive, and gentler the faster we go
      const maxShift = speed > 55 ? 2.2 : speed > 35 ? 3.2 : 6;
      const wantD = U.clamp(rl[i] + desiredBias, myD - maxShift, myD + maxShift);
      this.biasTarget = U.clamp(wantD - rl[i], -tr.hw[i] * 2, tr.hw[i] * 2);
      const bRate = (Math.abs(this.biasTarget) > Math.abs(this.bias) ? 1.6 : 0.8) * (speed > 55 ? 0.6 : 1);
      this.bias = U.smoothTo(this.bias, this.biasTarget, bRate, dt);
      this.minD = minD; this.maxD = maxD;

      // ---------- steering: pure pursuit ----------
      const Ld = 7 + speed * 0.42;
      const j = (i + Math.max(2, Math.round(Ld / tr.ds))) % N;
      let off = rl[j] + this.bias;
      const lim = tr.hw[j] - 1.15 + (car.wantPit ? 0.4 : 0);
      off = U.clamp(off, -lim, lim);
      if (this.minD > -tr.hw[i] + 1.2 || this.maxD < tr.hw[i] - 1.2) off = U.clamp(off, this.minD, this.maxD);
      if (this.errorKind === 'wide' && this.errorT > 0) off += U.sign(-tr.k[j]) * 1.5;
      const tx = tr.cx[j] + tr.nx[j] * off, ty = tr.cy[j] + tr.ny[j] * off;
      const dx = tx - car.x, dy = ty - car.y;
      const c = Math.cos(car.yaw), sn = Math.sin(car.yaw);
      const lx = dx * c + dy * sn, ly = -dx * sn + dy * c;
      const alpha = Math.atan2(ly, Math.max(0.5, lx));
      const dist = Math.hypot(lx, ly);
      let delta = Math.atan2(2 * APEX.Car.WB * Math.sin(alpha), dist);
      const beta = Math.atan2(car.v, Math.max(2, Math.abs(car.u)));
      // counter-steer only real slides (normal cornering has a small body slip angle)
      if (Math.abs(beta) > 0.06) delta += U.clamp((beta - Math.sign(beta) * 0.06) * 0.9, -0.07, 0.07);
      // lateral-error feedback keeps the car on its intended line at speed
      const latErr = U.clamp(tr.rlo[i] + this.bias, this.minD, this.maxD) - myD;
      delta += U.clamp(latErr, -3, 3) * 0.004 * (speed > 30 ? 1 : 0.3);
      // corridor violation (a car alongside): react immediately, don't wait for the look-ahead point
      const viol = myD < this.minD ? this.minD - myD : myD > this.maxD ? this.maxD - myD : 0;
      if (viol) delta += U.clamp(viol, -1.5, 1.5) * (speed > 55 ? 0.007 : speed > 30 ? 0.014 : 0.035);
      inp.steer = U.clamp(delta / APEX.maxSteer(speed, true), -1, 1);

      // ---------- recovery after a spin / facing the wrong way ----------
      const rel = U.wrapAngle(tr.ang[i] - car.yaw);
      if (this.recoverT > 0 || (Math.abs(rel) > 1.0 && speed < 12)) {
        if (!(this.recoverT > 0)) { this.recoverT = 4; this.reverseT = 0; }
        this.recoverT -= dt;
        if (car.wallHit > 0.5 || (this.stuckT || 0) > 1.2) { this.reverseT = 1.4; car.wallHit = 0; this.stuckT = 0; }
        if (speed < 1 && inp.throttle > 0.2) this.stuckT = (this.stuckT || 0) + dt; else this.stuckT = 0;
        if (this.reverseT > 0) {
          this.reverseT -= dt;
          inp.steer = -U.sign(rel); inp.throttle = 0; inp.brake = 0.8;
        } else {
          inp.steer = Math.abs(rel) > 0.15 ? U.sign(rel) : rel * 4; inp.throttle = 0.32; inp.brake = 0;
        }
        if (Math.abs(rel) < 0.35 && speed > 4) this.recoverT = 0;
        inp.boost = false; inp.aero = false;
        return;
      }

      // ---------- a real spin: both feet in, steer into the slide ----------
      if (Math.abs(beta) > 0.32 && speed > 10) {
        inp.brake = 1; inp.throttle = 0; inp.steer = U.clamp(beta * 2.5, -1, 1);
        inp.boost = false; inp.aero = false;
        return;
      }

      // ---------- pedals ----------
      if (car.limiter > 0) vt = Math.min(vt, car.limiter);
      const err = vt - speed;
      if (err > 0.3) {
        inp.throttle = U.clamp(0.35 + err * 0.3, 0, 1);
        inp.brake = 0;
        // ease throttle when sliding or at big steering angles at low speed
        if (Math.abs(beta) > 0.07) inp.throttle *= U.clamp(1 - (Math.abs(beta) - 0.07) * 6, 0.15, 1);
        if (car.slipR > 0.11) inp.throttle *= 0.6;
        if (car.slipF > 0.1 && speed > 15) inp.throttle *= 0.5; // understeer: lift
        if (speed < 30) inp.throttle *= 1 - 0.45 * Math.min(1, Math.abs(inp.steer));
      } else if (err < -0.6) {
        inp.throttle = 0;
        inp.brake = U.clamp(-err * 0.2, 0.05, 1);
        if (speed > 35) inp.brake *= 1 - 0.45 * Math.min(1, Math.abs(inp.steer));
        if (Math.abs(beta) > 0.07) inp.brake *= 0.5;
        // friction circle: only brake with the grip left over from cornering
        const sp = car.spec;
        const aMax = sp.mu * this.profGs * gs * (9.81 + (0.5 * sp.rho * (sp.claF + sp.claR) / sp.mass) * speed * speed);
        const latUse = U.clamp(Math.abs(car.ay) / aMax, 0, 1);
        inp.brake *= Math.max(0.12, Math.sqrt(1 - latUse * latUse));
      } else {
        inp.throttle = U.clamp(0.3 + err * 0.4, 0, 0.9);
        inp.brake = 0;
      }
      if (car.offTrack && car.speed > 25) { inp.throttle *= 0.6; }
      // rear approaching its limit: settle the car with maintenance throttle instead of lifting/braking
      if (car.slipR > 0.07 && speed > 15 && car.slipR > car.slipF * 0.9 && Math.abs(beta) < 0.2) {
        inp.brake *= 0.3;
        inp.throttle = Math.max(inp.throttle, U.clamp((car.slipR - 0.07) * 6, 0.12, 0.35));
        inp.steer *= 0.85;
      }

      // launch
      if (s.kind === 'race' && s.phase === 'green' && s.raceTime < this.reaction) { inp.throttle = 0; inp.brake = 0.5; }
      else if (s.kind === 'race' && s.raceTime < 3) inp.throttle = Math.min(inp.throttle, this.launch);

      // ---------- systems ----------
      inp.aero = s.kind !== 'race' || s.phase === 'green';
      const soc = car.soc;
      const onStraight = Math.abs(tr.rk[i]) < 1 / 500;
      inp.boost = onStraight && ((attack && blocked && blocked.ds < 30 && (soc > 0.8 || car.otEnergy > 0)) || (defend && soc > 1.4) || (s.kind !== 'race' && car.pushing && soc > 1.5) || car.otEnergy > 0.25);
      inp.handbrake = false;
    }
  }

  APEX.AIDriver = AIDriver;
})();
