/* APEX — original synthesised audio (Web Audio API): 2026-style turbo-hybrid V6 engine with
 * MGU-K whine, AI pass-bys, tyre squeal, kerb rumble, wind, rain, crowd, collisions, gear shifts,
 * pit guns, start-light beeps, team-radio chirps and optional speech-synthesis radio voice. */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const U = APEX.U;

  const Audio = (APEX.Audio = {
    ctx: null, ok: false,
    vol: { master: 0.8, engine: 0.8, sfx: 0.8, ambience: 0.7, voice: true },
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
      } catch (e) { return; }
      const c = this.ctx;
      this.master = c.createGain(); this.master.gain.value = this.vol.master;
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4;
      this.master.connect(comp); comp.connect(c.destination);
      this.engineBus = c.createGain(); this.engineBus.gain.value = this.vol.engine; this.engineBus.connect(this.master);
      this.sfxBus = c.createGain(); this.sfxBus.gain.value = this.vol.sfx; this.sfxBus.connect(this.master);
      this.ambBus = c.createGain(); this.ambBus.gain.value = this.vol.ambience; this.ambBus.connect(this.master);
      // noise buffer
      const len = c.sampleRate * 2;
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
      }
      this.noiseBuf = buf;
      this.ok = true;
      this._loops();
    },
    setVolumes(v) {
      Object.assign(this.vol, v || {});
      if (!this.ok) return;
      this.master.gain.value = this.vol.master;
      this.engineBus.gain.value = this.vol.engine;
      this.sfxBus.gain.value = this.vol.sfx;
      this.ambBus.gain.value = this.vol.ambience;
    },
    _noise(filterType, freq, q, bus) {
      const c = this.ctx;
      const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const f = c.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q || 1;
      const g = c.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(bus || this.sfxBus);
      src.start();
      return { src, f, g };
    },
    _engineVoice(bus, base) {
      const c = this.ctx;
      const o1 = c.createOscillator(); o1.type = 'sawtooth';
      const o2 = c.createOscillator(); o2.type = 'square';
      const o3 = c.createOscillator(); o3.type = 'sawtooth';
      const whine = c.createOscillator(); whine.type = 'sine';
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 3;
      const g1 = c.createGain(), g2 = c.createGain(), g3 = c.createGain(), gw = c.createGain();
      g1.gain.value = 0.5; g2.gain.value = 0.18; g3.gain.value = 0.35; gw.gain.value = 0;
      const out = c.createGain(); out.gain.value = 0;
      const shaper = c.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 2.2); }
      shaper.curve = curve;
      o1.connect(g1); o2.connect(g2); o3.connect(g3);
      g1.connect(shaper); g2.connect(shaper); g3.connect(shaper);
      shaper.connect(f); f.connect(out);
      whine.connect(gw); gw.connect(out);
      out.connect(bus);
      [o1, o2, o3, whine].forEach((o) => { o.frequency.value = base; o.start(); });
      return { o1, o2, o3, whine, gw, f, out };
    },
    _loops() {
      this.eng = this._engineVoice(this.engineBus, 200);
      this.other = this._engineVoice(this.engineBus, 200);
      this.other2 = this._engineVoice(this.engineBus, 200);
      this.squeal = this._noise('bandpass', 2100, 7);
      this.wind = this._noise('lowpass', 500, 0.7, this.ambBus);
      this.rain = this._noise('highpass', 2500, 0.5, this.ambBus);
      this.crowd = this._noise('bandpass', 650, 0.6, this.ambBus);
      const c = this.ctx;
      this.rumbleO = c.createOscillator(); this.rumbleO.type = 'square'; this.rumbleO.frequency.value = 38;
      this.rumbleG = c.createGain(); this.rumbleG.gain.value = 0;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160;
      this.rumbleO.connect(lp); lp.connect(this.rumbleG); this.rumbleG.connect(this.sfxBus);
      this.rumbleO.start();
    },
    /** mute everything that loops (menus) */
    quiet() {
      if (!this.ok) return;
      const t = this.ctx.currentTime;
      for (const v of [this.eng, this.other, this.other2]) v.out.gain.setTargetAtTime(0, t, 0.08);
      for (const n of [this.squeal, this.wind, this.rain, this.crowd]) n.g.gain.setTargetAtTime(0, t, 0.1);
      this.rumbleG.gain.setTargetAtTime(0, t, 0.05);
    },
    _setVoice(v, rpm, throttle, gain, ers) {
      const t = this.ctx.currentTime;
      const f = rpm / 20; // V6 firing frequency
      v.o1.frequency.setTargetAtTime(f, t, 0.02);
      v.o2.frequency.setTargetAtTime(f * 2.005, t, 0.02);
      v.o3.frequency.setTargetAtTime(f * 0.5, t, 0.02);
      v.whine.frequency.setTargetAtTime(1800 + rpm * 0.25, t, 0.05);
      v.gw.gain.setTargetAtTime(0.06 * (ers || 0), t, 0.05);
      v.f.frequency.setTargetAtTime(500 + throttle * 2600 + rpm * 0.12, t, 0.03);
      v.out.gain.setTargetAtTime(gain, t, 0.03);
    },
    /** per-frame update from the race view */
    update(session, focus, cam, dt, paused) {
      if (!this.ok) return;
      if (paused || !focus) { this.quiet(); return; }
      const t = this.ctx.currentTime;
      const car = focus;
      const on = !car.retired && !car.hidden;
      const thr = car.throttle || 0;
      this._setVoice(this.eng, car.rpm || 4000, thr, on ? 0.05 + thr * 0.11 : 0, (car.pKSmooth = U.smoothTo(car.pKSmooth || 0, (car.pK || 0) / 350000, 6, dt)));
      // nearest two other cars
      const others = [];
      for (const o of session.cars) {
        if (o === car || o.hidden || o.retired || o.inGarage) continue;
        const d = Math.hypot(o.x - car.x, o.y - car.y);
        if (d < 160) others.push({ o, d });
      }
      others.sort((a, b) => a.d - b.d);
      [this.other, this.other2].forEach((v, k) => {
        const e = others[k];
        if (!e) { v.out.gain.setTargetAtTime(0, t, 0.1); return; }
        const rel = ((e.o.vx - car.vx) * (e.o.x - car.x) + (e.o.vy - car.vy) * (e.o.y - car.y)) / Math.max(1, e.d);
        const doppler = U.clamp(343 / (343 + rel), 0.8, 1.25);
        this._setVoice(v, (e.o.rpm || 8000) * doppler, e.o.throttle || 0.5, 0.07 / (1 + e.d / 18), 0);
      });
      // tyres
      const slide = Math.max(0, Math.max(car.slipF, car.slipR) - 0.09) * 4 + (car.lockF || car.lockR ? 0.6 : 0) + (car.wheelspin || 0) * 0.5;
      const onAsphalt = car.surf && car.surf[0] === 'track';
      this.squeal.g.gain.setTargetAtTime(on && onAsphalt && car.speed > 4 ? U.clamp(slide, 0, 1) * 0.22 * (1 - (session.weather ? session.weather.W : 0) * 0.8) : 0, t, 0.04);
      this.rumbleG.gain.setTargetAtTime(on && car.kerb > 0 && car.speed > 8 ? 0.22 : car.offTrack && car.speed > 5 ? 0.12 : 0, t, 0.02);
      this.rumbleO.frequency.setTargetAtTime(20 + car.speed * 0.9, t, 0.05);
      this.wind.g.gain.setTargetAtTime(Math.min(0.25, (car.speed / 90) ** 2 * 0.2), t, 0.1);
      this.rain.g.gain.setTargetAtTime((session.weather ? session.weather.rain : 0) * 0.3, t, 0.3);
      // crowd swells near the start/finish and at the start/finish of the race
      const nearLine = Math.min(session.track.fwd(car.trackPos.s, 0), session.track.fwd(0, car.trackPos.s));
      let crowd = 0.025 + (nearLine < 300 ? 0.06 * (1 - nearLine / 300) : 0);
      if (session.phase === 'lights' || session.phase === 'chequered') crowd += 0.12;
      this.crowd.g.gain.setTargetAtTime(crowd, t, 0.4);
      for (const ev of car._audioEvents || []) this.play(ev);
      car._audioEvents = [];
    },
    play(kind, opt) {
      if (!this.ok) return;
      const c = this.ctx, t = c.currentTime;
      const env = (node, a, d, peak) => { node.gain.setValueAtTime(0.0001, t); node.gain.exponentialRampToValueAtTime(peak, t + a); node.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
      if (kind === 'beep' || kind === 'go') {
        const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = kind === 'go' ? 1320 : 880;
        const g = c.createGain(); env(g, 0.005, 0.22, 0.25); o.connect(g); g.connect(this.sfxBus); o.start(t); o.stop(t + 0.3);
      } else if (kind === 'crash' || kind === 'bump') {
        const n = c.createBufferSource(); n.buffer = this.noiseBuf;
        const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = kind === 'crash' ? 900 : 1600;
        const g = c.createGain(); env(g, 0.004, kind === 'crash' ? 0.6 : 0.15, Math.min(0.9, (opt || 0.5)));
        n.connect(f); f.connect(g); g.connect(this.sfxBus); n.start(t); n.stop(t + 0.8);
      } else if (kind === 'shift') {
        const o = c.createOscillator(); o.type = 'square'; o.frequency.value = 95;
        const g = c.createGain(); env(g, 0.002, 0.05, 0.08); o.connect(g); g.connect(this.sfxBus); o.start(t); o.stop(t + 0.08);
      } else if (kind === 'radio') {
        [1250, 1650].forEach((fq, k) => {
          const o = c.createOscillator(); o.type = 'square'; o.frequency.value = fq;
          const g = c.createGain(); g.gain.setValueAtTime(0.0001, t + k * 0.07); g.gain.exponentialRampToValueAtTime(0.05, t + k * 0.07 + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + k * 0.07 + 0.06);
          o.connect(g); g.connect(this.sfxBus); o.start(t + k * 0.07); o.stop(t + k * 0.07 + 0.08);
        });
      } else if (kind === 'gun') {
        for (let k = 0; k < 4; k++) {
          const n = c.createBufferSource(); n.buffer = this.noiseBuf;
          const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 2;
          const g = c.createGain(); const st = t + k * 0.35 + Math.random() * 0.1;
          g.gain.setValueAtTime(0.0001, st); g.gain.exponentialRampToValueAtTime(0.35, st + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, st + 0.22);
          n.connect(f); f.connect(g); g.connect(this.sfxBus); n.start(st); n.stop(st + 0.3);
        }
      } else if (kind === 'click') {
        const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = 2400;
        const g = c.createGain(); env(g, 0.001, 0.03, 0.05); o.connect(g); g.connect(this.sfxBus); o.start(t); o.stop(t + 0.05);
      } else if (kind === 'cheer') {
        const n = this._noise('bandpass', 900, 0.5, this.ambBus);
        n.g.gain.setValueAtTime(0.0001, t); n.g.gain.exponentialRampToValueAtTime(0.25, t + 0.8); n.g.gain.exponentialRampToValueAtTime(0.0001, t + 4);
        n.src.stop(t + 4.2);
      }
    },
    speak(text) {
      if (!this.vol.voice || !('speechSynthesis' in window)) return;
      try {
        const u = new SpeechSynthesisUtterance(text.replace(/—/g, ',').replace(/P(\d+)/g, 'P $1'));
        u.rate = 1.08; u.pitch = 0.9; u.volume = Math.min(1, this.vol.master);
        const vs = speechSynthesis.getVoices();
        const v = vs.find((x) => /en-GB/i.test(x.lang)) || vs.find((x) => /^en/i.test(x.lang));
        if (v) u.voice = v;
        speechSynthesis.cancel();
        speechSynthesis.speak(u);
      } catch (e) { /* speech unavailable */ }
    },
  });
})();
