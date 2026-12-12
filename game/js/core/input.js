/* APEX — keyboard (rebindable) and gamepad input. */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});

  const DEFAULT_BINDS = {
    accel: ['KeyW', 'ArrowUp'],
    brake: ['KeyS', 'ArrowDown'],
    left: ['KeyA', 'ArrowLeft'],
    right: ['KeyD', 'ArrowRight'],
    handbrake: ['Space'],
    aero: ['KeyQ', 'ShiftRight'],
    boost: ['KeyE'],
    pit: ['KeyP'],
    tyre: ['KeyT'],
    camera: ['KeyC'],
    line: ['KeyL'],
    pause: ['Escape'],
    reset: ['KeyR'],
    zoomIn: ['Equal', 'NumpadAdd'],
    zoomOut: ['Minus', 'NumpadSubtract'],
  };
  const LABELS = {
    accel: 'Accelerate', brake: 'Brake / reverse', left: 'Steer left', right: 'Steer right', handbrake: 'Handbrake / emergency brake',
    aero: 'Active Aero — Straight Mode (DRS replacement)', boost: 'Boost / Overtake Mode', pit: 'Request pit stop / box', tyre: 'Cycle next tyre compound',
    camera: 'Change camera', line: 'Toggle racing line', pause: 'Pause', reset: 'Reset car to track', zoomIn: 'Camera zoom in', zoomOut: 'Camera zoom out',
  };

  const Input = (APEX.Input = {
    binds: JSON.parse(JSON.stringify(DEFAULT_BINDS)),
    labels: LABELS,
    down: new Set(),
    pressed: new Set(), // edge-triggered actions this frame
    listeners: [],
    pad: null,
    capture: null,
    init() {
      window.addEventListener('keydown', (e) => {
        if (Input.capture) {
          e.preventDefault();
          const cb = Input.capture; Input.capture = null;
          cb(e.code);
          return;
        }
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (!Input.down.has(e.code)) {
          for (const a in Input.binds) if (Input.binds[a].includes(e.code)) Input.pressed.add(a);
        }
        Input.down.add(e.code);
        if (Input.active && (e.code.startsWith('Arrow') || e.code === 'Space')) e.preventDefault();
      });
      window.addEventListener('keyup', (e) => Input.down.delete(e.code));
      window.addEventListener('blur', () => Input.down.clear());
      window.addEventListener('gamepadconnected', (e) => { Input.pad = e.gamepad.index; });
    },
    setBinds(b) {
      Input.binds = JSON.parse(JSON.stringify(DEFAULT_BINDS));
      if (b) for (const k in b) if (Input.binds[k] && Array.isArray(b[k]) && b[k].length) Input.binds[k] = b[k].slice(0, 2);
    },
    defaults() { return JSON.parse(JSON.stringify(DEFAULT_BINDS)); },
    held(action) {
      const keys = Input.binds[action];
      for (const k of keys) if (Input.down.has(k)) return true;
      return false;
    },
    take(action) {
      if (Input.pressed.has(action)) { Input.pressed.delete(action); return true; }
      return false;
    },
    endFrame() { Input.pressed.clear(); },
    keyName(code) {
      if (!code) return '—';
      const arrows = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
      if (arrows[code]) return arrows[code];
      return code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ').replace('ShiftRight', 'R-Shift').replace('ShiftLeft', 'L-Shift').replace('ControlLeft', 'L-Ctrl').replace('Escape', 'Esc').replace('Equal', '=').replace('Minus', '-');
    },
    /** combined analogue state for driving */
    driving() {
      let throttle = Input.held('accel') ? 1 : 0;
      let brake = Input.held('brake') ? 1 : 0;
      let steer = (Input.held('right') ? 1 : 0) - (Input.held('left') ? 1 : 0);
      let boost = Input.held('boost');
      let aero = Input.held('aero');
      let hb = Input.held('handbrake');
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const gp = pads && (Input.pad != null ? pads[Input.pad] : Array.from(pads).find((p) => p));
      if (gp) {
        const ax = gp.axes[0] || 0;
        if (Math.abs(ax) > 0.08) steer = Math.sign(ax) * Math.pow(Math.abs(ax), 1.4);
        const rt = gp.buttons[7] ? gp.buttons[7].value : 0, lt = gp.buttons[6] ? gp.buttons[6].value : 0;
        if (rt > 0.02) throttle = Math.max(throttle, rt);
        if (lt > 0.02) brake = Math.max(brake, lt);
        if (gp.buttons[0] && gp.buttons[0].pressed) boost = true;
        if (gp.buttons[1] && gp.buttons[1].pressed) aero = true;
        if (gp.buttons[5] && gp.buttons[5].pressed) hb = true;
        const edge = (i, action) => {
          const p = !!(gp.buttons[i] && gp.buttons[i].pressed);
          const k = 'pad' + i;
          if (p && !Input[k]) Input.pressed.add(action);
          Input[k] = p;
        };
        edge(2, 'pit'); edge(3, 'camera'); edge(9, 'pause'); edge(4, 'tyre');
      }
      return { throttle, brake, steer, boost, aero, handbrake: hb };
    },
  });
})();
