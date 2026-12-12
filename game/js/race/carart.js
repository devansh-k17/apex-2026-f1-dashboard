/* APEX — procedural top-down artwork for 2026-style Formula 1 cars and helmets.
 * Every team gets its own livery treatment and body proportions; details include front/rear wings
 * with endplates, nose, halo, cockpit + helmet, sidepod inlets, engine cover & fin, floor edge,
 * diffuser, suspension, mirrors, compound-coloured tyre sidewalls, race number and T-cam colour.
 * These are original approximations, not official team artwork. */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const U = APEX.U;
  const CarArt = (APEX.CarArt = {});
  const cache = new Map();

  const rr = (ctx, x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };

  /** outline of the painted bodywork (nose, chassis, sidepods, engine cover), car pointing +x */
  function bodyPath(ctx, sh) {
    const pw = sh.podW, pf = sh.podFront, pr = sh.podRear, nw = sh.noseW;
    ctx.beginPath();
    ctx.moveTo(2.74, -0.06);
    ctx.quadraticCurveTo(2.8, 0, 2.74, 0.06);
    ctx.lineTo(1.9, nw);
    ctx.lineTo(1.25, 0.25);
    ctx.lineTo(pf + 0.05, 0.28);
    // right sidepod
    ctx.lineTo(pf, pw - 0.06);
    ctx.quadraticCurveTo(pf - 0.05, pw, pf - 0.25, pw);
    ctx.quadraticCurveTo(-0.2, pw + 0.01, pr * 0.55, pw - 0.1);
    ctx.quadraticCurveTo(pr, 0.42, pr - 0.15, 0.27);
    ctx.lineTo(-1.95, 0.15);
    ctx.quadraticCurveTo(-2.12, 0.1, -2.12, 0);
    ctx.quadraticCurveTo(-2.12, -0.1, -1.95, -0.15);
    ctx.lineTo(pr - 0.15, -0.27);
    ctx.quadraticCurveTo(pr, -0.42, pr * 0.55, -pw + 0.1);
    ctx.quadraticCurveTo(-0.2, -pw - 0.01, pf - 0.25, -pw);
    ctx.quadraticCurveTo(pf - 0.05, -pw, pf, -pw + 0.06);
    ctx.lineTo(pf + 0.05, -0.28);
    ctx.lineTo(1.25, -0.25);
    ctx.lineTo(1.9, -nw);
    ctx.closePath();
  }

  const PATTERNS = {
    mercedes(ctx, L) {
      const g = ctx.createLinearGradient(0.6, 0, -1.2, 0);
      g.addColorStop(0, L.base); g.addColorStop(1, L.second);
      ctx.fillStyle = g; ctx.fillRect(-2.2, -1, 4.6, 2);
      ctx.fillStyle = L.second; ctx.fillRect(2.15, -1, 1, 2);
      ctx.strokeStyle = L.accent; ctx.lineWidth = 0.05;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(1.2, s * 0.2); ctx.lineTo(0.5, s * 0.48); ctx.lineTo(-1.3, s * 0.36); ctx.stroke(); }
    },
    ferrari(ctx, L) {
      ctx.fillStyle = L.base; ctx.fillRect(-2.2, -1, 5, 2);
      ctx.fillStyle = L.second;
      ctx.fillRect(-0.75, -1, 0.14, 2);
      ctx.fillRect(2.35, -1, 0.08, 2);
      ctx.strokeStyle = L.second; ctx.lineWidth = 0.035;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0.7, s * 0.55); ctx.quadraticCurveTo(-0.2, s * 0.62, -1.1, s * 0.4); ctx.stroke(); }
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-2.2, -0.08, 1.9, 0.16);
    },
    mclaren(ctx, L) {
      ctx.fillStyle = L.base; ctx.fillRect(-2.2, -1, 5, 2);
      ctx.fillStyle = L.second;
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(0.9, s * 0.5); ctx.lineTo(0.2, s * 0.75); ctx.lineTo(-2.2, s * 0.75); ctx.lineTo(-2.2, s * 0.12); ctx.lineTo(-0.9, s * 0.3); ctx.closePath(); ctx.fill();
      }
      ctx.fillRect(-2.2, -0.12, 0.9, 0.24);
      ctx.fillStyle = L.accent; ctx.fillRect(1.3, -0.03, 0.6, 0.06);
    },
    redbull(ctx, L) {
      ctx.fillStyle = L.base; ctx.fillRect(-2.2, -1, 5, 2);
      ctx.fillStyle = L.accent; ctx.fillRect(2.2, -1, 1, 2);
      for (const s of [-1, 1]) {
        ctx.fillStyle = L.accent; ctx.beginPath(); ctx.arc(-0.1, s * 0.45, 0.14, 0, U.TAU); ctx.fill();
        ctx.fillStyle = L.second;
        ctx.beginPath(); ctx.ellipse(0.17, s * 0.45, 0.14, 0.07, -0.3 * s, 0, U.TAU); ctx.fill();
        ctx.beginPath(); ctx.ellipse(-0.37, s * 0.45, 0.14, 0.07, 0.3 * s, 0, U.TAU); ctx.fill();
      }
      ctx.fillStyle = L.second; ctx.fillRect(0.95, -0.3, 0.1, 0.6);
    },
    rb(ctx, L) {
      ctx.fillStyle = L.base; ctx.fillRect(-2.2, -1, 5, 2);
      ctx.fillStyle = L.second;
      ctx.beginPath(); ctx.moveTo(0.3, -1); ctx.lineTo(-0.4, 1); ctx.lineTo(-2.2, 1); ctx.lineTo(-2.2, -1); ctx.closePath(); ctx.fill();
      ctx.fillStyle = L.accent; ctx.fillRect(1.25, -0.25, 0.05, 0.5);
      ctx.fillStyle = L.second; ctx.fillRect(1.9, -0.05, 0.9, 0.1);
    },
    alpine(ctx, L) {
      const g = ctx.createLinearGradient(-0.2, 0, -1.6, 0);
      g.addColorStop(0, L.base); g.addColorStop(1, L.second);
      ctx.fillStyle = g; ctx.fillRect(-2.2, -1, 5, 2);
      ctx.fillStyle = L.accent; ctx.fillRect(0.4, -0.05, 2.4, 0.1);
      ctx.fillStyle = L.second; ctx.fillRect(2.45, -1, 0.5, 2);
    },
    audi(ctx, L) {
      ctx.fillStyle = L.base; ctx.fillRect(-2.2, -1, 5, 2);
      ctx.fillStyle = L.second;
      ctx.beginPath(); ctx.moveTo(0.1, -1); ctx.quadraticCurveTo(-0.3, 0, 0.1, 1); ctx.lineTo(-2.2, 1); ctx.lineTo(-2.2, -1); ctx.closePath(); ctx.fill();
      ctx.fillStyle = L.accent;
      ctx.beginPath(); ctx.moveTo(0.22, -1); ctx.quadraticCurveTo(-0.18, 0, 0.22, 1); ctx.lineTo(0.1, 1); ctx.quadraticCurveTo(-0.3, 0, 0.1, -1); ctx.closePath(); ctx.fill();
      ctx.fillRect(1.3, -0.04, 1.4, 0.08);
    },
    haas(ctx, L) {
      ctx.fillStyle = L.base; ctx.fillRect(-2.2, -1, 5, 2);
      ctx.fillStyle = L.second;
      for (const s of [-1, 1]) ctx.fillRect(-2.2, s > 0 ? 0.5 : -1, 3.2, 0.5);
      ctx.fillRect(-2.2, -0.1, 2.4, 0.2);
      ctx.fillStyle = L.accent;
      for (const s of [-1, 1]) ctx.fillRect(-1.5, s > 0 ? 0.44 : -0.5, 2.3, 0.06);
      ctx.fillRect(1.5, -0.03, 1.2, 0.06);
    },
    williams(ctx, L) {
      ctx.fillStyle = L.base; ctx.fillRect(-2.2, -1, 5, 2);
      ctx.fillStyle = L.second;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0.85, s * 0.3); ctx.lineTo(0.75, s * 0.8); ctx.lineTo(-1.2, s * 0.8); ctx.lineTo(-1.0, s * 0.32); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = L.accent; ctx.fillRect(-1.9, -0.02, 4.6, 0.04);
      ctx.fillStyle = L.second; ctx.fillRect(2.2, -1, 0.7, 2);
    },
    aston(ctx, L) {
      ctx.fillStyle = L.base; ctx.fillRect(-2.2, -1, 5, 2);
      ctx.fillStyle = L.second;
      ctx.fillRect(-1.95, -0.035, 4.7, 0.07);
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0.75, s * 0.58); ctx.quadraticCurveTo(-0.3, s * 0.66, -1.25, s * 0.38); ctx.lineWidth = 0.04; ctx.strokeStyle = L.second; ctx.stroke(); }
    },
    cadillac(ctx, L) {
      ctx.fillStyle = L.second; ctx.fillRect(-2.2, -1, 5, 2);
      ctx.fillStyle = L.base;
      ctx.beginPath(); ctx.moveTo(0.9, -1); ctx.lineTo(-0.4, 1); ctx.lineTo(-2.2, 1); ctx.lineTo(-2.2, -1); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = L.accent; ctx.lineWidth = 0.035;
      ctx.beginPath(); ctx.moveTo(0.95, -1); ctx.lineTo(-0.35, 1); ctx.stroke();
      ctx.fillStyle = L.base; ctx.fillRect(2.3, -1, 0.6, 2);
    },
    player(ctx, L) {
      ctx.fillStyle = L.base; ctx.fillRect(-2.2, -1, 5, 2);
      ctx.fillStyle = L.second; ctx.fillRect(-2.2, -1, 1.6, 2);
      ctx.fillStyle = L.accent; ctx.fillRect(-0.62, -1, 0.1, 2);
    },
  };

  function drawTyre(ctx, x, y, len, wid, compound) {
    ctx.fillStyle = '#121214';
    rr(ctx, x - len / 2, y - wid / 2, len, wid, 0.08);
    ctx.fill();
    // tread shading
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(x - len / 2 + 0.06, y - wid / 2 + 0.05, len - 0.12, wid * 0.25);
    // compound sidewall stripe
    const col = (APEX.TYRES[compound] || APEX.TYRES.M).color;
    ctx.fillStyle = col;
    const outer = y > 0 ? y + wid / 2 - 0.045 : y - wid / 2 + 0.01;
    ctx.fillRect(x - len / 2 + 0.1, outer, len - 0.2, 0.035);
  }

  /** draw helmet seen from above, centred at (0,0) radius r, facing +x */
  CarArt.drawHelmet = function (ctx, x, y, r, h) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.closePath();
    ctx.fillStyle = h.c1; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = h.c2;
    switch (h.design) {
      case 'stripe': ctx.fillRect(-r, -r * 0.28, 2 * r, r * 0.56); ctx.fillStyle = h.c3; ctx.fillRect(-r, -r * 0.08, 2 * r, r * 0.16); break;
      case 'split': ctx.fillRect(-r, 0, 2 * r, r); ctx.fillStyle = h.c3; ctx.fillRect(-r, -r * 0.06, 2 * r, r * 0.12); break;
      case 'ring': ctx.lineWidth = r * 0.32; ctx.strokeStyle = h.c2; ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, U.TAU); ctx.stroke(); ctx.fillStyle = h.c3; ctx.beginPath(); ctx.arc(0, 0, r * 0.22, 0, U.TAU); ctx.fill(); break;
      case 'chevron': ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(-r * 0.3, -r); ctx.lineTo(-r * 0.75, -r); ctx.lineTo(r * 0.45, 0); ctx.lineTo(-r * 0.75, r); ctx.lineTo(-r * 0.3, r); ctx.closePath(); ctx.fill(); ctx.fillStyle = h.c3; ctx.fillRect(-r, -r * 0.08, r * 0.7, r * 0.16); break;
      case 'dots': for (let k = 0; k < 7; k++) { const a = (k / 7) * U.TAU; ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6, r * 0.16, 0, U.TAU); ctx.fill(); } ctx.fillStyle = h.c3; ctx.beginPath(); ctx.arc(0, 0, r * 0.28, 0, U.TAU); ctx.fill(); break;
      default: break;
    }
    ctx.restore();
    // visor
    ctx.fillStyle = 'rgba(20,24,32,0.92)';
    ctx.beginPath(); ctx.arc(0, 0, r, -0.95, 0.95); ctx.lineTo(r * 0.55, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(160,200,255,0.25)';
    ctx.beginPath(); ctx.arc(0, 0, r * 0.98, -0.6, -0.1); ctx.lineTo(r * 0.7, 0); ctx.closePath(); ctx.fill();
    // gloss
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.05, 0, 0, r);
    g.addColorStop(0, 'rgba(255,255,255,0.45)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.25)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, U.TAU); ctx.fill();
    ctx.restore();
  };

  /** paint a full car in metres (car pointing +x, centred) */
  CarArt.paint = function (ctx, o) {
    const team = o.team;
    const L = o.livery || team.livery;
    const sh = team.shape || APEX.TEAMS[0].shape;
    const pattern = PATTERNS[L.pattern] || PATTERNS.player;
    const dmg = o.damage || {};
    // floor
    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.moveTo(1.4, -0.55); ctx.lineTo(0.9, -0.84); ctx.lineTo(-1.2, -0.84); ctx.lineTo(-1.95, -0.62);
    ctx.lineTo(-1.95, 0.62); ctx.lineTo(-1.2, 0.84); ctx.lineTo(0.9, 0.84); ctx.lineTo(1.4, 0.55); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 0.02; ctx.stroke();
    // diffuser
    ctx.fillStyle = '#26262b';
    ctx.fillRect(-2.42, -0.5, 0.5, 1.0);
    ctx.strokeStyle = '#3a3a42'; ctx.lineWidth = 0.025;
    for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(-2.42, k * 0.18); ctx.lineTo(-1.95, k * 0.15); ctx.stroke(); }
    // suspension arms
    ctx.strokeStyle = '#0d0d10'; ctx.lineWidth = 0.045;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(1.55, s * 0.18); ctx.lineTo(1.75, s * 0.68); ctx.moveTo(1.95, s * 0.16); ctx.lineTo(1.78, s * 0.68); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-1.35, s * 0.2); ctx.lineTo(-1.62, s * 0.62); ctx.moveTo(-1.85, s * 0.16); ctx.lineTo(-1.66, s * 0.62); ctx.stroke();
    }
    // tyres
    drawTyre(ctx, 1.75, -0.79, 0.7, 0.3, o.compound);
    drawTyre(ctx, 1.75, 0.79, 0.7, 0.3, o.compound);
    drawTyre(ctx, -1.65, -0.765, 0.72, 0.375, o.compound);
    drawTyre(ctx, -1.65, 0.765, 0.72, 0.375, o.compound);
    // body
    ctx.save();
    bodyPath(ctx, sh);
    ctx.fillStyle = L.base; ctx.fill();
    ctx.clip();
    pattern(ctx, L);
    // soft shading for volume
    const sg = ctx.createLinearGradient(0, -0.75, 0, 0.75);
    sg.addColorStop(0, 'rgba(0,0,0,0.35)'); sg.addColorStop(0.3, 'rgba(0,0,0,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.18)'); sg.addColorStop(0.7, 'rgba(0,0,0,0)'); sg.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = sg; ctx.fillRect(-2.3, -1, 5.2, 2);
    ctx.restore();
    bodyPath(ctx, sh); ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 0.025; ctx.stroke();
    // sidepod inlets
    ctx.fillStyle = '#060608';
    for (const s of [-1, 1]) {
      if (sh.inlet === 'slot') { ctx.fillRect(sh.podFront - 0.1, s > 0 ? 0.32 : -sh.podW + 0.06, 0.07, sh.podW - 0.38); }
      else if (sh.inlet === 'oval') { ctx.beginPath(); ctx.ellipse(sh.podFront - 0.07, s * (sh.podW * 0.6 + 0.08), 0.05, (sh.podW - 0.3) / 2, 0, 0, U.TAU); ctx.fill(); }
      else { ctx.beginPath(); ctx.moveTo(sh.podFront - 0.02, s * 0.3); ctx.lineTo(sh.podFront - 0.12, s * (sh.podW - 0.05)); ctx.lineTo(sh.podFront - 0.2, s * (sh.podW - 0.05)); ctx.lineTo(sh.podFront - 0.12, s * 0.3); ctx.closePath(); ctx.fill(); }
    }
    // engine cover fin
    if (sh.fin) {
      ctx.strokeStyle = U.shade(L.base, U.luma(L.base) > 0.5 ? -0.35 : 0.35);
      ctx.lineWidth = 0.035;
      ctx.beginPath(); ctx.moveTo(-0.25, 0); ctx.lineTo(-2.0, 0); ctx.stroke();
    }
    // airbox / roll hoop
    ctx.fillStyle = U.shade(L.halo, -0.2);
    rr(ctx, -0.22, -0.17, 0.34, 0.34, 0.1); ctx.fill();
    ctx.fillStyle = '#050507'; rr(ctx, 0.0, -0.09, 0.08, 0.18, 0.03); ctx.fill();
    // T-cam (black = car 1, fluorescent yellow = car 2)
    ctx.fillStyle = o.tcamYellow ? '#e5ff00' : '#0a0a0a';
    rr(ctx, -0.17, -0.1, 0.12, 0.2, 0.03); ctx.fill();
    // cockpit
    ctx.fillStyle = '#0b0b0e';
    ctx.beginPath(); ctx.ellipse(0.55, 0, 0.42, 0.22, 0, 0, U.TAU); ctx.fill();
    if (o.helmet) CarArt.drawHelmet(ctx, 0.42, 0, 0.15, o.helmet);
    // steering wheel
    ctx.fillStyle = '#222'; ctx.fillRect(0.78, -0.12, 0.05, 0.24);
    // halo
    ctx.strokeStyle = L.halo === L.base ? U.shade(L.base, -0.25) : L.halo;
    ctx.lineWidth = 0.065;
    ctx.beginPath();
    ctx.moveTo(0.12, -0.27);
    ctx.quadraticCurveTo(0.6, -0.36, 0.95, -0.05);
    ctx.lineTo(1.02, 0);
    ctx.lineTo(0.95, 0.05);
    ctx.quadraticCurveTo(0.6, 0.36, 0.12, 0.27);
    ctx.stroke();
    ctx.beginPath(); ctx.moveTo(1.0, 0); ctx.lineTo(1.18, 0); ctx.stroke();
    // mirrors
    ctx.fillStyle = U.shade(L.base, -0.2);
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(0.95, s * 0.45, 0.07, 0.11, 0, 0, U.TAU); ctx.fill(); }
    // front wing
    const fwDmg = (dmg.fw || 0) > 0.45;
    ctx.fillStyle = L.wing;
    const drawFW = (side) => {
      ctx.beginPath();
      ctx.moveTo(2.78, 0); ctx.quadraticCurveTo(2.7, side * 0.5, 2.6, side * 0.9);
      ctx.lineTo(2.36, side * 0.9); ctx.quadraticCurveTo(2.42, side * 0.45, 2.48, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 0.018;
      for (const f of [0.08, 0.16]) { ctx.beginPath(); ctx.moveTo(2.48 - f * 0.3, side * 0.12); ctx.quadraticCurveTo(2.45 - f * 0.5, side * 0.5, 2.38 - f * 0.4, side * 0.88); ctx.stroke(); }
      ctx.fillStyle = L.accent === L.base ? U.shade(L.wing, 0.3) : L.accent;
      ctx.fillRect(2.34, side > 0 ? 0.86 : -0.9, 0.42, 0.04);
      ctx.fillStyle = L.wing;
    };
    drawFW(1);
    if (!fwDmg) drawFW(-1);
    else { ctx.fillStyle = '#2a2a2e'; ctx.fillRect(2.4, -0.35, 0.3, 0.35); }
    // nose cone tip colour
    ctx.fillStyle = L.nose; ctx.beginPath(); ctx.ellipse(2.72, 0, 0.09, 0.075, 0, 0, U.TAU); ctx.fill();
    // race number on the nose (upright when the car points up the screen)
    ctx.save();
    ctx.translate(2.12, 0); ctx.rotate(Math.PI / 2);
    ctx.fillStyle = L.num; ctx.font = `900 0.24px "Titillium Web", Arial, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(o.number), 0, 0);
    ctx.restore();
    // rear wing
    const rwDmg = (dmg.rw || 0) > 0.6;
    ctx.fillStyle = L.wing;
    rr(ctx, -2.86, -0.5, 0.42, 1.0, 0.05); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(-2.65, -0.48, 0.02, 0.96);
    if (o.open) { ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(-2.84, -0.48, 0.18, 0.96); }
    ctx.fillStyle = L.accent === L.base ? U.shade(L.wing, 0.35) : L.accent;
    ctx.fillRect(-2.88, -0.53, 0.46, 0.05); ctx.fillRect(-2.88, 0.48, 0.46, 0.05);
    if (rwDmg) { ctx.fillStyle = '#2a2a2e'; ctx.fillRect(-2.86, 0, 0.42, 0.5); }
    // team name across the rear wing
    ctx.save();
    ctx.translate(-2.62, 0); ctx.rotate(Math.PI / 2);
    ctx.fillStyle = L.wingText; ctx.font = `900 0.17px "Titillium Web", Arial, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText((o.teamText || team.name).toUpperCase(), 0, 0, 0.92);
    ctx.restore();
    // rain light
    ctx.fillStyle = o.rainLight ? '#ff2020' : '#3a0d0d';
    ctx.fillRect(-2.5, -0.05, 0.06, 0.1);
  };

  /** cached sprite canvas; ppm = pixels per metre */
  CarArt.sprite = function (o, ppm = 36) {
    const key = [o.team.id, o.number, o.tcamYellow ? 1 : 0, o.compound, (o.damage && o.damage.fw > 0.45) ? 1 : 0, (o.damage && o.damage.rw > 0.6) ? 1 : 0, o.open ? 1 : 0, o.rainLight ? 1 : 0, ppm, o.helmet ? o.helmet.c1 + o.helmet.c2 + o.helmet.design : '', o.livery ? o.livery.base + o.livery.second : ''].join('|');
    let c = cache.get(key);
    if (c) return c;
    c = document.createElement('canvas');
    const W = 5.9, H = 2.1;
    c.width = Math.ceil(W * ppm); c.height = Math.ceil(H * ppm);
    const ctx = c.getContext('2d');
    ctx.translate(c.width / 2, c.height / 2);
    ctx.scale(ppm, ppm);
    CarArt.paint(ctx, o);
    c.mW = W; c.mH = H;
    if (cache.size > 300) cache.clear();
    cache.set(key, c);
    return c;
  };

  /** render a car into a canvas element for menus (pointing right or up) */
  CarArt.render = function (canvas, o, opts = {}) {
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || canvas.width, h = canvas.clientHeight || canvas.height;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const vertical = opts.vertical;
    const ppm = vertical ? Math.min(h / 6.1, w / 2.2) : Math.min(w / 6.1, h / 2.2);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    if (vertical) ctx.rotate(-Math.PI / 2);
    ctx.scale(ppm, ppm);
    // ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.filter = 'blur(6px)';
    ctx.fillRect(-2.6, -0.85, 5.2, 1.7);
    ctx.filter = 'none';
    CarArt.paint(ctx, o);
    ctx.restore();
  };

  CarArt.helmetCanvas = function (canvas, helmet) {
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || canvas.width, h = canvas.clientHeight || canvas.height;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-Math.PI / 2);
    CarArt.drawHelmet(ctx, 0, 0, Math.min(w, h) * 0.42, helmet);
    ctx.restore();
  };
})();
