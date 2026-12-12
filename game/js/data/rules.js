/* APEX — 2026 sporting & technical rules used by the game (simplified where noted).
 * Verified against FIA/F1 explainers for 2026:
 *  - 22-car grid; qualifying Q1 18 min (6 out), Q2 15 min (6 out), Q3 12 min (top 10).
 *  - Sprint qualifying 12/10/8 min with the same six-car cuts.
 *  - Points: 25-18-15-12-10-8-6-4-2-1; sprint 8-7-6-5-4-3-2-1; no fastest-lap point.
 *  - DRS is gone. Active Aero (Straight Mode / Corner Mode) on designated straights for everyone;
 *    Overtake Mode (extra electrical energy) when within 1.0 s of the car ahead at the detection point;
 *    Boost = driver-commanded maximum deployment anywhere.
 *  - MGU-K 350 kW; deployment tapers at high speed (Overtake Mode keeps full power to a higher speed).
 */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});

  APEX.RULES = {
    season: 2026,
    points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1],
    sprintPoints: [8, 7, 6, 5, 4, 3, 2, 1],
    quali: {
      segments: [
        { name: 'Q1', minutes: 18, out: 6 },
        { name: 'Q2', minutes: 15, out: 6 },
        { name: 'Q3', minutes: 12, out: 0 },
      ],
      sprintSegments: [
        { name: 'SQ1', minutes: 12, out: 6 },
        { name: 'SQ2', minutes: 10, out: 6 },
        { name: 'SQ3', minutes: 8, out: 0 },
      ],
    },
    pitSpeed: 80, // km/h default (some circuits 60)
    overtakeGap: 1.0, // s at detection point
    overtakeEnergy: 0.5, // MJ extra for the following lap
    batteryMJ: 4.0,
    mguKkW: 350,
    taperStart: 290 / 3.6, // m/s — normal deployment starts to taper
    taperStartOT: 337 / 3.6, // Overtake Mode keeps full power until here
    taperEnd: 355 / 3.6,
    trackLimitStrikes: 3, // warnings before a penalty (black & white flag after 3rd)
    mandatoryCompounds: true, // two dry compounds in a dry race (when race >= 10 laps)
  };

  /* Tyre compounds. grip is relative peak friction; life is laps at a full-length race on a medium
   * abrasiveness circuit; temp window in °C. wetGrip is a curve of grip vs track wetness 0..1. */
  APEX.TYRES = {
    S: { id: 'S', name: 'Soft', color: '#ff2d2d', grip: 1.0, life: 18, warm: 1.25, window: [88, 108], wet: [[0, 1], [0.1, 0.9], [0.2, 0.8], [0.4, 0.66], [0.6, 0.55], [0.8, 0.47], [1, 0.42]] },
    M: { id: 'M', name: 'Medium', color: '#ffd400', grip: 0.978, life: 28, warm: 1.0, window: [95, 115], wet: [[0, 1], [0.1, 0.9], [0.2, 0.8], [0.4, 0.66], [0.6, 0.55], [0.8, 0.47], [1, 0.42]] },
    H: { id: 'H', name: 'Hard', color: '#f0f0f0', grip: 0.958, life: 40, warm: 0.78, window: [102, 124], wet: [[0, 1], [0.1, 0.89], [0.2, 0.78], [0.4, 0.64], [0.6, 0.53], [0.8, 0.45], [1, 0.4]] },
    I: { id: 'I', name: 'Intermediate', color: '#22c55e', grip: 0.9, life: 30, warm: 1.2, window: [60, 95], wet: [[0, 0.86], [0.15, 0.87], [0.3, 0.86], [0.5, 0.83], [0.7, 0.75], [0.85, 0.67], [1, 0.6]] },
    W: { id: 'W', name: 'Wet', color: '#3b82f6', grip: 0.82, life: 35, warm: 1.3, window: [45, 85], wet: [[0, 0.76], [0.3, 0.77], [0.55, 0.77], [0.7, 0.76], [0.85, 0.74], [1, 0.71]] },
  };
  APEX.DRY = ['S', 'M', 'H'];

  /* Car development areas (garage). Each level is a measurable change applied in CarModel. */
  APEX.UPGRADES = [
    { id: 'aero', name: 'Aerodynamics', desc: 'Total downforce +1.4%/lvl, drag +0.45%/lvl', cost: 4.0, races: 2 },
    { id: 'fwing', name: 'Front wing', desc: 'Front downforce +2%/lvl — sharper turn-in', cost: 2.2, races: 1 },
    { id: 'rwing', name: 'Rear wing', desc: 'Rear downforce +1.6%/lvl, drag −0.5%/lvl', cost: 2.4, races: 1 },
    { id: 'engine', name: 'Engine performance', desc: 'ICE power +1.1%/lvl, energy recovery +3%/lvl', cost: 5.0, races: 3 },
    { id: 'susp', name: 'Suspension', desc: 'Mechanical grip +0.6%/lvl, kerb stability +8%/lvl', cost: 2.6, races: 2 },
    { id: 'brakes', name: 'Braking', desc: 'Brake force +2%/lvl, lock-up threshold +2%/lvl', cost: 1.8, races: 1 },
    { id: 'chassis', name: 'Chassis', desc: 'Mass −1.5 kg/lvl, yaw response +2%/lvl', cost: 3.2, races: 2 },
    { id: 'cooling', name: 'Cooling', desc: 'Overheating −10%/lvl, failure risk in heat −8%/lvl', cost: 1.6, races: 1 },
    { id: 'tyre', name: 'Tyre management', desc: 'Tyre wear −4%/lvl, temperature control +5%/lvl', cost: 2.0, races: 1 },
    { id: 'rel', name: 'Reliability', desc: 'Mechanical failure chance −12%/lvl', cost: 1.5, races: 1 },
  ];
  APEX.MAX_UPGRADE = 10;

  /* Default car setup (values 1..11 unless noted) */
  APEX.DEFAULT_SETUP = { fwing: 6, rwing: 6, bias: 57, susp: 6, pressure: 5, diff: 6 };
  APEX.SETUP_INFO = {
    fwing: { name: 'Front wing', min: 1, max: 11, lo: 'Less front grip', hi: 'Sharper turn-in, more drag' },
    rwing: { name: 'Rear wing', min: 1, max: 11, lo: 'Top speed, loose rear', hi: 'Stable rear, more drag' },
    bias: { name: 'Brake bias (% front)', min: 50, max: 64, lo: 'Rear locks — unstable', hi: 'Front locks — understeer' },
    susp: { name: 'Suspension stiffness', min: 1, max: 11, lo: 'Kerb-friendly, softer response', hi: 'Sharp response, kerbs hurt' },
    pressure: { name: 'Tyre pressure', min: 1, max: 11, lo: 'More grip, slower warm-up', hi: 'Faster warm-up, more wear' },
    diff: { name: 'Differential (on-throttle)', min: 1, max: 11, lo: 'Rotation, wheelspin risk', hi: 'Traction, exit understeer' },
  };

  APEX.DIFFICULTY = [
    { id: 'rookie', name: 'Rookie', value: 20 },
    { id: 'amateur', name: 'Amateur', value: 42 },
    { id: 'pro', name: 'Pro', value: 65 },
    { id: 'legend', name: 'Legend', value: 85 },
    { id: 'alien', name: 'Alien', value: 100 },
  ];
})();
