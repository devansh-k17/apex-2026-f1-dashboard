/* APEX — world renderer. A tilted "broadcast" perspective camera (or pure overhead) projects the
 * flat circuit world onto a 2D canvas: grass, run-off, kerbs, asphalt, lines, pit lane & garages,
 * barriers with ad boards, grandstands, buildings, trees, floodlights, cars, shadows and particles. */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const U = APEX.U;

  /* ---------------- camera ---------------- */
  class Camera {
    constructor() {
      this.x = 0; this.y = 0; this.yaw = 0; this.pitch = 0.77; this.dist = 80; this.fov = 0.96;
      this.W = 1280; this.H = 720; this.F = 800;
      this.mode = 'tv';
      this.zoom = 1;
      this.shake = 0;
    }
    resize(W, H) { this.W = W; this.H = H; this.F = (H / 2) / Math.tan(this.fov / 2); }
    /** follow a car; v = speed */
    follow(car, dt, snap) {
      const v = car.speed;
      const modes = {
        tv: { pitch: 0.80, h: 46, hv: 0.36, look: 0.06 },
        high: { pitch: 1.08, h: 70, hv: 0.45, look: 0.1 },
        chase: { pitch: 0.56, h: 20, hv: 0.15, look: 0.04 },
        overhead: { pitch: Math.PI / 2 - 0.001, h: 95, hv: 0.6, look: 0.12 },
      };
      const m = modes[this.mode] || modes.tv;
      const hdg = car.speed > 6 ? Math.atan2(car.vy, car.vx) : car.yaw;
      const blendHdg = U.angleLerp(car.yaw, hdg, U.clamp(Math.abs(car.v) / 6, 0, 0.6));
      if (snap) this.yaw = blendHdg;
      else this.yaw = U.angleLerp(this.yaw, blendHdg, 1 - Math.exp(-3.2 * dt));
      this.pitch = snap ? m.pitch : U.smoothTo(this.pitch, m.pitch, 3, dt);
      const height = (m.h + v * m.hv) * this.zoom;
      // keep the car about 70% down the screen
      const below = Math.atan((0.22 * this.H) / this.F);
      const p = this.pitch;
      const tanP = Math.tan(p), tanPB = Math.tan(Math.min(1.5707, p + below));
      const look = p > 1.5 ? height * Math.tan(this.fov / 2) * 0.36 : height * (1 / tanP - 1 / tanPB);
      const tx = car.x + Math.cos(this.yaw) * look, ty = car.y + Math.sin(this.yaw) * look;
      if (snap) { this.x = tx; this.y = ty; this.h = height; }
      else {
        const k = 1 - Math.exp(-9 * dt);
        this.x += (tx - this.x) * k; this.y += (ty - this.y) * k;
        this.h = U.smoothTo(this.h || height, height, 2.5, dt);
      }
      this.dist = this.h / Math.sin(this.pitch);
    }
    begin() {
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      this.fx = c; this.fy = s; this.rx = -s; this.ry = c;
      this.sp = Math.sin(this.pitch); this.cp = Math.cos(this.pitch);
      let sx = 0, sy = 0;
      if (this.shake > 0) { sx = (Math.random() - 0.5) * this.shake; sy = (Math.random() - 0.5) * this.shake; }
      // camera position = target - viewDir * dist ; viewDir = f*cos(p) - z*sin(p)
      this.cx = this.x - this.fx * this.cp * this.dist + sx;
      this.cy = this.y - this.fy * this.cp * this.dist + sy;
      this.cz = this.sp * this.dist;
      this.near = 1.2;
      // ground radius worth drawing
      const farAng = this.pitch - this.fov / 2;
      this.viewR = farAng < 0.08 ? 900 : Math.min(900, this.cz / Math.tan(farAng) + 60);
    }
    /** transform world point into camera space (writes into o) */
    cam(x, y, z, o) {
      const dx = x - this.cx, dy = y - this.cy, dz = z - this.cz;
      const df = dx * this.fx + dy * this.fy;
      o.x = dx * this.rx + dy * this.ry;
      o.y = df * this.sp + dz * this.cp;
      o.z = df * this.cp - dz * this.sp;
      return o;
    }
    toScreen(c, o) {
      o.x = this.W / 2 + (this.F * c.x) / c.z;
      o.y = this.H / 2 - (this.F * c.y) / c.z;
      o.s = this.F / c.z;
      return o;
    }
    project(x, y, z, o) {
      const c = this.cam(x, y, z, Camera._t);
      o = o || {};
      if (c.z < this.near) { o.ok = false; return o; }
      this.toScreen(c, o);
      o.ok = true; o.z = c.z;
      return o;
    }
  }
  Camera._t = { x: 0, y: 0, z: 0 };
  APEX.Camera = Camera;

  /* ---------------- polygon helpers with near-plane clipping ---------------- */
  const P = { xs: new Float64Array(4096), ys: new Float64Array(4096), zs: new Float64Array(4096) };
  const C1 = { xs: new Float64Array(4096), ys: new Float64Array(4096), zs: new Float64Array(4096) };
  const tmp = { x: 0, y: 0, z: 0 };

  function pathPoly(ctx, cam, n) {
    // P holds camera-space points; clip against z >= near into C1, then project & path
    const near = cam.near;
    let m = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const za = P.zs[i], zb = P.zs[j];
      const ina = za >= near, inb = zb >= near;
      if (ina) { C1.xs[m] = P.xs[i]; C1.ys[m] = P.ys[i]; C1.zs[m] = za; m++; }
      if (ina !== inb) {
        const t = (near - za) / (zb - za);
        C1.xs[m] = P.xs[i] + (P.xs[j] - P.xs[i]) * t;
        C1.ys[m] = P.ys[i] + (P.ys[j] - P.ys[i]) * t;
        C1.zs[m] = near; m++;
      }
      if (m > 4090) break;
    }
    if (m < 3) return false;
    const W2 = cam.W / 2, H2 = cam.H / 2, F = cam.F;
    ctx.moveTo(W2 + (F * C1.xs[0]) / C1.zs[0], H2 - (F * C1.ys[0]) / C1.zs[0]);
    for (let k = 1; k < m; k++) ctx.lineTo(W2 + (F * C1.xs[k]) / C1.zs[k], H2 - (F * C1.ys[k]) / C1.zs[k]);
    ctx.closePath();
    return true;
  }
  function putPt(cam, k, x, y, z) {
    cam.cam(x, y, z, tmp);
    P.xs[k] = tmp.x; P.ys[k] = tmp.y; P.zs[k] = tmp.z;
  }
  /** fill a quad/polygon given flat world coords [x0,y0,x1,y1,...] at height z */
  function fillWorld(ctx, cam, arr, z, style) {
    const n = arr.length / 2;
    for (let k = 0; k < n; k++) putPt(cam, k, arr[2 * k], arr[2 * k + 1], z || 0);
    ctx.beginPath();
    if (pathPoly(ctx, cam, n)) { ctx.fillStyle = style; ctx.fill(); }
  }

  /* ---------------- renderer ---------------- */
  class Renderer {
    constructor(canvas, track, opts = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.track = track;
      this.cam = new Camera();
      this.opts = opts;
      this.th = track.theme;
      this.night = track.c.night;
      this.skids = []; // [x1,y1,x2,y2,alpha]
      this.particles = [];
      this.rain = [];
      this.time = 0;
      this.shadowSprite = this._shadow();
      this._buildMinimap();
      this.adColors = ['#e10600', '#1d1d24', '#f4f4f4', '#ffd400', '#0a64c8', '#1d1d24', '#00a19b', '#f4f4f4'];
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, this.opts.hiDpi === false ? 1 : 2);
      const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
      this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
      this.dpr = dpr; this.W = w; this.H = h;
      this.cam.resize(w, h);
    }

    _shadow() {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 56;
      const g = c.getContext('2d');
      g.filter = 'blur(7px)';
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.beginPath(); g.ellipse(64, 28, 50, 16, 0, 0, U.TAU); g.fill();
      return c;
    }

    _buildMinimap() {
      const tr = this.track, b = tr.bounds;
      const size = 220, pad = 14;
      const sc = (size - pad * 2) / Math.max(b.x1 - b.x0, b.y1 - b.y0);
      this.mm = { sc, ox: pad + ((size - pad * 2) - (b.x1 - b.x0) * sc) / 2 - b.x0 * sc, oy: pad + ((size - pad * 2) - (b.y1 - b.y0) * sc) / 2 - b.y0 * sc, size };
      const c = document.createElement('canvas');
      c.width = size; c.height = size;
      const g = c.getContext('2d');
      g.lineJoin = 'round'; g.lineCap = 'round';
      g.beginPath();
      for (let i = 0; i <= tr.N; i += 3) {
        const k = i % tr.N;
        const x = this.mm.ox + tr.cx[k] * sc, y = this.mm.oy + tr.cy[k] * sc;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
      g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 7; g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 3; g.stroke();
      // sectors tint
      const secCol = ['#e10600', '#00a3ff', '#ffd400'];
      for (let s = 0; s < 3; s++) {
        const a = s === 0 ? 0 : tr.sectors[s - 1], z = s === 2 ? tr.L : tr.sectors[s];
        g.beginPath();
        for (let u = a; u <= z; u += 9) {
          const k = tr.idx(u);
          const x = this.mm.ox + tr.cx[k] * sc, y = this.mm.oy + tr.cy[k] * sc;
          if (u === a) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.strokeStyle = secCol[s]; g.globalAlpha = 0.35; g.lineWidth = 3; g.stroke(); g.globalAlpha = 1;
      }
      // pit lane
      g.beginPath();
      tr.pit.pts.forEach((p, k) => { const x = this.mm.ox + p.x * sc, y = this.mm.oy + p.y * sc; if (k === 0) g.moveTo(x, y); else g.lineTo(x, y); });
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.5; g.stroke();
      // start line
      const f = tr.frameAt(0);
      g.fillStyle = '#fff';
      g.save(); g.translate(this.mm.ox + f.x * sc, this.mm.oy + f.y * sc); g.rotate(f.ang); g.fillRect(-1.5, -6, 3, 12); g.restore();
      this.mmCanvas = c;
    }

    addSkid(x1, y1, x2, y2, a) {
      this.skids.push(x1, y1, x2, y2, a);
      if (this.skids.length > 5 * 2400) this.skids.splice(0, 5 * 200);
    }
    emit(p) { if (this.particles.length < 900) this.particles.push(p); }

    updateFx(dt, weather) {
      this.time += dt;
      const ps = this.particles;
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        p.life -= dt;
        if (p.life <= 0) { ps[i] = ps[ps.length - 1]; ps.pop(); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z = (p.z || 0) + (p.vz || 0) * dt;
        if (p.g) p.vz -= 9.8 * dt;
        if (p.z < 0) { p.z = 0; p.vz = 0; }
        const drag = p.drag || 1.5;
        p.vx *= Math.exp(-drag * dt); p.vy *= Math.exp(-drag * dt);
        p.r += (p.grow || 0) * dt;
      }
      // screen-space rain
      const intensity = weather ? weather.rain : 0;
      const want = Math.floor(intensity * 420);
      while (this.rain.length < want) this.rain.push({ x: Math.random(), y: Math.random(), l: 0.02 + Math.random() * 0.03, v: 1.2 + Math.random() * 0.8 });
      if (this.rain.length > want) this.rain.length = want;
      for (const r of this.rain) { r.y += r.v * dt; r.x -= r.v * dt * 0.12; if (r.y > 1.05) { r.y = -0.05; r.x = Math.random() * 1.1; } }
    }

    /* ======================= frame ======================= */
    draw(session, focus, dt) {
      const ctx = this.ctx, cam = this.cam, tr = this.track;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      cam.begin();
      const W = this.W, H = this.H;
      const wet = session.weather ? session.weather.W : 0;
      const rain = session.weather ? session.weather.rain : 0;
      // ground
      const th = this.th;
      ctx.fillStyle = this.night ? U.shade(th.ground, -0.48) : th.ground;
      ctx.fillRect(0, 0, W, H);
      this._groundStripes(ctx);
      this._trackSurfaces(ctx, wet);
      this._skidMarks(ctx);
      this._pitLane(ctx, session);
      this._markings(ctx, session);
      if (session.showLine) this._racingLine(ctx, session, focus);
      this._walls(ctx);
      if (this.night) this._nightLights(ctx);
      this._dynamic(ctx, session, focus);
      this._particles(ctx);
      // atmosphere: distance haze + rain darkening
      const g = ctx.createLinearGradient(0, 0, 0, H * 0.45);
      const hazeA = this.night ? 0.35 : 0.22 + rain * 0.3;
      g.addColorStop(0, this.night ? `rgba(5,8,20,${hazeA})` : `rgba(200,215,230,${hazeA})`);
      g.addColorStop(1, 'rgba(200,215,230,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.45);
      if (rain > 0.02) {
        ctx.fillStyle = `rgba(30,40,55,${0.12 + rain * 0.25})`;
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = 'rgba(200,215,235,0.35)'; ctx.lineWidth = 1;
        ctx.beginPath();
        for (const r of this.rain) { const x = r.x * W, y = r.y * H; ctx.moveTo(x, y); ctx.lineTo(x - r.l * W * 0.12, y + r.l * H); }
        ctx.stroke();
      }
    }

    _groundStripes(ctx) {
      const cam = this.cam, R = cam.viewR, th = this.th;
      const col = this.night ? U.shade(th.ground2, -0.55) : th.ground2;
      const step = 14;
      const x0 = Math.floor((cam.x - R) / (step * 2)) * step * 2;
      for (let x = x0; x < cam.x + R; x += step * 2) {
        fillWorld(ctx, cam, [x, cam.y - R, x + step, cam.y - R, x + step, cam.y + R, x, cam.y + R], 0, col);
      }
    }

    /** runs of visible centreline indices */
    _runs() {
      const tr = this.track, cam = this.cam, N = tr.N;
      const R = cam.viewR + 40, R2 = R * R;
      const vis = this._vis || (this._vis = new Uint8Array(N));
      // cheap visibility: distance from view centre + in front of the camera
      for (let i = 0; i < N; i += 1) {
        const dx = tr.cx[i] - cam.x, dy = tr.cy[i] - cam.y;
        vis[i] = dx * dx + dy * dy < R2 ? 1 : 0;
      }
      const runs = [];
      let start = -1;
      // find a non-visible start to handle wrap
      let s0 = 0;
      while (s0 < N && vis[s0]) s0++;
      if (s0 === N) return [[0, N]];
      for (let n = 0; n <= N; n++) {
        const i = (s0 + n) % N;
        if (n < N && vis[i]) { if (start < 0) start = n; }
        else if (start >= 0) { runs.push([s0 + start - 2, s0 + n + 1]); start = -1; }
      }
      return runs;
    }

    _strip(ctx, a, b, offA, offB, z, style, step = 1) {
      // polygon: left edge (offA) from a..b, then right edge (offB) back; offsets are functions or numbers
      const tr = this.track, cam = this.cam, N = tr.N;
      let k = 0;
      for (let n = a; n <= b; n += step) {
        const i = ((n % N) + N) % N;
        const o = typeof offA === 'function' ? offA(i) : offA;
        putPt(cam, k++, tr.cx[i] + tr.nx[i] * o, tr.cy[i] + tr.ny[i] * o, z);
      }
      for (let n = b; n >= a; n -= step) {
        const i = ((n % N) + N) % N;
        const o = typeof offB === 'function' ? offB(i) : offB;
        putPt(cam, k++, tr.cx[i] + tr.nx[i] * o, tr.cy[i] + tr.ny[i] * o, z);
      }
      ctx.beginPath();
      if (pathPoly(ctx, cam, k)) { ctx.fillStyle = style; ctx.fill(); }
    }

    /** sub-spans of [a,b] where pred(i) is true */
    _spans(a, b, pred) {
      const N = this.track.N, out = [];
      let s = -1;
      for (let n = a; n <= b + 1; n++) {
        const i = ((n % N) + N) % N;
        const on = n <= b && pred(i);
        if (on && s < 0) s = n;
        else if (!on && s >= 0) { out.push([s - 1, n]); s = -1; }
      }
      return out;
    }

    _trackSurfaces(ctx, wet) {
      const tr = this.track, th = this.th, night = this.night;
      const runs = (this.runs = this._runs());
      const dk = (c, f) => (night ? U.shade(c, -0.5 + (f || 0)) : f ? U.shade(c, f) : c);
      const runoffC = dk(th.runoff), gravelC = dk(th.gravel);
      // draw bridge segments last so the over-pass sits on top
      for (const pass of [0, 1]) {
        for (const [a, b] of runs) {
          const spans = this._spans(a, b, (i) => (pass ? tr.bridge[i] : !tr.bridge[i]) || false);
          for (const [sa, sb] of spans) {
            // run-off areas
            for (const [ra, rb] of this._spans(sa, sb, (i) => tr.runL[i] === 2)) this._strip(ctx, ra, rb, (i) => -tr.bL[i] + 0.5, (i) => -tr.hw[i], 0, runoffC, 2);
            for (const [ra, rb] of this._spans(sa, sb, (i) => tr.runR[i] === 2)) this._strip(ctx, ra, rb, (i) => tr.hw[i], (i) => tr.bR[i] - 0.5, 0, runoffC, 2);
            for (const [ra, rb] of this._spans(sa, sb, (i) => tr.runL[i] === 1)) this._strip(ctx, ra, rb, (i) => -Math.min(tr.bL[i] - 1, tr.hw[i] + 18), (i) => -tr.hw[i] - 2, 0, gravelC, 2);
            for (const [ra, rb] of this._spans(sa, sb, (i) => tr.runR[i] === 1)) this._strip(ctx, ra, rb, (i) => tr.hw[i] + 2, (i) => Math.min(tr.bR[i] - 1, tr.hw[i] + 18), 0, gravelC, 2);
            // street / hybrid circuits: paved verge up to the walls
            if (tr.c.type !== 'permanent') this._strip(ctx, sa, sb, (i) => -tr.bL[i], (i) => tr.bR[i], 0, dk('#55585e'), 2);
            if (pass) this._strip(ctx, sa, sb, (i) => -tr.hw[i] - 2.2, (i) => tr.hw[i] + 2.2, 0, '#1c1d21', 1);
            // kerbs
            for (const [ka, kb] of this._spans(sa, sb, (i) => tr.kerbL[i])) this._kerb(ctx, ka, kb, -1);
            for (const [ka, kb] of this._spans(sa, sb, (i) => tr.kerbR[i])) this._kerb(ctx, ka, kb, 1);
            // asphalt
            const asph = wet > 0.05 ? U.mix('#3a3c41', '#25272b', Math.min(1, wet * 1.4)) : '#3b3d42';
            this._strip(ctx, sa, sb, (i) => -tr.hw[i], (i) => tr.hw[i], 0, night ? U.shade(asph, -0.12) : asph);
            // rubbered racing line
            this._strip(ctx, sa, sb, (i) => tr.rlo[i] - 1.1, (i) => tr.rlo[i] + 1.1, 0, wet > 0.2 ? 'rgba(160,180,200,0.07)' : 'rgba(0,0,0,0.13)', 2);
            // white edge lines
            this._strip(ctx, sa, sb, (i) => -tr.hw[i] + 0.12, (i) => -tr.hw[i] + 0.42, 0, night ? '#a8acb3' : '#e8e8ea', 2);
            this._strip(ctx, sa, sb, (i) => tr.hw[i] - 0.42, (i) => tr.hw[i] - 0.12, 0, night ? '#a8acb3' : '#e8e8ea', 2);
          }
        }
      }
    }

    _kerb(ctx, a, b, side) {
      const tr = this.track, cam = this.cam, N = tr.N;
      const kw = tr.kerbW;
      const o1 = (i) => side * tr.hw[i], o2 = (i) => side * (tr.hw[i] + kw);
      const red = this.night ? '#7a1010' : '#d6262b';
      this._strip(ctx, a, b, side > 0 ? o1 : o2, side > 0 ? o2 : o1, 0, red);
      ctx.fillStyle = this.night ? '#9a9a9a' : '#f2f2f2';
      ctx.beginPath();
      for (let n = a; n < b; n++) {
        const i = ((n % N) + N) % N;
        if ((i >> 0) % 2) continue;
        const j = (i + 1) % N;
        const pts = [i, j];
        let k = 0;
        for (const q of pts) putPt(cam, k++, tr.cx[q] + tr.nx[q] * o1(q), tr.cy[q] + tr.ny[q] * o1(q), 0.02);
        for (const q of [j, i]) putPt(cam, k++, tr.cx[q] + tr.nx[q] * o2(q), tr.cy[q] + tr.ny[q] * o2(q), 0.02);
        pathPoly(ctx, cam, 4);
      }
      ctx.fill();
    }

    _skidMarks(ctx) {
      const s = this.skids, cam = this.cam;
      if (!s.length) return;
      ctx.lineCap = 'round';
      const a = { x: 0, y: 0 }, b = { x: 0, y: 0 };
      const ca = { x: 0, y: 0, z: 0 }, cb = { x: 0, y: 0, z: 0 };
      const R2 = (cam.viewR + 20) ** 2;
      ctx.strokeStyle = 'rgba(15,15,15,0.35)';
      ctx.beginPath();
      let lw = 0;
      for (let k = 0; k < s.length; k += 5) {
        const dx = s[k] - cam.x, dy = s[k + 1] - cam.y;
        if (dx * dx + dy * dy > R2) continue;
        cam.cam(s[k], s[k + 1], 0.01, ca); cam.cam(s[k + 2], s[k + 3], 0.01, cb);
        if (ca.z < cam.near || cb.z < cam.near) continue;
        cam.toScreen(ca, a); cam.toScreen(cb, b);
        lw = Math.max(lw, 0.32 * a.s);
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      }
      ctx.lineWidth = Math.max(1, lw * 0.8);
      ctx.stroke();
    }

    _pitLane(ctx, session) {
      const tr = this.track, cam = this.cam, p = tr.pit;
      const R2 = (cam.viewR + 60) ** 2;
      // quick reject
      let any = false;
      for (let k = 0; k < p.pts.length; k += 10) { const q = p.pts[k]; if ((q.x - cam.x) ** 2 + (q.y - cam.y) ** 2 < R2) { any = true; break; } }
      if (!any) return;
      const n = p.pts.length;
      const lane = (off0, off1, z, style, from = 0, to = n - 1) => {
        let k = 0;
        for (let m = from; m <= to; m++) { const q = p.pts[m]; const f = tr.frameAt(q.s); const o = q.off + p.side * off0; putPt(cam, k++, f.x + f.nx * o, f.y + f.ny * o, z); }
        for (let m = to; m >= from; m--) { const q = p.pts[m]; const f = tr.frameAt(q.s); const o = q.off + p.side * off1; putPt(cam, k++, f.x + f.nx * o, f.y + f.ny * o, z); }
        ctx.beginPath(); if (pathPoly(ctx, cam, k)) { ctx.fillStyle = style; ctx.fill(); }
      };
      const nightF = this.night ? -0.4 : 0;
      lane(-3.6, 10.5, 0, U.shade('#4a4d53', nightF)); // pit lane + working lane
      lane(3.4, 3.6, 0.01, '#d8d8d8');
      lane(-3.6, -3.3, 0.01, '#d8d8d8');
      // pit entry/exit lines and speed limit lines
      const i0 = Math.round(p.limitIn / 3), i1 = Math.round(p.limitOut / 3);
      lane(-3.6, 3.6, 0.02, '#f0f0f0', i0, Math.min(n - 1, i0 + 1));
      lane(-3.6, 3.6, 0.02, '#f0f0f0', i1, Math.min(n - 1, i1 + 1));
      // team boxes
      for (const tid of APEX.PIT_ORDER) {
        const u = p.boxes[tid];
        const team = APEX.teamById(tid);
        const a = Math.round((u - p.boxSpacing * 0.4) / 3), b = Math.round((u + p.boxSpacing * 0.4) / 3);
        lane(4.2, 9.8, 0.015, U.shade(team.colour, this.night ? -0.5 : -0.2, 0.55), U.clamp(a, 0, n - 1), U.clamp(b, 0, n - 1));
      }
      // pit wall (low concrete wall between track and lane)
      const wallPts = [];
      for (let m = Math.round(p.ramp / 3); m < n - Math.round(p.ramp / 3); m += 2) wallPts.push(m);
      if (wallPts.length > 2) {
        const off = -p.side * 0; // wall sits between track edge and lane
        let k = 0;
        for (const m of wallPts) { const q = p.pts[m]; const f = tr.frameAt(q.s); const o = p.side * (tr.hw[0] + 2.2); putPt(cam, k++, f.x + f.nx * o, f.y + f.ny * o, 1.1); }
        for (let w = wallPts.length - 1; w >= 0; w--) { const q = p.pts[wallPts[w]]; const f = tr.frameAt(q.s); const o = p.side * (tr.hw[0] + 2.2) + p.side * 0.6 + off; putPt(cam, k++, f.x + f.nx * o, f.y + f.ny * o, 1.1); }
        ctx.beginPath(); if (pathPoly(ctx, cam, k)) { ctx.fillStyle = this.night ? '#6c6f75' : '#c9ccd2'; ctx.fill(); }
      }
    }

    _markings(ctx, session) {
      const tr = this.track, cam = this.cam;
      // start/finish chequer
      const f0 = tr.frameAt(0);
      if ((f0.x - cam.x) ** 2 + (f0.y - cam.y) ** 2 < (cam.viewR + 30) ** 2) {
        const hw = tr.hw[0];
        const cells = Math.round(hw * 2 / 1.0);
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < cells; c++) {
            const s0 = r * 0.8 - 0.8, s1 = s0 + 0.8;
            const d0 = -hw + (c * 2 * hw) / cells, d1 = d0 + (2 * hw) / cells;
            const col = (r + c) % 2 ? '#111' : '#f5f5f5';
            const a = tr.pointAt(s0, d0), b = tr.pointAt(s1, d0), cc = tr.pointAt(s1, d1), d = tr.pointAt(s0, d1);
            fillWorld(ctx, cam, [a.x, a.y, b.x, b.y, cc.x, cc.y, d.x, d.y], 0.02, col);
          }
        }
        // grid slots
        for (let p = 0; p < Math.min(22, tr.slots.length); p++) {
          const sl = tr.slots[p];
          if ((sl.x - cam.x) ** 2 + (sl.y - cam.y) ** 2 > (cam.viewR + 10) ** 2) continue;
          const a = tr.pointAt(sl.s + 3.2, sl.d - 1.3), b = tr.pointAt(sl.s + 3.2, sl.d + 1.3);
          const c = tr.pointAt(sl.s + 2.9, sl.d + 1.3), d = tr.pointAt(sl.s + 2.9, sl.d - 1.3);
          fillWorld(ctx, cam, [a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y], 0.02, '#e6e6e6');
          for (const sgn of [-1, 1]) {
            const e = tr.pointAt(sl.s + 3.2, sl.d + sgn * 1.3), g = tr.pointAt(sl.s + 1.6, sl.d + sgn * 1.3), h = tr.pointAt(sl.s + 1.6, sl.d + sgn * 1.05), q = tr.pointAt(sl.s + 3.2, sl.d + sgn * 1.05);
            fillWorld(ctx, cam, [e.x, e.y, g.x, g.y, h.x, h.y, q.x, q.y], 0.02, '#e6e6e6');
          }
        }
      }
      // straight-mode activation lines and overtake detection line
      for (const z of tr.zones) this._crossLine(ctx, z.s0, '#2fd5ff', 0.5);
      this._crossLine(ctx, tr.detection, '#e5ff00', 0.35);
      // sector lines (subtle)
      for (const s of tr.sectors) this._crossLine(ctx, s, 'rgba(255,255,255,0.25)', 0.3);
    }
    _crossLine(ctx, s, col, w) {
      const tr = this.track, cam = this.cam;
      const f = tr.frameAt(s);
      if ((f.x - cam.x) ** 2 + (f.y - cam.y) ** 2 > (cam.viewR + 10) ** 2) return;
      const hw = tr.hw[tr.idx(s)];
      const a = tr.pointAt(s, -hw), b = tr.pointAt(s + w, -hw), c = tr.pointAt(s + w, hw), d = tr.pointAt(s, hw);
      fillWorld(ctx, cam, [a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y], 0.02, col);
    }

    _racingLine(ctx, session, focus) {
      const tr = this.track, cam = this.cam, N = tr.N;
      if (!focus || !focus.ai && !focus.isPlayer) return;
      const prof = session.lineProfile;
      if (!prof) return;
      const i0 = focus.trackPos.i;
      const mode = session.showLine;
      const len = Math.round((mode === 'corners' ? 230 : 330) / tr.ds);
      const a = { x: 0, y: 0 }, b = { x: 0, y: 0 }, ca = { x: 0, y: 0, z: 0 }, cb = { x: 0, y: 0, z: 0 };
      for (let n = 2; n < len; n += 2) {
        const i = (i0 + n) % N, j = (i + 2) % N;
        const v = prof.v[i], vn = prof.v[(i + 8) % N];
        const decel = (v - vn) / Math.max(1, v);
        if (mode === 'corners' && decel < 0.015 && Math.abs(tr.rk[i]) < 1 / 300) continue;
        let col;
        if (decel > 0.06) col = '#ff2d2d';
        else if (decel > 0.02) col = '#ffb020';
        else col = '#22e06b';
        cam.cam(tr.rx[i], tr.ry[i], 0.03, ca); cam.cam(tr.rx[j], tr.ry[j], 0.03, cb);
        if (ca.z < cam.near || cb.z < cam.near) continue;
        cam.toScreen(ca, a); cam.toScreen(cb, b);
        ctx.strokeStyle = col; ctx.globalAlpha = 0.65; ctx.lineWidth = Math.max(1.5, 0.55 * a.s);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    _walls(ctx) {
      const tr = this.track, cam = this.cam, N = tr.N;
      const hgt = tr.c.type === 'street' ? 1.2 : 1.0;
      const colTop = this.night ? '#55585e' : '#bfc3c9';
      const nCol = this.adColors.length;
      // batch faces by board colour, caps into one path: far fewer fill calls
      const paths = this._wallPaths || (this._wallPaths = this.adColors.map(() => new Path2D()));
      for (let k = 0; k < nCol; k++) paths[k] = new Path2D();
      const caps = new Path2D();
      const addPoly = (path, n) => {
        // reuse pathPoly's clipping via a temporary context-like adapter
        const near = cam.near; let m = 0;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n, za = P.zs[i], zb = P.zs[j];
          const ina = za >= near, inb = zb >= near;
          if (ina) { C1.xs[m] = P.xs[i]; C1.ys[m] = P.ys[i]; C1.zs[m] = za; m++; }
          if (ina !== inb) { const t = (near - za) / (zb - za); C1.xs[m] = P.xs[i] + (P.xs[j] - P.xs[i]) * t; C1.ys[m] = P.ys[i] + (P.ys[j] - P.ys[i]) * t; C1.zs[m] = near; m++; }
        }
        if (m < 3) return;
        const W2 = cam.W / 2, H2 = cam.H / 2, F = cam.F;
        path.moveTo(W2 + (F * C1.xs[0]) / C1.zs[0], H2 - (F * C1.ys[0]) / C1.zs[0]);
        for (let k = 1; k < m; k++) path.lineTo(W2 + (F * C1.xs[k]) / C1.zs[k], H2 - (F * C1.ys[k]) / C1.zs[k]);
        path.closePath();
      };
      for (const [a, b] of this.runs) {
        for (const side of [-1, 1]) {
          const arr = side < 0 ? tr.bL : tr.bR;
          for (let n = a; n < b; n += 2) {
            const i = ((n % N) + N) % N, j = ((n + 2) % N + N) % N;
            if (tr.cross[i]) continue;
            const oi = side * arr[i], oj = side * arr[j];
            const xi = tr.cx[i] + tr.nx[i] * oi, yi = tr.cy[i] + tr.ny[i] * oi;
            const xj = tr.cx[j] + tr.nx[j] * oj, yj = tr.cy[j] + tr.ny[j] * oj;
            putPt(cam, 0, xi, yi, 0); putPt(cam, 1, xj, yj, 0); putPt(cam, 2, xj, yj, hgt); putPt(cam, 3, xi, yi, hgt);
            if (P.zs[0] < cam.near && P.zs[1] < cam.near && P.zs[2] < cam.near && P.zs[3] < cam.near) continue;
            addPoly(paths[Math.floor(i / 8) % nCol], 4);
            const ox = tr.nx[i] * side * 0.5, oy = tr.ny[i] * side * 0.5;
            putPt(cam, 0, xi, yi, hgt); putPt(cam, 1, xj, yj, hgt); putPt(cam, 2, xj + ox, yj + oy, hgt); putPt(cam, 3, xi + ox, yi + oy, hgt);
            addPoly(caps, 4);
          }
        }
      }
      for (let k = 0; k < nCol; k++) { ctx.fillStyle = this.night ? U.shade(this.adColors[k], -0.45) : this.adColors[k]; ctx.fill(paths[k]); }
      ctx.fillStyle = colTop; ctx.fill(caps);
    }

    _nightLights(ctx) {
      const cam = this.cam;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const o = {};
      for (const ob of this.track.objectsNear(cam.x, cam.y, cam.viewR)) {
        if (ob.t !== 'light') continue;
        cam.project(ob.x, ob.y, 0, o);
        if (!o.ok) continue;
        const r = 75 * o.s;
        const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, r);
        g.addColorStop(0, 'rgba(255,245,220,0.28)'); g.addColorStop(1, 'rgba(255,245,220,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, U.TAU); ctx.fill();
      }
      ctx.restore();
    }

    /* ---------- cars + 3D objects, depth sorted ---------- */
    _dynamic(ctx, session, focus) {
      const cam = this.cam, tr = this.track;
      const items = [];
      const t = { x: 0, y: 0, z: 0 };
      for (const ob of tr.objectsNear(cam.x, cam.y, cam.viewR + 60)) {
        cam.cam(ob.x, ob.y, 0, t);
        if (t.z < -40) continue;
        items.push({ z: t.z, ob });
      }
      for (const car of session.cars) {
        if (car.hidden) continue;
        cam.cam(car.x, car.y, 0, t);
        if (t.z < cam.near + 2) continue;
        items.push({ z: t.z, car });
        // shadow first (ground)
        this._carShadow(ctx, car);
      }
      if (session.sc && session.sc.active) {
        cam.cam(session.sc.x, session.sc.y, 0, t);
        if (t.z > cam.near + 2) items.push({ z: t.z, car: session.sc.car });
      }
      items.sort((p, q) => q.z - p.z);
      for (const it of items) {
        if (it.car) this._car(ctx, it.car, session, focus);
        else this._object(ctx, it.ob, session);
      }
    }

    _carShadow(ctx, car) {
      const cam = this.cam;
      const o = {}, ox = {}, oy = {};
      cam.project(car.x + 0.4, car.y + 0.5, 0, o);
      if (!o.ok) return;
      const c = Math.cos(car.yaw), s = Math.sin(car.yaw);
      cam.project(car.x + 0.4 + c, car.y + 0.5 + s, 0, ox);
      cam.project(car.x + 0.4 - s, car.y + 0.5 + c, 0, oy);
      if (!ox.ok || !oy.ok) return;
      ctx.save();
      ctx.setTransform(this.dpr * (ox.x - o.x), this.dpr * (ox.y - o.y), this.dpr * (oy.x - o.x), this.dpr * (oy.y - o.y), this.dpr * o.x, this.dpr * o.y);
      ctx.drawImage(this.shadowSprite, -3.1, -1.25, 6.2, 2.5);
      ctx.restore();
    }

    _car(ctx, car, session, focus) {
      const cam = this.cam;
      const o = {}, ox = {}, oy = {};
      const z = 0.45;
      cam.project(car.x, car.y, z, o);
      if (!o.ok) return;
      const c = Math.cos(car.yaw), s = Math.sin(car.yaw);
      cam.project(car.x + c, car.y + s, z, ox);
      cam.project(car.x - s, car.y + c, z, oy);
      if (!ox.ok || !oy.ok) return;
      if (car.inPit && (car.pitState === 'stop' || (car.pitState === 'in' && car.pitSpeed < 4) || car.pitState === 'garage')) this._crew(ctx, car);
      const spr = car.sprite();
      const ppm = spr.width / spr.mW;
      ctx.save();
      ctx.setTransform(this.dpr * (ox.x - o.x), this.dpr * (ox.y - o.y), this.dpr * (oy.x - o.x), this.dpr * (oy.y - o.y), this.dpr * o.x, this.dpr * o.y);
      ctx.drawImage(spr, -spr.mW / 2, -spr.mH / 2, spr.width / ppm, spr.height / ppm);
      ctx.restore();
      // labels
      const scale = o.s;
      if (session.labels !== false && car !== focus && !car.isSC) {
        const lx = o.x, ly = o.y - 2.4 * scale - 10;
        ctx.font = '700 11px "Titillium Web", Arial, sans-serif';
        ctx.textAlign = 'center';
        const txt = car.code;
        const w = ctx.measureText(txt).width + 10;
        ctx.fillStyle = 'rgba(10,10,14,0.72)';
        ctx.fillRect(lx - w / 2, ly - 9, w, 15);
        ctx.fillStyle = car.team.colour;
        ctx.fillRect(lx - w / 2, ly - 9, 2.5, 15);
        ctx.fillStyle = car.isRival ? '#ffb020' : '#fff';
        ctx.fillText(txt, lx + 1, ly + 2.5);
      }
      if (car.isSC) {
        // flashing light bar
        if (Math.floor(this.time * 6) % 2) {
          ctx.fillStyle = 'rgba(255,190,0,0.85)';
          ctx.beginPath(); ctx.arc(o.x, o.y, 0.6 * scale + 2, 0, U.TAU); ctx.fill();
        }
      }
      // brake glow / rain light
      if (car.brake > 0.3 && car.speed > 10 && !car.isSC) {
        const r = {};
        cam.project(car.x - c * 2.6, car.y - s * 2.6, 0.6, r);
        if (r.ok) { ctx.fillStyle = 'rgba(255,40,40,0.5)'; ctx.beginPath(); ctx.arc(r.x, r.y, 0.25 * scale + 1, 0, U.TAU); ctx.fill(); }
      }
    }

    /** pit crew: tyre changers at each wheel, jack men front and rear */
    _crew(ctx, car) {
      const cam = this.cam, o = {};
      const c = Math.cos(car.yaw), s = Math.sin(car.yaw);
      const working = car.pitState === 'stop';
      const t = working ? U.clamp(car.pitTimer / Math.max(0.5, car.pitStopTime || 2.5), 0, 1) : 0;
      const pull = working ? (t < 0.12 ? t / 0.12 : t > 0.88 ? (1 - t) / 0.12 : 1) : 0.3;
      const spots = [[1.75, -1.25], [1.75, 1.25], [-1.65, -1.25], [-1.65, 1.25], [3.3, 0], [-3.3, 0], [1.75, -1.9], [1.75, 1.9], [-1.65, -1.9], [-1.65, 1.9]];
      const col = car.team.colour;
      spots.forEach(([a, b], k) => {
        const off = k < 4 ? 0.35 * (1 - pull) : k < 6 ? 0.6 * (1 - pull) : 0.8 * (1 - pull);
        const lx = a + Math.sign(a) * (k >= 4 && k < 6 ? off : 0), ly = b + Math.sign(b || 1) * (k < 4 || k >= 6 ? off : 0);
        const wx = car.x + c * lx - s * ly, wy = car.y + s * lx + c * ly;
        cam.project(wx, wy, 1.0, o);
        if (!o.ok) return;
        const r = Math.max(1.5, 0.32 * o.s);
        ctx.fillStyle = k < 6 ? col : U.shade(col, -0.3);
        ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, U.TAU); ctx.fill();
        ctx.fillStyle = '#e8e8ea';
        ctx.beginPath(); ctx.arc(o.x, o.y, r * 0.45, 0, U.TAU); ctx.fill();
        if (working && k < 4 && t > 0.2 && t < 0.8 && Math.random() < 0.3) { ctx.fillStyle = 'rgba(255,220,120,0.8)'; ctx.fillRect(o.x - 1, o.y - 1, 2, 2); }
      });
    }

    _object(ctx, ob, session) {
      const cam = this.cam;
      switch (ob.t) {
        case 'tree': return this._tree(ctx, ob);
        case 'palm': return this._palm(ctx, ob);
        case 'building': return this._box(ctx, ob, ob.color, ob.roof, ob.win);
        case 'garage': return this._garage(ctx, ob);
        case 'stand': return this._stand(ctx, ob);
        case 'gantry': return this._gantry(ctx, ob, session);
        case 'light': return this._lightPole(ctx, ob);
        default: return null;
      }
    }

    _boxCorners(ob) {
      const c = Math.cos(ob.rot || 0), s = Math.sin(ob.rot || 0);
      const hl = (ob.w || 10) / 2, hw = (ob.l || 10) / 2;
      return [[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]].map(([a, b]) => [ob.x + a * c - b * s, ob.y + a * s + b * c]);
    }

    _box(ctx, ob, color, roof, windows) {
      const cam = this.cam;
      const pts = this._boxCorners(ob);
      const h = ob.h;
      const night = this.night;
      // shadow on ground
      const sh = pts.map(([x, y]) => [x + h * 0.35, y + h * 0.25]);
      const all = pts.concat(sh);
      // convex hull-ish: draw ground shadow quad union approximation
      fillWorld(ctx, cam, [pts[0][0], pts[0][1], pts[1][0], pts[1][1], sh[1][0], sh[1][1], sh[2][0], sh[2][1], sh[3][0], sh[3][1], pts[3][0], pts[3][1]], 0.01, 'rgba(0,0,0,0.22)');
      // side faces facing the camera
      for (let k = 0; k < 4; k++) {
        const a = pts[k], b = pts[(k + 1) % 4];
        const mx = (a[0] + b[0]) / 2 - ob.x, my = (a[1] + b[1]) / 2 - ob.y;
        const toCx = cam.cx - (a[0] + b[0]) / 2, toCy = cam.cy - (a[1] + b[1]) / 2;
        if (mx * toCx + my * toCy <= 0) continue;
        putPt(cam, 0, a[0], a[1], 0); putPt(cam, 1, b[0], b[1], 0); putPt(cam, 2, b[0], b[1], h); putPt(cam, 3, a[0], a[1], h);
        ctx.beginPath();
        if (pathPoly(ctx, cam, 4)) {
          const light = 0.5 + 0.5 * ((mx * 0.6 + my * -0.8) / Math.hypot(mx, my));
          ctx.fillStyle = U.shade(color, night ? -0.6 + light * 0.1 : -0.35 + light * 0.3);
          ctx.fill();
          if (windows && h > 12) {
            // window bands
            ctx.save(); ctx.clip();
            ctx.strokeStyle = night ? 'rgba(255,220,140,0.55)' : 'rgba(30,45,70,0.35)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let z = 4; z < h - 2; z += 3.5) {
              const p1 = {}, p2 = {};
              cam.project(a[0], a[1], z, p1); cam.project(b[0], b[1], z, p2);
              if (p1.ok && p2.ok) { ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); }
            }
            ctx.stroke(); ctx.restore();
          }
        }
      }
      // roof
      fillWorld(ctx, cam, [pts[0][0], pts[0][1], pts[1][0], pts[1][1], pts[2][0], pts[2][1], pts[3][0], pts[3][1]], h, U.shade(roof || color, night ? -0.55 : 0));
      void all;
    }

    _garage(ctx, ob) {
      this._box(ctx, ob, '#cfd3d8', ob.color, false);
      // team colour band along the front face
      const pts = this._boxCorners(ob);
      putPt(this.cam, 0, pts[0][0], pts[0][1], 3.5); putPt(this.cam, 1, pts[1][0], pts[1][1], 3.5);
      putPt(this.cam, 2, pts[1][0], pts[1][1], 5.5); putPt(this.cam, 3, pts[0][0], pts[0][1], 5.5);
      const ctx2 = this.ctx; ctx2.beginPath();
      if (pathPoly(ctx2, this.cam, 4)) { ctx2.fillStyle = ob.color; ctx2.fill(); }
    }

    _stand(ctx, ob) {
      const cam = this.cam;
      const pts = this._boxCorners(ob);
      // tiered seating: sloped quad from front (low) to back (high)
      const front = [pts[0], pts[1]], back = [pts[3], pts[2]];
      fillWorld(ctx, cam, [pts[0][0], pts[0][1], pts[1][0], pts[1][1], pts[2][0] + 6, pts[2][1] + 4, pts[3][0] + 6, pts[3][1] + 4], 0.01, 'rgba(0,0,0,0.25)');
      putPt(cam, 0, front[0][0], front[0][1], 2); putPt(cam, 1, front[1][0], front[1][1], 2);
      putPt(cam, 2, back[1][0], back[1][1], ob.h); putPt(cam, 3, back[0][0], back[0][1], ob.h);
      ctx.beginPath();
      if (pathPoly(ctx, cam, 4)) {
        ctx.fillStyle = this.night ? '#2a2e38' : ob.color; ctx.fill();
        // crowd dots
        ctx.save(); ctx.clip();
        const rng = U.rng(Math.floor(ob.seed * 1e6));
        const cols = ['#e10600', '#ffd400', '#ffffff', '#1e40af', '#f97316', '#16a34a', '#111111', '#ec4899'];
        for (let k = 0; k < 160; k++) {
          const u = rng(), v = rng();
          const x = U.lerp(U.lerp(front[0][0], front[1][0], u), U.lerp(back[0][0], back[1][0], u), v);
          const y = U.lerp(U.lerp(front[0][1], front[1][1], u), U.lerp(back[0][1], back[1][1], u), v);
          const p = {};
          cam.project(x, y, U.lerp(2, ob.h, v) + 0.6, p);
          if (!p.ok) continue;
          ctx.fillStyle = cols[k % cols.length];
          const r = Math.max(1, 0.45 * p.s);
          ctx.fillRect(p.x - r / 2, p.y - r / 2, r, r);
        }
        ctx.restore();
      }
      // roof
      putPt(cam, 0, back[0][0], back[0][1], ob.h + 4); putPt(cam, 1, back[1][0], back[1][1], ob.h + 4);
      const mx = (front[0][0] + back[0][0]) / 2 - back[0][0], my = (front[0][1] + back[0][1]) / 2 - back[0][1];
      putPt(cam, 2, back[1][0] + mx * 0.9, back[1][1] + my * 0.9, ob.h + 5); putPt(cam, 3, back[0][0] + mx * 0.9, back[0][1] + my * 0.9, ob.h + 5);
      ctx.beginPath(); if (pathPoly(ctx, cam, 4)) { ctx.fillStyle = this.night ? 'rgba(90,95,105,0.85)' : 'rgba(235,238,242,0.88)'; ctx.fill(); }
    }

    _tree(ctx, ob) {
      const cam = this.cam, o = {}, g = {};
      cam.project(ob.x, ob.y, ob.h, o);
      if (!o.ok) return;
      cam.project(ob.x + ob.h * 0.35, ob.y + ob.h * 0.25, 0, g);
      const r = ob.r * o.s;
      if (r < 0.6) return;
      if (g.ok) { ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.ellipse(g.x, g.y, ob.r * g.s, ob.r * g.s * 0.7, 0, 0, U.TAU); ctx.fill(); }
      const col = this.night ? U.shade(ob.color, -0.55) : ob.color;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, U.TAU); ctx.fill();
      ctx.fillStyle = U.shade(ob.color, this.night ? -0.45 : 0.18);
      ctx.beginPath(); ctx.arc(o.x - r * 0.25, o.y - r * 0.3, r * 0.55, 0, U.TAU); ctx.fill();
    }

    _palm(ctx, ob) {
      const cam = this.cam, o = {}, b = {};
      cam.project(ob.x, ob.y, ob.h, o);
      cam.project(ob.x, ob.y, 0, b);
      if (!o.ok || !b.ok) return;
      ctx.strokeStyle = this.night ? '#3a2e22' : '#7a5a3a'; ctx.lineWidth = Math.max(1, 0.5 * o.s);
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(o.x, o.y); ctx.stroke();
      const r = ob.r * o.s;
      ctx.fillStyle = this.night ? U.shade(ob.color, -0.55) : ob.color;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * U.TAU + ob.x;
        ctx.beginPath(); ctx.ellipse(o.x + Math.cos(a) * r * 0.55, o.y + Math.sin(a) * r * 0.55, r * 0.6, r * 0.2, a, 0, U.TAU); ctx.fill();
      }
    }

    _lightPole(ctx, ob) {
      const cam = this.cam, o = {}, b = {};
      cam.project(ob.x, ob.y, ob.h, o); cam.project(ob.x, ob.y, 0, b);
      if (!o.ok || !b.ok) return;
      ctx.strokeStyle = '#555'; ctx.lineWidth = Math.max(1, 0.25 * o.s);
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(o.x, o.y); ctx.stroke();
      ctx.fillStyle = '#fff7df'; ctx.beginPath(); ctx.arc(o.x, o.y, Math.max(1.5, 0.6 * o.s), 0, U.TAU); ctx.fill();
    }

    _gantry(ctx, ob, session) {
      const cam = this.cam;
      const c = Math.cos(ob.rot), s = Math.sin(ob.rot);
      const nx = -s, ny = c, half = ob.w / 2;
      const ax = ob.x - nx * half, ay = ob.y - ny * half, bx = ob.x + nx * half, by = ob.y + ny * half;
      const p = {}, q = {}, pa = {}, pb = {};
      cam.project(ax, ay, 0, pa); cam.project(ax, ay, ob.h, p); cam.project(bx, by, 0, pb); cam.project(bx, by, ob.h, q);
      if (!p.ok || !q.ok) return;
      ctx.strokeStyle = '#2a2a30'; ctx.lineWidth = Math.max(2, 0.5 * p.s);
      ctx.beginPath(); if (pa.ok) { ctx.moveTo(pa.x, pa.y); ctx.lineTo(p.x, p.y); } if (pb.ok) { ctx.moveTo(pb.x, pb.y); ctx.lineTo(q.x, q.y); } ctx.stroke();
      ctx.lineWidth = Math.max(3, 0.9 * p.s);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
      // five light pods
      const lights = session.startLights || 0;
      const out = session.lightsOut;
      for (let k = 0; k < 5; k++) {
        const t = 0.32 + k * 0.09;
        const x = U.lerp(ax, bx, t), y = U.lerp(ay, by, t);
        const r = {};
        cam.project(x, y, ob.h - 0.4, r);
        if (!r.ok) continue;
        ctx.fillStyle = '#0c0c0e';
        const sz = Math.max(4, 0.7 * r.s);
        ctx.fillRect(r.x - sz / 2, r.y - sz / 2, sz, sz);
        if (!out && k < lights) {
          ctx.fillStyle = '#ff1a1a';
          ctx.beginPath(); ctx.arc(r.x, r.y, sz * 0.36, 0, U.TAU); ctx.fill();
          ctx.fillStyle = 'rgba(255,30,30,0.25)'; ctx.beginPath(); ctx.arc(r.x, r.y, sz, 0, U.TAU); ctx.fill();
        }
      }
    }

    _particles(ctx) {
      const cam = this.cam, o = {};
      for (const p of this.particles) {
        cam.project(p.x, p.y, p.z || 0.3, o);
        if (!o.ok) continue;
        const a = Math.max(0, Math.min(1, p.life / p.max)) * (p.a || 0.5);
        if (p.kind === 'spark') {
          ctx.strokeStyle = `rgba(255,${180 + Math.random() * 60 | 0},80,${a})`;
          ctx.lineWidth = Math.max(1, 0.12 * o.s);
          ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(o.x - p.vx * 0.02 * o.s, o.y + p.vy * 0.02 * o.s); ctx.stroke();
        } else if (p.kind === 'debris') {
          ctx.fillStyle = `rgba(20,20,24,${a})`;
          const r = Math.max(1, p.r * o.s);
          ctx.fillRect(o.x - r / 2, o.y - r / 2, r, r);
        } else {
          ctx.fillStyle = p.col.replace('A', a.toFixed(3));
          ctx.beginPath(); ctx.arc(o.x, o.y, Math.max(0.8, p.r * o.s), 0, U.TAU); ctx.fill();
        }
      }
    }

    /** north-up mini map */
    drawMinimap(ctx, x, y, session, focus) {
      const mm = this.mm;
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = 'rgba(11,11,15,0.6)';
      ctx.fillRect(0, 0, mm.size, mm.size);
      ctx.drawImage(this.mmCanvas, 0, 0);
      const list = session.cars.slice().sort((a, b) => (a === focus) - (b === focus));
      for (const car of list) {
        if (car.hidden || car.retired) continue;
        const px = mm.ox + car.x * mm.sc, py = mm.oy + car.y * mm.sc;
        const me = car === focus;
        ctx.fillStyle = car.team.colour;
        ctx.strokeStyle = me ? '#fff' : 'rgba(0,0,0,0.7)';
        ctx.lineWidth = me ? 2 : 1;
        ctx.beginPath(); ctx.arc(px, py, me ? 5.5 : 3.6, 0, U.TAU); ctx.fill(); ctx.stroke();
      }
      if (session.sc && session.sc.active) {
        const px = mm.ox + session.sc.x * mm.sc, py = mm.oy + session.sc.y * mm.sc;
        ctx.fillStyle = '#ffb800'; ctx.fillRect(px - 4, py - 4, 8, 8);
      }
      ctx.restore();
    }
  }
  APEX.Renderer = Renderer;
})();
