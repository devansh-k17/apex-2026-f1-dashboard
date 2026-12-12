/* APEX — Track geometry: centreline, racing line, speed profiles, kerbs, run-off, barriers,
 * pit lane, grid, active-aero zones and scenery, built from a real circuit centreline. */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const U = APEX.U;
  const G = 9.81;
  const DS = 3; // metres between samples

  class Track {
    constructor(circuit) {
      this.c = circuit;
      this.theme = APEX.THEMES[circuit.theme] || APEX.THEMES.park;
      const geo = APEX.TRACK_GEO[circuit.geo];
      let raw = [];
      for (let i = 0; i < geo.pts.length; i += 2) raw.push([geo.pts[i], geo.pts[i + 1]]);
      if (circuit.reverse) raw = [raw[0]].concat(raw.slice(1).reverse());
      this._resample(raw);
      this._frames();
      this._grid();
      this._racingLine();
      this._features();
      this._pitLane();
      this._barriers();
      this._zones();
      this._gridSlots();
      this._scenery();
      this.profiles = {};
    }

    /* ---------------- geometry ---------------- */
    _resample(raw) {
      // centripetal Catmull-Rom through the raw points, then uniform arc-length resampling
      const n = raw.length;
      const dense = [];
      for (let i = 0; i < n; i++) {
        const p0 = raw[(i - 1 + n) % n], p1 = raw[i], p2 = raw[(i + 1) % n], p3 = raw[(i + 2) % n];
        const t01 = Math.pow(U.dist(p0[0], p0[1], p1[0], p1[1]) || 1e-3, 0.5);
        const t12 = Math.pow(U.dist(p1[0], p1[1], p2[0], p2[1]) || 1e-3, 0.5);
        const t23 = Math.pow(U.dist(p2[0], p2[1], p3[0], p3[1]) || 1e-3, 0.5);
        const segLen = U.dist(p1[0], p1[1], p2[0], p2[1]);
        const steps = Math.max(2, Math.ceil(segLen / 1.0));
        for (let k = 0; k < steps; k++) {
          const t = k / steps;
          const out = [0, 0];
          for (let d = 0; d < 2; d++) {
            const m1 = (p2[d] - p1[d] + t12 * ((p1[d] - p0[d]) / t01 - (p2[d] - p0[d]) / (t01 + t12)));
            const m2 = (p2[d] - p1[d] + t12 * ((p3[d] - p2[d]) / t23 - (p3[d] - p1[d]) / (t12 + t23)));
            const a = 2 * (p1[d] - p2[d]) + m1 + m2;
            const b = -3 * (p1[d] - p2[d]) - m1 - m1 - m2;
            out[d] = a * t * t * t + b * t * t + m1 * t + p1[d];
          }
          dense.push(out);
        }
      }
      let L = 0;
      const cum = [0];
      for (let i = 1; i <= dense.length; i++) {
        const a = dense[i - 1], b = dense[i % dense.length];
        L += U.dist(a[0], a[1], b[0], b[1]);
        cum.push(L);
      }
      const N = Math.round(L / DS);
      this.N = N;
      this.L = L;
      this.ds = L / N;
      let x = new Float64Array(N), y = new Float64Array(N);
      let j = 0;
      for (let i = 0; i < N; i++) {
        const s = i * this.ds;
        while (cum[j + 1] < s) j++;
        const a = dense[j], b = dense[(j + 1) % dense.length];
        const t = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
        x[i] = U.lerp(a[0], b[0], t);
        y[i] = U.lerp(a[1], b[1], t);
      }
      // gentle smoothing of digitising noise
      for (let pass = 0; pass < 45; pass++) {
        const nx = new Float64Array(N), ny = new Float64Array(N);
        for (let i = 0; i < N; i++) {
          const a = (i - 1 + N) % N, b = (i + 1) % N;
          nx[i] = x[i] * 0.5 + (x[a] + x[b]) * 0.25;
          ny[i] = y[i] * 0.5 + (y[a] + y[b]) * 0.25;
        }
        x = nx; y = ny;
      }
      // shift start line if requested
      if (this.c.startShift) {
        const sh = Math.round(this.c.startShift / this.ds);
        const rx = new Float64Array(N), ry = new Float64Array(N);
        for (let i = 0; i < N; i++) { rx[i] = x[(i + sh + N) % N]; ry[i] = y[(i + sh + N) % N]; }
        x = rx; y = ry;
      }
      this.cx = x; this.cy = y;
    }

    _frames() {
      const N = this.N, x = this.cx, y = this.cy;
      this.tx = new Float32Array(N); this.ty = new Float32Array(N);
      this.nx = new Float32Array(N); this.ny = new Float32Array(N);
      this.ang = new Float32Array(N);
      this.k = new Float32Array(N);
      this.hw = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const a = (i - 2 + N) % N, b = (i + 2) % N;
        let dx = x[b] - x[a], dy = y[b] - y[a];
        const l = Math.hypot(dx, dy) || 1;
        dx /= l; dy /= l;
        this.tx[i] = dx; this.ty[i] = dy;
        this.nx[i] = -dy; this.ny[i] = dx; // right-hand normal (y points south)
        this.ang[i] = Math.atan2(dy, dx);
        this.hw[i] = this.c.width / 2;
      }
      const kr = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const a = (i - 2 + N) % N, b = (i + 2) % N;
        kr[i] = U.wrapAngle(this.ang[b] - this.ang[a]) / (4 * this.ds);
      }
      for (let i = 0; i < N; i++) {
        let s = 0;
        for (let o = -3; o <= 3; o++) s += kr[(i + o + N) % N];
        this.k[i] = s / 7;
      }
      let turn = 0;
      for (let i = 0; i < N; i++) turn += this.k[i] * this.ds;
      this.clockwise = turn > 0;
      // bounds
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < N; i++) {
        x0 = Math.min(x0, x[i]); x1 = Math.max(x1, x[i]);
        y0 = Math.min(y0, y[i]); y1 = Math.max(y1, y[i]);
      }
      this.bounds = { x0, y0, x1, y1 };
    }

    _grid() {
      // spatial hash of centreline samples for global queries
      const cell = 40;
      this.cell = cell;
      this.cells = new Map();
      for (let i = 0; i < this.N; i++) {
        const key = Math.floor(this.cx[i] / cell) + ',' + Math.floor(this.cy[i] / cell);
        let a = this.cells.get(key);
        if (!a) this.cells.set(key, (a = []));
        a.push(i);
      }
    }

    /** indices of centreline samples within ~r metres of (x,y) */
    near(x, y, r) {
      const c = this.cell, out = [];
      const gx0 = Math.floor((x - r) / c), gx1 = Math.floor((x + r) / c);
      const gy0 = Math.floor((y - r) / c), gy1 = Math.floor((y + r) / c);
      for (let gx = gx0; gx <= gx1; gx++)
        for (let gy = gy0; gy <= gy1; gy++) {
          const a = this.cells.get(gx + ',' + gy);
          if (a) for (let k = 0; k < a.length; k++) out.push(a[k]);
        }
      return out;
    }

    /** distance along track between indices (signed, shortest) */
    idxDelta(a, b) {
      let d = b - a;
      if (d > this.N / 2) d -= this.N;
      if (d < -this.N / 2) d += this.N;
      return d;
    }

    nearestGlobal(x, y) {
      let best = -1, bd = Infinity;
      let cand = this.near(x, y, 60);
      if (!cand.length) cand = Array.from({ length: this.N }, (_, i) => i);
      for (const i of cand) {
        const d = (this.cx[i] - x) ** 2 + (this.cy[i] - y) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      return best;
    }

    /** project a world point onto the centreline using a local search around hint */
    project(x, y, hint, out) {
      out = out || {};
      const N = this.N;
      let best = hint, bd = Infinity;
      if (hint == null || hint < 0) {
        best = this.nearestGlobal(x, y);
      } else {
        for (let o = -12; o <= 24; o++) {
          const i = (hint + o + N) % N;
          const d = (this.cx[i] - x) ** 2 + (this.cy[i] - y) ** 2;
          if (d < bd) { bd = d; best = i; }
        }
        if (bd > 900) {
          // lost (e.g. teleport) — fall back to a wider search but stay local to avoid jumping roads
          for (let o = -80; o <= 80; o++) {
            const i = (hint + o + N) % N;
            const d = (this.cx[i] - x) ** 2 + (this.cy[i] - y) ** 2;
            if (d < bd) { bd = d; best = i; }
          }
        }
      }
      const i = best;
      const dx = x - this.cx[i], dy = y - this.cy[i];
      let s = i * this.ds + dx * this.tx[i] + dy * this.ty[i];
      if (s < 0) s += this.L;
      if (s >= this.L) s -= this.L;
      out.i = i;
      out.s = s;
      out.d = dx * this.nx[i] + dy * this.ny[i];
      return out;
    }

    /** interpolated frame at distance s */
    frameAt(s) {
      s = ((s % this.L) + this.L) % this.L;
      const f = s / this.ds;
      const i = Math.floor(f) % this.N, j = (i + 1) % this.N, t = f - Math.floor(f);
      return {
        i, t,
        x: U.lerp(this.cx[i], this.cx[j], t), y: U.lerp(this.cy[i], this.cy[j], t),
        nx: U.lerp(this.nx[i], this.nx[j], t), ny: U.lerp(this.ny[i], this.ny[j], t),
        ang: U.angleLerp(this.ang[i], this.ang[j], t),
      };
    }
    pointAt(s, d) {
      const f = this.frameAt(s);
      return { x: f.x + f.nx * d, y: f.y + f.ny * d, ang: f.ang };
    }
    idx(s) { return Math.floor((((s % this.L) + this.L) % this.L) / this.ds) % this.N; }
    sOf(i) { return i * this.ds; }
    wrapS(s) { return ((s % this.L) + this.L) % this.L; }
    /** forward distance from a to b along the lap */
    fwd(a, b) { let d = b - a; if (d < 0) d += this.L; return d; }

    /* ---------------- racing line ---------------- */
    _racingLine() {
      const N = this.N;
      const lim = new Float32Array(N);
      for (let i = 0; i < N; i++) lim[i] = this.hw[i] - 1.0;
      // coarse pass (every 4th sample) then fine pass
      const step = 4, M = Math.floor(N / step);
      let o = new Float64Array(M);
      const cxs = (j) => this.cx[j * step], cys = (j) => this.cy[j * step];
      for (let it = 0; it < 700; it++) {
        for (let j = 0; j < M; j++) {
          const a = (j - 1 + M) % M, b = (j + 1) % M;
          const ia = a * step, ib = b * step, ii = j * step;
          const ax = cxs(a) + this.nx[ia] * o[a], ay = cys(a) + this.ny[ia] * o[a];
          const bx = cxs(b) + this.nx[ib] * o[b], by = cys(b) + this.ny[ib] * o[b];
          const mx = (ax + bx) / 2 - cxs(j), my = (ay + by) / 2 - cys(j);
          const want = mx * this.nx[ii] + my * this.ny[ii];
          o[j] = U.clamp(o[j] + (want - o[j]) * 0.8, -lim[ii], lim[ii]);
        }
      }
      const rlo = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        const j = Math.floor(i / step) % M, t = (i % step) / step;
        rlo[i] = U.lerp(o[j], o[(j + 1) % M], t);
      }
      for (let it = 0; it < 120; it++) {
        for (let i = 0; i < N; i++) {
          const a = (i - 2 + N) % N, b = (i + 2) % N;
          const ax = this.cx[a] + this.nx[a] * rlo[a], ay = this.cy[a] + this.ny[a] * rlo[a];
          const bx = this.cx[b] + this.nx[b] * rlo[b], by = this.cy[b] + this.ny[b] * rlo[b];
          const mx = (ax + bx) / 2 - this.cx[i], my = (ay + by) / 2 - this.cy[i];
          const want = mx * this.nx[i] + my * this.ny[i];
          rlo[i] = U.clamp(rlo[i] + (want - rlo[i]) * 0.5, -lim[i], lim[i]);
        }
      }
      // remove cusps: smooth the line positions, then re-project onto the normals
      let px = new Float64Array(N), py = new Float64Array(N);
      for (let i = 0; i < N; i++) { px[i] = this.cx[i] + this.nx[i] * rlo[i]; py[i] = this.cy[i] + this.ny[i] * rlo[i]; }
      for (let pass = 0; pass < 12; pass++) {
        const qx = new Float64Array(N), qy = new Float64Array(N);
        for (let i = 0; i < N; i++) {
          const a = (i - 1 + N) % N, b = (i + 1) % N;
          qx[i] = px[i] * 0.5 + (px[a] + px[b]) * 0.25;
          qy[i] = py[i] * 0.5 + (py[a] + py[b]) * 0.25;
        }
        px = qx; py = qy;
      }
      for (let i = 0; i < N; i++) rlo[i] = U.clamp((px[i] - this.cx[i]) * this.nx[i] + (py[i] - this.cy[i]) * this.ny[i], -lim[i], lim[i]);
      this.rlo = new Float32Array(rlo);
      this.rx = new Float64Array(N); this.ry = new Float64Array(N);
      for (let i = 0; i < N; i++) {
        this.rx[i] = this.cx[i] + this.nx[i] * rlo[i];
        this.ry[i] = this.cy[i] + this.ny[i] * rlo[i];
      }
      // curvature and spacing along the racing line
      this.rk = new Float32Array(N);
      this.rds = new Float32Array(N);
      const kr = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const a = (i - 4 + N) % N, b = (i + 4) % N;
        const ax = this.rx[a], ay = this.ry[a], px = this.rx[i], py = this.ry[i], bx = this.rx[b], by = this.ry[b];
        const cr = (px - ax) * (by - ay) - (py - ay) * (bx - ax);
        const d1 = Math.hypot(px - ax, py - ay), d2 = Math.hypot(bx - px, by - py), d3 = Math.hypot(bx - ax, by - ay);
        kr[i] = (2 * cr) / (d1 * d2 * d3 || 1);
        const n = (i + 1) % N;
        this.rds[i] = Math.hypot(this.rx[n] - px, this.ry[n] - py);
      }
      for (let i = 0; i < N; i++) {
        let s = 0;
        for (let o2 = -3; o2 <= 3; o2++) s += kr[(i + o2 + N) % N];
        this.rk[i] = U.clamp(s / 7, -1 / 9, 1 / 9);
      }
    }

    /** Speed profile along the racing line for a car spec. Cached by spec.key. */
    profile(spec) {
      if (this.profiles[spec.key]) return this.profiles[spec.key];
      const N = this.N, k = this.rk, ds = this.rds;
      const mu = spec.mu, kd = spec.kDown, kdr = spec.kDrag, m = spec.mass;
      const vmax = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        let kk = Math.abs(k[i]);
        for (let o = -3; o <= 3; o++) kk = Math.max(kk, Math.abs(k[(i + o + N) % N]) * (o === 0 ? 1 : 0.97));
        const den = kk - mu * kd;
        vmax[i] = den <= 1e-6 ? spec.vTop : Math.min(spec.vTop, Math.sqrt((mu * G) / den));
      }
      // start from slowest point for loop closure
      let start = 0;
      for (let i = 1; i < N; i++) if (vmax[i] < vmax[start]) start = i;
      const v = Float32Array.from(vmax);
      const grip = (vv) => mu * (G + kd * vv * vv);
      // forward (acceleration)
      for (let n = 0; n < N; n++) {
        const i = (start + n) % N, j = (i + 1) % N;
        const vi = Math.max(v[i], 1);
        const aLat = vi * vi * Math.abs(k[i]);
        const g = grip(vi);
        const avail = Math.sqrt(Math.max(0, g * g - aLat * aLat)) * 0.62; // rear axle share
        const aPow = spec.power(vi) / (m * vi);
        const drg = this.zoneFlag && this.zoneFlag[i] && spec.kDragSM ? spec.kDragSM : kdr;
        const a = Math.min(aPow, avail) - drg * vi * vi - 0.12;
        const vn = Math.sqrt(Math.max(1, vi * vi + 2 * a * ds[i]));
        if (vn < v[j]) v[j] = vn;
      }
      // backward (braking)
      for (let n = 0; n < N; n++) {
        const j = (start - n + N) % N, i = (j - 1 + N) % N;
        const vj = Math.max(v[j], 1);
        const aLat = vj * vj * Math.abs(k[j]);
        const g = grip(vj) * spec.brakeEff;
        const avail = Math.sqrt(Math.max(0, g * g - aLat * aLat));
        const a = Math.min(avail, spec.brakeMax) + kdr * vj * vj;
        const vp = Math.sqrt(vj * vj + 2 * a * ds[i]);
        if (vp < v[i]) v[i] = vp;
      }
      let t = 0;
      for (let i = 0; i < N; i++) t += ds[i] / Math.max(1, (v[i] + v[(i + 1) % N]) / 2);
      const res = { v, lapTime: t };
      this.profiles[spec.key] = res;
      return res;
    }

    /* ---------------- kerbs, run-off ---------------- */
    _features() {
      const N = this.N;
      this.kerbL = new Uint8Array(N); this.kerbR = new Uint8Array(N);
      const kin = 1 / 260, kout = 1 / 140;
      const markL = new Uint8Array(N), markR = new Uint8Array(N);
      for (let i = 0; i < N; i++) {
        const k = this.k[i], ak = Math.abs(k);
        if (ak > kin) { if (k > 0) markR[i] = 1; else markL[i] = 1; }
        if (ak > kout) { if (k > 0) markL[i] = 1; else markR[i] = 1; }
      }
      const dil = 5;
      for (let i = 0; i < N; i++) {
        for (let o = -dil; o <= dil; o++) {
          const j = (i + o + N) % N;
          if (markL[j]) this.kerbL[i] = 1;
          if (markR[j]) this.kerbR[i] = 1;
        }
      }
      // crossings (figure-of-eight bridges): find samples overlapping a non-local part of the track
      this.cross = new Uint8Array(N);
      this.bridge = new Uint8Array(N);
      for (let i = 0; i < N; i++) {
        for (const j of this.near(this.cx[i], this.cy[i], 25)) {
          if (Math.abs(this.idxDelta(i, j)) < 60) continue;
          const d = Math.hypot(this.cx[j] - this.cx[i], this.cy[j] - this.cy[i]);
          if (d < this.hw[i] + this.hw[j] + 2) {
            this.cross[i] = 1;
            if (j < i) this.bridge[i] = 1; // later part of the lap goes over the top
          }
        }
      }
      for (let pass = 0; pass < 2; pass++) {
        const c2 = Uint8Array.from(this.cross), b2 = Uint8Array.from(this.bridge);
        for (let i = 0; i < N; i++) {
          for (let o = -10; o <= 10; o++) {
            const j = (i + o + N) % N;
            if (c2[j]) this.cross[i] = 1;
            if (b2[j]) this.bridge[i] = 1;
          }
        }
      }
      for (let i = 0; i < N; i++) if (this.cross[i]) { this.kerbL[i] = 0; this.kerbR[i] = 0; }
      this.kerbW = 1.3;
      // run-off surface: 0 grass, 1 gravel, 2 tarmac
      const tarmacTheme = ['modern', 'desert', 'tropical', 'city', 'waterfront'].includes(this.c.theme) || this.c.type !== 'permanent';
      this.runL = new Uint8Array(N); this.runR = new Uint8Array(N);
      for (let i = 0; i < N; i++) {
        const k = this.k[i], ak = Math.abs(k);
        let outL = 0, outR = 0;
        if (ak > 1 / 450) {
          const type = tarmacTheme ? 2 : (ak > 1 / 120 ? 1 : 2);
          if (k > 0) outL = type; else outR = type;
          if (!tarmacTheme && ak > 1 / 90) { if (k > 0) outR = 2; else outL = 2; }
        }
        this.runL[i] = outL; this.runR[i] = outR;
      }
      // widen run-off zones a little around corners (dilate)
      const l2 = Uint8Array.from(this.runL), r2 = Uint8Array.from(this.runR);
      for (let i = 0; i < N; i++) {
        for (let o = -6; o <= 12; o++) {
          const j = (i - o + N) % N;
          if (l2[j] && !this.runL[i]) this.runL[i] = l2[j];
          if (r2[j] && !this.runR[i]) this.runR[i] = r2[j];
        }
      }
    }

    /* ---------------- pit lane ---------------- */
    _pitLane() {
      const N = this.N, L = this.L;
      const hw = this.hw[0];
      const entryLen = 400, exitLen = 340, ramp = 115;
      const tryBuild = (side, sE, sX, laneOff) => {
        const pts = [];
        const total = this.fwd(sE, sX);
        for (let u = 0; u <= total; u += 3) {
          const s = this.wrapS(sE + u);
          const f = this.frameAt(s);
          const r1 = U.smoothstep(0, ramp, u), r2 = U.smoothstep(0, ramp, total - u);
          const off = side * U.lerp(hw - 1.2, hw + laneOff, Math.min(r1, r2));
          pts.push({ x: f.x + f.nx * off, y: f.y + f.ny * off, s, u, off });
        }
        // validate clearance from non-local track
        let bad = 0;
        for (const p of pts) {
          if (Math.abs(p.off) < hw + 3) continue;
          for (const j of this.near(p.x, p.y, 30)) {
            if (Math.abs(this.idxDelta(this.idx(p.s), j)) < 40) continue;
            if (Math.hypot(this.cx[j] - p.x, this.cy[j] - p.y) < this.hw[j] + 9) { bad++; break; }
          }
        }
        return { pts, bad, side, sE, sX, total, laneOff };
      };
      const inside = this.clockwise ? 1 : -1;
      const opts = [];
      for (const side of [inside, -inside]) {
        for (const scale of [1, 0.8, 0.65]) {
          opts.push(tryBuild(side, this.wrapS(L - entryLen * scale), exitLen * scale, 7.5));
        }
      }
      let best = opts[0];
      for (const o of opts) if (o.bad < best.bad) best = o;
      const pl = best;
      this.pit = {
        side: pl.side, sEntry: pl.sE, sExit: pl.sX, len: pl.total, pts: pl.pts, laneOff: pl.laneOff,
        limit: (this.c.pit || 80) / 3.6, ramp,
      };
      // speed-limit lines and team boxes
      const usable0 = ramp + 25, usable1 = pl.total - ramp - 25;
      this.pit.limitIn = usable0 - 15;
      this.pit.limitOut = usable1 + 15;
      const order = APEX.PIT_ORDER;
      const spacing = Math.min(17, (usable1 - usable0) / order.length);
      const mid = (usable0 + usable1) / 2;
      this.pit.boxes = {};
      order.forEach((tid, k) => {
        const u = mid + (k - (order.length - 1) / 2) * spacing;
        this.pit.boxes[tid] = u;
      });
      this.pit.boxSpacing = spacing;
    }
    /** position on the pit path at distance u from pit entry; lateral extra pushes toward the boxes */
    pitPoint(u, extra = 0) {
      const pts = this.pit.pts;
      const f = U.clamp(u / 3, 0, pts.length - 1.001);
      const i = Math.floor(f), t = f - i;
      const a = pts[i], b = pts[Math.min(i + 1, pts.length - 1)];
      const fr = this.frameAt(U.lerp(a.s, a.s + this.fwd(a.s, b.s), t));
      const x = U.lerp(a.x, b.x, t) + fr.nx * this.pit.side * extra;
      const y = U.lerp(a.y, b.y, t) + fr.ny * this.pit.side * extra;
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      return { x, y, ang, s: this.wrapS(a.s + this.fwd(a.s, b.s) * t) };
    }
    inPitRange(s) { return this.fwd(this.pit.sEntry, s) <= this.pit.len; }

    /* ---------------- barriers ---------------- */
    _barriers() {
      const N = this.N, type = this.c.type;
      this.bL = new Float32Array(N); this.bR = new Float32Array(N);
      const base = type === 'street' ? 2.4 : type === 'hybrid' ? 6 : 13;
      const extra = type === 'street' ? 2.5 : type === 'hybrid' ? 12 : 26;
      for (let i = 0; i < N; i++) {
        const k = this.k[i], ak = Math.abs(k);
        const cornerness = U.clamp(ak * 160, 0, 1);
        const hw = this.hw[i];
        let l = hw + base, r = hw + base;
        if (k > 0) l += extra * cornerness; else r += extra * cornerness;
        this.bL[i] = l; this.bR[i] = r;
      }
      // smooth
      for (let pass = 0; pass < 3; pass++) {
        const l2 = Float32Array.from(this.bL), r2 = Float32Array.from(this.bR);
        for (let i = 0; i < N; i++) {
          let sl = 0, sr = 0;
          for (let o = -8; o <= 8; o++) { sl += l2[(i + o + N) % N]; sr += r2[(i + o + N) % N]; }
          this.bL[i] = Math.max(l2[i] * 0.3 + (sl / 17) * 0.7, this.hw[i] + 1.6);
          this.bR[i] = Math.max(r2[i] * 0.3 + (sr / 17) * 0.7, this.hw[i] + 1.6);
        }
      }
      // keep clear of other parts of the track
      for (let i = 0; i < N; i++) {
        for (const side of [-1, 1]) {
          const arr = side < 0 ? this.bL : this.bR;
          const max = arr[i];
          for (let q = this.hw[i] + 2; q <= max + 2; q += 2.5) {
            const px = this.cx[i] + this.nx[i] * side * q, py = this.cy[i] + this.ny[i] * side * q;
            let hit = false;
            for (const j of this.near(px, py, 20)) {
              if (Math.abs(this.idxDelta(i, j)) < 50) continue;
              if (Math.hypot(this.cx[j] - px, this.cy[j] - py) < this.hw[j] + 4) { hit = true; break; }
            }
            if (hit) { arr[i] = Math.max(this.hw[i] + 1.2, Math.min(arr[i], (q - this.hw[i]) * 0.5 + this.hw[i])); break; }
          }
        }
      }
      // pit wall along the pit lane
      const p = this.pit;
      for (let i = 0; i < N; i++) {
        const s = i * this.ds;
        if (this.inPitRange(s)) {
          const u = this.fwd(p.sEntry, s);
          if (u > 20 && u < p.len - 20) {
            if (p.side > 0) this.bR[i] = Math.min(this.bR[i], this.hw[i] + 2.2);
            else this.bL[i] = Math.min(this.bL[i], this.hw[i] + 2.2);
          }
        }
      }
      for (let i = 0; i < N; i++) if (this.cross[i]) { this.bL[i] = Math.max(this.bL[i], this.hw[i] + 1.2); this.bR[i] = Math.max(this.bR[i], this.hw[i] + 1.2); }
    }

    /* ---------------- straight-mode zones, sectors, detection ---------------- */
    _zones() {
      const N = this.N;
      const straight = new Uint8Array(N);
      for (let i = 0; i < N; i++) straight[i] = Math.abs(this.rk[i]) < 1 / 700 ? 1 : 0;
      // find runs (handle wrap by starting at a non-straight sample)
      let s0 = 0;
      while (s0 < N && straight[s0]) s0++;
      const runs = [];
      let cur = -1;
      for (let n = 0; n <= N; n++) {
        const i = (s0 + n) % N;
        if (straight[i] && n < N) { if (cur < 0) cur = n; }
        else if (cur >= 0) { runs.push([cur + s0, n + s0]); cur = -1; }
      }
      const zones = [];
      for (const [a, b] of runs) {
        const len = (b - a) * this.ds;
        if (len >= 420) zones.push({ s0: this.wrapS((a + 18) * this.ds), s1: this.wrapS((b - 12) * this.ds), len: len - 90 });
      }
      zones.sort((p, q) => q.len - p.len);
      this.zones = zones.slice(0, 4).sort((p, q) => p.s0 - q.s0);
      this.zoneFlag = new Uint8Array(N);
      for (const z of this.zones) {
        for (let u = 0; u < this.fwd(z.s0, z.s1); u += this.ds) this.zoneFlag[this.idx(z.s0 + u)] = 1;
      }
      // detection point: just before the zone that contains / precedes the line
      let det = this.L - 220;
      let bestD = Infinity;
      for (const z of this.zones) {
        const d = this.fwd(z.s0, 0);
        if (d < bestD && d < this.L * 0.5) { bestD = d; det = this.wrapS(z.s0 - 60); }
      }
      this.detection = det;
      this.sectors = [this.L / 3, (2 * this.L) / 3];
      this.miniCount = Math.ceil(this.L / 50);
    }
    inZone(s) { return !!this.zoneFlag[this.idx(s)]; }
    sectorOf(s) { return s < this.sectors[0] ? 0 : s < this.sectors[1] ? 1 : 2; }

    /* ---------------- starting grid ---------------- */
    _gridSlots() {
      // pole on the inside of the first significant corner
      let side = 1;
      for (let i = 0; i < this.N / 3; i++) {
        if (Math.abs(this.k[i]) > 1 / 200) { side = this.k[i] > 0 ? 1 : -1; break; }
      }
      this.poleSide = side;
      this.slots = [];
      const lat = Math.min(2.7, this.hw[0] - 1.6);
      for (let p = 0; p < 26; p++) {
        const s = this.wrapS(-9 - 8 * p);
        const d = (p % 2 === 0 ? side : -side) * lat;
        const pt = this.pointAt(s, d);
        this.slots.push({ s, d, x: pt.x, y: pt.y, ang: pt.ang });
      }
    }

    /* ---------------- scenery ---------------- */
    _scenery() {
      const rng = U.rng('scenery:' + this.c.id);
      const th = this.theme;
      const objs = (this.objects = []);
      const N = this.N;
      const clearAt = (x, y, need) => {
        for (const j of this.near(x, y, need + 30)) {
          const d = Math.hypot(this.cx[j] - x, this.cy[j] - y);
          if (d < need + Math.max(this.bL[j], this.bR[j])) return false;
        }
        // keep the pit complex clear
        for (let k = 0; k < this.pit.pts.length; k += 4) {
          const p = this.pit.pts[k];
          if (Math.hypot(p.x - x, p.y - y) < need + 40) return false;
        }
        return true;
      };
      const minDistTrack = (x, y) => {
        let best = Infinity;
        for (const j of this.near(x, y, 200)) best = Math.min(best, Math.hypot(this.cx[j] - x, this.cy[j] - y));
        return best;
      };
      // pit building + garages
      const p = this.pit;
      for (const tid of APEX.PIT_ORDER) {
        const u = p.boxes[tid];
        const a = this.pitPoint(u, 11.5), team = APEX.teamById(tid);
        objs.push({ t: 'garage', x: a.x, y: a.y, rot: a.ang, w: p.boxSpacing - 1.5, l: 12, h: 4.8, color: team.colour, team: tid });
      }
      {
        const u0 = p.boxes[APEX.PIT_ORDER[0]] - p.boxSpacing, u1 = p.boxes[APEX.PIT_ORDER[APEX.PIT_ORDER.length - 1]] + p.boxSpacing;
        for (let u = u0; u < u1; u += 30) {
          const a = this.pitPoint(u + 15, 26);
          objs.push({ t: 'building', x: a.x, y: a.y, rot: a.ang, w: 30, l: 14, h: 9, color: '#d9dce1', roof: '#9aa0a8' });
        }
      }
      // main grandstand opposite the pits
      for (let u = -260; u < 160; u += 42) {
        const s = this.wrapS(u);
        const i = this.idx(s);
        const side = -p.side;
        const b = side > 0 ? this.bR[i] : this.bL[i];
        const pt = this.pointAt(s + 21, side * (b + 11));
        if (clearAt(pt.x, pt.y, 4)) objs.push({ t: 'stand', x: pt.x, y: pt.y, rot: pt.ang + (side > 0 ? 0 : Math.PI), w: 40, l: 18, h: 14, color: '#5b6270', seed: rng() });
      }
      // grandstands at big braking zones (outside of slow corners)
      const corners = [];
      for (let i = 0; i < N; i++) {
        const ak = Math.abs(this.k[i]);
        if (ak > 1 / 60 && ak >= Math.abs(this.k[(i - 1 + N) % N]) && ak >= Math.abs(this.k[(i + 1) % N])) corners.push(i);
      }
      U.shuffle(corners, rng).slice(0, 6).forEach((i) => {
        const side = this.k[i] > 0 ? -1 : 1;
        const b = side > 0 ? this.bR[i] : this.bL[i];
        const pt = this.pointAt(i * this.ds, side * (b + 12));
        if (clearAt(pt.x, pt.y, 6)) objs.push({ t: 'stand', x: pt.x, y: pt.y, rot: pt.ang + (side > 0 ? 0 : Math.PI), w: 48, l: 16, h: 12, color: '#4d5563', seed: rng() });
      });
      // start gantry
      {
        const f = this.frameAt(2);
        objs.push({ t: 'gantry', x: f.x, y: f.y, rot: f.ang, w: this.hw[0] * 2 + 6, h: 7.5 });
      }
      // vegetation / buildings on a jittered grid
      const b = this.bounds, cell = th.urban ? 34 : 21;
      const dens = { park: 0.5, forest: 0.85, modern: 0.25, alpine: 0.65, tropical: 0.38, desert: 0.06, dunes: 0.25, city: 0.62, waterfront: 0.45 }[this.c.theme] || 0.4;
      for (let x = b.x0 - 180; x < b.x1 + 180; x += cell) {
        for (let y = b.y0 - 180; y < b.y1 + 180; y += cell) {
          if (rng() > dens) continue;
          const px = x + rng() * cell, py = y + rng() * cell;
          const dt = minDistTrack(px, py);
          if (dt > 190) continue;
          if (th.urban && rng() < 0.85) {
            const w = 14 + rng() * 22, l = 14 + rng() * 22;
            if (!clearAt(px, py, Math.max(w, l) * 0.75 + 4)) continue;
            const h = 8 + Math.pow(rng(), 1.6) * (this.c.id === 'monaco' ? 45 : 70);
            objs.push({ t: 'building', x: px, y: py, rot: rng() * 0.3, w, l, h, color: rng.pick(th.build), roof: '#6b7079', win: rng() < 0.7 });
          } else {
            if (!clearAt(px, py, 5)) continue;
            const palm = th.palm && rng() < 0.75;
            objs.push({ t: palm ? 'palm' : 'tree', x: px, y: py, r: palm ? 3 + rng() * 1.5 : 3.5 + rng() * 4, h: palm ? 9 + rng() * 4 : 6 + rng() * 9, color: rng.pick(th.tree) });
          }
        }
      }
      // floodlights for night races
      if (this.c.night) {
        for (let i = 0; i < N; i += 22) {
          const side = (i / 22) % 2 ? 1 : -1;
          const bb = side > 0 ? this.bR[i] : this.bL[i];
          const pt = this.pointAt(i * this.ds, side * (bb + 3));
          objs.push({ t: 'light', x: pt.x, y: pt.y, h: 14 });
        }
      }
      // spatial buckets for culling
      this.objCell = 120;
      this.objBuckets = new Map();
      objs.forEach((o, k) => {
        const key = Math.floor(o.x / this.objCell) + ',' + Math.floor(o.y / this.objCell);
        let a = this.objBuckets.get(key);
        if (!a) this.objBuckets.set(key, (a = []));
        a.push(k);
      });
    }
    objectsNear(x, y, r) {
      const c = this.objCell, out = [];
      for (let gx = Math.floor((x - r) / c); gx <= Math.floor((x + r) / c); gx++)
        for (let gy = Math.floor((y - r) / c); gy <= Math.floor((y + r) / c); gy++) {
          const a = this.objBuckets.get(gx + ',' + gy);
          if (a) for (const k of a) out.push(this.objects[k]);
        }
      return out;
    }

    /** decimated outline for mini-maps */
    outline(step = 4) {
      const out = [];
      for (let i = 0; i < this.N; i += step) out.push([this.cx[i], this.cy[i]]);
      return out;
    }
  }

  APEX.Track = Track;
  APEX.trackCache = {};
  APEX.getTrack = (id) => APEX.trackCache[id] || (APEX.trackCache[id] = new Track(APEX.circuitById(id)));
})();
