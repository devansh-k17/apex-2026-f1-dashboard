/* APEX — broadcast-style race HUD drawn on the race canvas. */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const U = APEX.U;
  const F_UI = '"Titillium Web", "Segoe UI", Arial, sans-serif';
  const F_NUM = 'Orbitron, "Titillium Web", Consolas, monospace';

  class HUD {
    constructor(view) {
      this.view = view;
      this.msgs = [];
      this.banner = null;
    }
    push(m) {
      this.msgs.push({ ...m, born: performance.now() });
      if (this.msgs.length > 6) this.msgs.shift();
    }
    flash(text, sub, color, ms = 2600) { this.banner = { text, sub, color, until: performance.now() + ms, born: performance.now() }; }

    draw(ctx, W, H, session, car, settings) {
      const compact = W < 1000 || H < 620;
      this.compact = compact;
      ctx.save();
      ctx.textBaseline = 'middle';
      this._tower(ctx, session, car, compact);
      this._topCenter(ctx, W, session, car);
      this._messages(ctx, W, H, session);
      if (car) {
        this._dash(ctx, W, H, session, car, settings);
        this._leftInfo(ctx, W, H, session, car);
      }
      const mmSize = this.view.renderer.mm.size;
      const sc = compact ? 0.7 : 1;
      ctx.save(); ctx.translate(W - mmSize * sc - 16, H - mmSize * sc - 16); ctx.scale(sc, sc);
      this.view.renderer.drawMinimap(ctx, 0, 0, session, car);
      ctx.restore();
      this._lights(ctx, W, H, session);
      this._banner(ctx, W, H);
      ctx.restore();
    }

    _panel(ctx, x, y, w, h, a = 0.72) {
      ctx.fillStyle = `rgba(11,11,15,${a})`;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - 8); ctx.lineTo(x + w - 8, y + h); ctx.lineTo(x, y + h); ctx.closePath(); ctx.fill();
    }

    _tower(ctx, session, me, compact) {
      const order = session.order;
      if (!order || !order.length) return;
      const x = 14, y0 = 14, rowH = compact ? 17 : 21, w = compact ? 150 : 196;
      let rows = order;
      const maxRows = compact ? 12 : 22;
      if (rows.length > maxRows) {
        const myIdx = Math.max(0, order.indexOf(me));
        const start = U.clamp(myIdx - Math.floor(maxRows / 2), 0, rows.length - maxRows);
        rows = order.slice(0, 3).concat(order.slice(Math.max(3, start + 3), Math.max(3, start + 3) + maxRows - 3));
      }
      const race = session.kind === 'race';
      // header
      this._panel(ctx, x, y0, w, rowH + 4, 0.85);
      ctx.fillStyle = '#e10600'; ctx.fillRect(x, y0, 4, rowH + 4);
      ctx.font = `700 ${compact ? 10 : 12}px ${F_UI}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'left';
      const title = race ? (session.phase === 'chequered' ? 'FINISH' : `LAP ${U.clamp(order[0].lap, 1, session.totalLaps)}/${session.totalLaps}`) : session.cfg.label || session.kind.toUpperCase();
      ctx.fillText(title, x + 10, y0 + (rowH + 4) / 2);
      if (!race) { ctx.textAlign = 'right'; ctx.fillText(U.fmtClock(session.duration - session.time), x + w - 8, y0 + (rowH + 4) / 2); }
      let y = y0 + rowH + 6;
      const elim = session.cfg.eliminate || 0;
      rows.forEach((c) => {
        const k = order.indexOf(c);
        const mine = c === me;
        this._panel(ctx, x, y, w, rowH - 1, mine ? 0.92 : 0.66);
        if (mine) { ctx.fillStyle = 'rgba(225,6,0,0.35)'; ctx.fillRect(x, y, w, rowH - 1); }
        if (!race && elim && k >= order.length - elim) { ctx.fillStyle = 'rgba(225,6,0,0.18)'; ctx.fillRect(x, y, w, rowH - 1); }
        ctx.font = `700 ${compact ? 10 : 12}px ${F_NUM}`; ctx.textAlign = 'right'; ctx.fillStyle = '#fff';
        ctx.fillText(String(k + 1), x + 24, y + rowH / 2);
        ctx.fillStyle = c.team.colour; ctx.fillRect(x + 30, y + 3, 3, rowH - 7);
        ctx.font = `700 ${compact ? 11 : 13}px ${F_UI}`; ctx.textAlign = 'left';
        ctx.fillStyle = c.dnf ? '#777' : c.isRival ? '#ffb020' : '#fff';
        ctx.fillText(c.code, x + 38, y + rowH / 2);
        // status/gaps
        ctx.textAlign = 'right'; ctx.font = `600 ${compact ? 10 : 11}px ${F_NUM}`;
        let txt = '', col = '#c8c8d0';
        if (race) {
          if (c.dnf) { txt = 'OUT'; col = '#ff5446'; }
          else if (c.inPit) { txt = 'PIT'; col = '#ffd400'; }
          else if (k === 0) txt = c.finished ? 'FIN' : 'LEADER';
          else {
            const g = session.towerMode === 'leader' ? c.gapLeader : c.gapAhead;
            if (g && typeof g === 'object') txt = `+${g.laps} LAP`;
            else if (typeof g === 'number') txt = '+' + g.toFixed(session.phase === 'sc' ? 1 : 3);
          }
          // tyre dot
          ctx.fillStyle = APEX.TYRES[c.compound].color;
          ctx.beginPath(); ctx.arc(x + w - 10, y + rowH / 2, 3.2, 0, U.TAU); ctx.fill();
          ctx.fillStyle = col; ctx.fillText(txt, x + w - 18, y + rowH / 2);
        } else {
          const t = session._bestOf(c);
          if (isFinite(t)) {
            const lead = session._bestOf(order[0]);
            txt = k === 0 ? U.fmtLap(t) : '+' + (t - lead).toFixed(3);
            col = session.fastest && session.fastest.car === c ? '#d27ff5' : '#c8c8d0';
          } else txt = c.inGarage || c.hidden ? 'GARAGE' : 'NO TIME';
          ctx.fillStyle = col; ctx.fillText(txt, x + w - 8, y + rowH / 2);
        }
        y += rowH;
      });
    }

    _topCenter(ctx, W, session, car) {
      if (!car) return;
      const race = session.kind === 'race';
      const cx = W / 2;
      const w = 340, h = 50, x = cx - w / 2, y = 12;
      this._panel(ctx, x, y, w, h, 0.78);
      ctx.textAlign = 'center';
      // position / lap
      ctx.font = `900 26px ${F_NUM}`; ctx.fillStyle = '#fff';
      if (race) {
        ctx.fillText(`P${car.pos}`, x + 46, y + 27);
        ctx.font = `600 10px ${F_UI}`; ctx.fillStyle = '#a9a9b8'; ctx.fillText('POSITION', x + 46, y + 44);
      } else {
        ctx.fillText(isFinite(session._bestOf(car)) ? `P${car.pos}` : '—', x + 46, y + 27);
        ctx.font = `600 10px ${F_UI}`; ctx.fillStyle = '#a9a9b8'; ctx.fillText(session.cfg.label || 'SESSION', x + 46, y + 44);
      }
      // current lap / time
      const cur = car.lapStart != null && !car.inGarage ? session.time - car.lapStart : null;
      ctx.font = `700 19px ${F_NUM}`; ctx.fillStyle = car.lapValid === false && !race ? '#ff5446' : '#fff';
      ctx.fillText(cur != null ? U.fmtLap(cur) : '--:--.---', cx + 10, y + 21);
      // sectors
      for (let k = 0; k < 3; k++) {
        const t = car.curSectors[k] != null ? car.curSectors[k] : null;
        const prev = car.sectors[k];
        const val = t != null ? t : prev;
        let col = '#3a3a44';
        if (val != null) {
          if (val <= session.bestSectors[k] + 1e-6) col = '#b138dd';
          else if (val <= car.bestSec[k] + 1e-6) col = '#00d26a';
          else col = '#ffd400';
          if (t == null) col = U.shade(col, -0.45);
        }
        ctx.fillStyle = col;
        ctx.fillRect(x + 108 + k * 62, y + 33, 58, 4);
        ctx.font = `600 9px ${F_NUM}`; ctx.fillStyle = val != null ? '#ddd' : '#666';
        ctx.fillText(val != null ? val.toFixed(3) : `S${k + 1}`, x + 137 + k * 62, y + 44);
      }
      // right block: last/best or laps
      ctx.font = `600 9px ${F_UI}`; ctx.fillStyle = '#a9a9b8'; ctx.textAlign = 'right';
      ctx.fillText('BEST', x + w - 10, y + 14);
      ctx.font = `700 12px ${F_NUM}`; ctx.fillStyle = session.fastest && session.fastest.car === car ? '#d27ff5' : '#fff';
      ctx.fillText(isFinite(car.bestLap) ? U.fmtLap(car.bestLap) : '--', x + w - 10, y + 27);
      ctx.font = `600 9px ${F_UI}`; ctx.fillStyle = '#a9a9b8'; ctx.fillText('LAST', x + w - 10, y + 38);
      ctx.font = `600 10px ${F_NUM}`; ctx.fillStyle = '#ccc'; ctx.fillText(car.lastLap ? U.fmtLap(car.lastLap) : '--', x + w - 10, y + 47);
      // flag strip
      const flag = this._flag(session, car);
      if (flag) {
        if (flag.chequer) {
          for (let k = 0; k < w / 10; k++) for (let r = 0; r < 2; r++) { ctx.fillStyle = (k + r) % 2 ? '#111' : '#f4f4f4'; ctx.fillRect(x + k * 10, y + h + 2 + r * 10, 10, 10); }
          ctx.fillStyle = 'rgba(244,244,244,0.85)'; ctx.fillRect(x + w / 2 - 80, y + h + 4, 160, 16);
        } else { ctx.fillStyle = flag.bg; ctx.fillRect(x, y + h + 2, w, 20); }
        ctx.font = `800 11px ${F_UI}`; ctx.fillStyle = flag.fg; ctx.textAlign = 'center';
        ctx.fillText(flag.text, cx, y + h + 12);
      }
      // time trial ghost delta / quali target
      if (session.kind === 'timetrial' && this.view.ghostDelta != null && cur != null) {
        const d = this.view.ghostDelta;
        ctx.font = `800 16px ${F_NUM}`; ctx.textAlign = 'center';
        ctx.fillStyle = d <= 0 ? '#00d26a' : '#ff5446';
        ctx.fillText((d <= 0 ? '−' : '+') + Math.abs(d).toFixed(3), cx, y + h + (flag ? 38 : 16));
      }
    }

    _flag(session, car) {
      const delta = car.capSpeed ? ` · DELTA ${car.speed > car.capSpeed * 1.12 + 2 ? '+' : '−'}${Math.abs(Math.round((car.speed - car.capSpeed) * 3.6))} KM/H` : '';
      if (session.phase === 'sc') return { bg: '#ffb800', fg: '#111', text: (session.sc && session.sc.inThisLap ? 'SAFETY CAR IN THIS LAP' : 'SAFETY CAR — NO OVERTAKING') + delta };
      if (session.phase === 'vsc') return { bg: '#ffb800', fg: '#111', text: (session.vscEnding ? 'VSC ENDING' : 'VIRTUAL SAFETY CAR') + delta };
      if (session.phase === 'chequered') return { bg: 'repeating-chequer', fg: '#111', text: 'CHEQUERED FLAG', chequer: true, bg2: '#fff' };
      for (const yf of session.flags.yellow) {
        const d = session.track.fwd(car.trackPos.s, yf.s);
        if (d < 400) return { bg: '#ffd400', fg: '#111', text: 'YELLOW FLAG — SLOW, NO OVERTAKING' };
      }
      if (car.strikes >= APEX.RULES.trackLimitStrikes && session.kind === 'race' && (session.time - (car.tlT || 0)) < 6) return { bg: '#fff', fg: '#111', text: 'BLACK & WHITE FLAG — TRACK LIMITS' };
      if (session.timeUp) return { bg: '#f4f4f4', fg: '#111', text: 'CHEQUERED FLAG — COMPLETE YOUR LAP' };
      return null;
    }

    _dash(ctx, W, H, session, car, settings) {
      if (W < 1100) {
        // scale the dash down on small viewports
        const k = Math.max(0.62, W / 1100);
        ctx.save();
        ctx.translate(W / 2, H);
        ctx.scale(k, k);
        ctx.translate(-W / 2, -H);
        this._dashInner(ctx, W, H, session, car, settings);
        ctx.restore();
        return;
      }
      this._dashInner(ctx, W, H, session, car, settings);
    }
    _dashInner(ctx, W, H, session, car, settings) {
      const cx = W / 2, by = H - 16;
      const w = 500, h = 104, x = cx - w / 2, y = by - h;
      this._panel(ctx, x, y, w, h, 0.8);
      // RPM LEDs
      const leds = 15;
      const frac = U.clamp((car.rpm - 6000) / 6200, 0, 1);
      for (let k = 0; k < leds; k++) {
        const on = frac * leds > k;
        const col = k < 5 ? '#00d26a' : k < 10 ? '#e10600' : '#7b5cff';
        ctx.fillStyle = on ? col : 'rgba(255,255,255,0.08)';
        const lx = cx - (leds * 13) / 2 + k * 13;
        ctx.beginPath(); ctx.arc(lx + 5, y + 11, 4.2, 0, U.TAU); ctx.fill();
      }
      // speed & gear
      const mph = settings.units === 'mph';
      const spd = car.speed * (mph ? 2.23694 : 3.6);
      ctx.textAlign = 'center';
      ctx.font = `900 40px ${F_NUM}`; ctx.fillStyle = '#fff';
      ctx.fillText(String(Math.round(spd)), cx - 38, y + 50);
      ctx.font = `600 10px ${F_UI}`; ctx.fillStyle = '#a9a9b8';
      ctx.fillText(mph ? 'MPH' : 'KM/H', cx - 38, y + 76);
      ctx.font = `900 46px ${F_NUM}`; ctx.fillStyle = car.limiter || car.inPit ? '#ffd400' : '#fff';
      ctx.fillText(car.inPit ? 'N' : car.u < -0.3 ? 'R' : String(car.gear), cx + 40, y + 52);
      ctx.font = `600 10px ${F_UI}`; ctx.fillStyle = '#a9a9b8'; ctx.fillText('GEAR', cx + 40, y + 78);
      // pedals
      ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x + 14, y + 24, 8, 64); ctx.fillRect(x + 26, y + 24, 8, 64);
      ctx.fillStyle = '#00d26a'; const th = U.clamp(car.throttle, 0, 1) * 64; ctx.fillRect(x + 14, y + 88 - th, 8, th);
      ctx.fillStyle = '#e10600'; const br = U.clamp(car.brake, 0, 1) * 64; ctx.fillRect(x + 26, y + 88 - br, 8, br);
      // ERS battery
      const bx = x + 46, bw = 110;
      ctx.font = `700 9px ${F_UI}`; ctx.textAlign = 'left'; ctx.fillStyle = '#a9a9b8';
      ctx.fillText('ERS', bx, y + 30);
      ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(bx, y + 36, bw, 8);
      const soc = car.soc / APEX.RULES.batteryMJ;
      ctx.fillStyle = car.in.boost ? '#ffd400' : '#35e891'; ctx.fillRect(bx, y + 36, bw * soc, 8);
      ctx.font = `700 10px ${F_NUM}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'right';
      ctx.fillText(`${Math.round(soc * 100)}%`, bx + bw, y + 30);
      // modes
      const pill = (px, py, label, active, avail, colOn) => {
        ctx.fillStyle = active ? colOn : avail ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.05)';
        ctx.fillRect(px, py, 52, 18);
        ctx.font = `800 9px ${F_UI}`; ctx.textAlign = 'center'; ctx.fillStyle = active ? '#0b0b0f' : avail ? '#fff' : '#666';
        ctx.fillText(label, px + 26, py + 9.5);
      };
      const inZone = session.track.inZone(car.trackPos.s);
      pill(bx, y + 52, 'BOOST', car.in.boost && car.throttle > 0.5, car.soc > 0.2, '#ffd400');
      pill(bx + 58, y + 52, 'OVERTAKE', car.otActive, car.otEnergy > 0, '#e5ff00');
      pill(bx, y + 74, 'STRAIGHT', car.straightMode, inZone, '#2fd5ff');
      pill(bx + 58, y + 74, car.limiter || car.inPit ? 'LIMITER' : 'TC ' + (['OFF', 'MED', 'FULL'][car.assists.tc] || ''), !!(car.limiter || car.inPit), true, '#ffd400');
      // tyres
      const tx = cx + 92, ty = y + 22;
      const T = APEX.TYRES[car.compound];
      ctx.font = `800 10px ${F_UI}`; ctx.textAlign = 'left'; ctx.fillStyle = '#a9a9b8';
      ctx.fillText('TYRES', tx, ty + 2);
      ctx.fillStyle = T.color; ctx.beginPath(); ctx.arc(tx + 50, ty + 2, 7, 0, U.TAU); ctx.fill();
      ctx.fillStyle = '#111'; ctx.font = `900 9px ${F_UI}`; ctx.textAlign = 'center'; ctx.fillText(T.id, tx + 50, ty + 2.5);
      const pos = [[0, 0], [1, 0], [0, 1], [1, 1]];
      pos.forEach(([c2, r2], k) => {
        const px = tx + c2 * 46, py = ty + 12 + r2 * 34;
        const temp = car.tyreTemp[k];
        const [lo, hi] = T.window;
        const col = temp < lo - 8 ? '#3b82f6' : temp > hi + 6 ? '#ef4444' : temp < lo ? '#60a5fa' : temp > hi ? '#f59e0b' : '#22c55e';
        const wear = car.tyreWear[k];
        ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(px, py, 18, 28);
        ctx.fillStyle = col; ctx.fillRect(px, py + 28 * wear, 18, 28 * (1 - wear));
        if (car.flat[k]) { ctx.fillStyle = '#ff2d2d'; ctx.fillRect(px, py, 18, 28); }
        ctx.font = `700 9px ${F_NUM}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'left';
        ctx.fillText(`${Math.round((1 - wear) * 100)}`, px + 21, py + 9);
        ctx.fillStyle = '#a9a9b8'; ctx.fillText(`${Math.round(temp)}°`, px + 21, py + 21);
      });
      // damage
      const dx = x + w - 52;
      ctx.font = `800 9px ${F_UI}`; ctx.textAlign = 'center'; ctx.fillStyle = '#a9a9b8';
      ctx.fillText('CAR', dx + 22, y + 26);
      const dmgCol = (v) => (v > 0.6 ? '#ef4444' : v > 0.25 ? '#f59e0b' : v > 0.05 ? '#facc15' : '#22c55e');
      ctx.fillStyle = dmgCol(car.damage.fw); ctx.fillRect(dx + 8, y + 34, 28, 5);
      ctx.fillStyle = dmgCol(Math.max(car.damage.floor, car.damage.susp)); ctx.fillRect(dx + 16, y + 42, 12, 26);
      ctx.fillStyle = dmgCol(car.damage.rw); ctx.fillRect(dx + 10, y + 71, 24, 5);
      ctx.fillStyle = dmgCol(car.damage.engine); ctx.fillRect(dx + 19, y + 52, 6, 8);
      // assists hint: wrong way / off track
      const rel = U.wrapAngle(car.yaw - session.track.ang[car.trackPos.i]);
      car._stuckHud = car.speed < 3 && !car.inPit && !car.inGarage && session.phase !== 'grid' && session.phase !== 'lights' && (car.offTrack || car.wallHit > 0) ? (car._stuckHud || 0) + 1 / 60 : 0;
      if (car._stuckHud > 3) {
        ctx.font = `800 16px ${F_UI}`; ctx.fillStyle = '#ffd400'; ctx.textAlign = 'center';
        ctx.fillText(`STUCK? PRESS ${APEX.Input.keyName(APEX.Input.binds.reset[0])} TO RESET TO THE TRACK`, cx, y - 16);
      }
      if (Math.abs(rel) > 2.2 && car.speed > 4 && !car.inPit) {
        ctx.font = `900 22px ${F_UI}`; ctx.fillStyle = '#ff5446'; ctx.textAlign = 'center';
        ctx.fillText('WRONG WAY', cx, y - 40);
      }
    }

    _leftInfo(ctx, W, H, session, car) {
      if (this.compact && W < 760) return;
      const x = 14, w = 230;
      let y = H - 16 - 104;
      const lines = [];
      if (session.kind === 'race') {
        const ahead = session.order[car.pos - 2], behind = session.order[car.pos];
        if (ahead && typeof car.gapAhead === 'number') lines.push([`▲ ${ahead.code}`, `−${car.gapAhead.toFixed(3)}`, '#00d26a']);
        if (behind && typeof behind.gapAhead === 'number') lines.push([`▼ ${behind.code}`, `+${behind.gapAhead.toFixed(3)}`, '#ff5446']);
        const nxt = car.nextCompound ? APEX.TYRES[car.nextCompound] : null;
        if (car.wantPit) {
          lines.push(['BOX THIS LAP', nxt ? nxt.name.toUpperCase() : '', '#ffd400']);
          const dE = session.track.fwd(car.trackPos.s, session.track.pit.sEntry);
          if (dE < 900) lines.push(['PIT ENTRY', `${Math.round(dE)} m · KEEP ${session.track.pit.side > 0 ? 'RIGHT' : 'LEFT'}`, '#ffd400']);
        }
        else if (nxt) lines.push(['NEXT STOP', nxt.name.toUpperCase() + ' [T]', '#c8c8d0']);
        if (car.penalty - car.penaltyServed > 0) lines.push(['PENALTY', `+${car.penalty - car.penaltyServed}s`, '#ff5446']);
        if (car.strikes) lines.push(['TRACK LIMITS', `${car.strikes}/${APEX.RULES.trackLimitStrikes}`, car.strikes >= 3 ? '#ff5446' : '#c8c8d0']);
        lines.push(['STOPS', String(car.pitStops), '#c8c8d0']);
      } else {
        if (car.wantPit) {
          const dE = session.track.fwd(car.trackPos.s, session.track.pit.sEntry);
          lines.push(['PIT ENTRY', `${Math.round(dE)} m · KEEP ${session.track.pit.side > 0 ? 'RIGHT' : 'LEFT'}`, '#ffd400']);
        }
        lines.push(['TYRE', APEX.TYRES[car.compound].name.toUpperCase(), APEX.TYRES[car.compound].color]);
        if (car.outLap) lines.push(['OUT LAP', 'build temperature', '#c8c8d0']);
        if (session.cfg.eliminate) lines.push(['DROP ZONE', `P${session.cars.length - session.cfg.eliminate + 1}+`, '#ff5446']);
      }
      lines.push(['WEATHER', session.weather.label.toUpperCase(), session.weather.W > 0.2 ? '#60a5fa' : '#c8c8d0']);
      const h = lines.length * 19 + 10;
      y = H - 16 - h - (this.compact ? 0 : 0);
      if (W < 1180) y -= 110;
      this._panel(ctx, x, y, w, h, 0.72);
      lines.forEach(([a, b, col], k) => {
        const ly = y + 14 + k * 19;
        ctx.font = `700 11px ${F_UI}`; ctx.textAlign = 'left'; ctx.fillStyle = '#a9a9b8'; ctx.fillText(a, x + 10, ly);
        ctx.font = `700 11px ${F_NUM}`; ctx.textAlign = 'right'; ctx.fillStyle = col; ctx.fillText(b, x + w - 10, ly);
      });
    }

    _messages(ctx, W, H, session) {
      const now = performance.now();
      this.msgs = this.msgs.filter((m) => now - m.born < 7000);
      let y = 18;
      const x = W - 16;
      for (const m of this.msgs.slice().reverse()) {
        const age = (now - m.born) / 1000;
        const a = U.clamp(Math.min(age * 4, (7 - age) * 1.5), 0, 1);
        ctx.globalAlpha = a;
        ctx.font = `700 12px ${F_UI}`;
        const label = m.kind === 'engineer' ? 'RADIO' : 'RACE CONTROL';
        const maxW = Math.min(380, W * 0.36);
        const words = m.text.split(' ');
        const linesTxt = [];
        let cur = '';
        for (const w2 of words) { const t = cur ? cur + ' ' + w2 : w2; if (ctx.measureText(t).width > maxW - 20) { linesTxt.push(cur); cur = w2; } else cur = t; }
        if (cur) linesTxt.push(cur);
        const h = 22 + linesTxt.length * 16;
        const w = maxW;
        this._panel(ctx, x - w, y, w, h, 0.82);
        ctx.fillStyle = m.kind === 'engineer' ? '#00d26a' : '#ffd400';
        ctx.fillRect(x - w, y, 4, h);
        ctx.font = `800 9px ${F_UI}`; ctx.fillStyle = m.kind === 'engineer' ? '#35e891' : '#ffd400'; ctx.textAlign = 'left';
        ctx.fillText(label, x - w + 12, y + 11);
        ctx.font = `600 12px ${F_UI}`; ctx.fillStyle = '#fff';
        linesTxt.forEach((l, k) => ctx.fillText(l, x - w + 12, y + 27 + k * 16));
        y += h + 6;
        ctx.globalAlpha = 1;
      }
    }

    _lights(ctx, W, H, session) {
      if (session.kind !== 'race') return;
      const show = session.phase === 'lights' || (session.lightsOut && session.raceTime < 1.6);
      if (!show) return;
      const n = session.lightsOut ? 0 : session.startLights;
      const cx = W / 2, cy = H * 0.24;
      const pw = 64, gap = 14, total = pw * 5 + gap * 4;
      this._panel(ctx, cx - total / 2 - 16, cy - 58, total + 32, 116, 0.85);
      for (let k = 0; k < 5; k++) {
        const x = cx - total / 2 + k * (pw + gap);
        ctx.fillStyle = '#111114'; ctx.fillRect(x, cy - 46, pw, 92);
        for (let r = 0; r < 2; r++) {
          const ly = cy - 22 + r * 44;
          const on = k < n;
          ctx.fillStyle = on ? '#ff1717' : '#2a0909';
          ctx.beginPath(); ctx.arc(x + pw / 2, ly, 17, 0, U.TAU); ctx.fill();
          if (on) { ctx.fillStyle = 'rgba(255,40,40,0.35)'; ctx.beginPath(); ctx.arc(x + pw / 2, ly, 26, 0, U.TAU); ctx.fill(); }
        }
      }
      if (session.lightsOut) {
        ctx.font = `900 34px ${F_UI}`; ctx.textAlign = 'center'; ctx.fillStyle = '#00d26a';
        ctx.fillText('LIGHTS OUT!', cx, cy + 86);
      } else if (session.phase === 'lights') {
        ctx.font = `700 13px ${F_UI}`; ctx.textAlign = 'center'; ctx.fillStyle = '#c8c8d0';
        ctx.fillText('Hold W to rev — go when the lights go out', cx, cy + 80);
      }
    }

    _banner(ctx, W, H) {
      const b = this.banner;
      if (!b) return;
      const now = performance.now();
      if (now > b.until) { this.banner = null; return; }
      const t = (now - b.born) / 1000;
      const a = U.clamp(Math.min(t * 5, (b.until - now) / 400), 0, 1);
      ctx.globalAlpha = a;
      const w = Math.min(520, W - 40), h = b.sub ? 70 : 52, x = W / 2 - w / 2, y = Math.max(96, H * 0.13);
      this._panel(ctx, x, y, w, h, 0.88);
      ctx.fillStyle = b.color || '#e10600'; ctx.fillRect(x, y, w, 4);
      ctx.font = `900 italic 26px ${F_UI}`; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
      ctx.fillText(b.text, W / 2, y + 28);
      if (b.sub) { ctx.font = `600 14px ${F_UI}`; ctx.fillStyle = '#c8c8d0'; ctx.fillText(b.sub, W / 2, y + 56); }
      ctx.globalAlpha = 1;
    }
  }
  APEX.HUD = HUD;
})();
