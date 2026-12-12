/* APEX — the eleven 2026 Formula 1 constructors.
 * Line-ups verified against the 2026 entry list (season-data.json from the APEX dashboard).
 * Team names are given without title sponsors. Liveries are original approximations drawn by the
 * game — they are not official artwork and carry no sponsor logos.
 * perf: 0-100 ratings that drive the car physics (aero = downforce, power = ICE + ERS,
 * mech = mechanical grip, eff = drag efficiency, rel = reliability, pit = crew speed).
 * Ratings are derived from the real 2026 order (constructors' table and average qualifying).
 */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});

  APEX.TEAMS = [
    {
      id: 'mercedes', name: 'Mercedes', full: 'Mercedes-AMG F1 Team', code: 'MER', chassis: 'W17', engine: 'Mercedes',
      base: 'Brackley, United Kingdom', principal: 'Toto Wolff', colour: '#27f4d2', founded: 1954,
      perf: { aero: 96, power: 97, mech: 94, eff: 94, rel: 92, pit: 90 },
      prestige: 95, devBudget: 62, tier: 1, drivers: ['russell', 'antonelli'],
      livery: { pattern: 'mercedes', base: '#c3c7cc', second: '#101214', accent: '#00d7b6', wing: '#101214', wingText: '#c3c7cc', halo: '#101214', num: '#ffffff', nose: '#101214' },
      shape: { podW: 0.64, podFront: 0.72, podRear: -1.35, inlet: 'slot', noseW: 0.15, fin: true, wingTips: 'square' },
    },
    {
      id: 'ferrari', name: 'Ferrari', full: 'Scuderia Ferrari', code: 'FER', chassis: 'SF-26', engine: 'Ferrari',
      base: 'Maranello, Italy', principal: 'Frédéric Vasseur', colour: '#e8002d', founded: 1950,
      perf: { aero: 92, power: 93, mech: 92, eff: 90, rel: 90, pit: 92 },
      prestige: 99, devBudget: 62, tier: 1, drivers: ['leclerc', 'hamilton'],
      livery: { pattern: 'ferrari', base: '#dc0000', second: '#ffffff', accent: '#111111', wing: '#dc0000', wingText: '#ffffff', halo: '#dc0000', num: '#ffffff', nose: '#dc0000' },
      shape: { podW: 0.66, podFront: 0.78, podRear: -1.25, inlet: 'wide', noseW: 0.17, fin: true, wingTips: 'round' },
    },
    {
      id: 'mclaren', name: 'McLaren', full: 'McLaren F1 Team', code: 'MCL', chassis: 'MCL40', engine: 'Mercedes',
      base: 'Woking, United Kingdom', principal: 'Andrea Stella', colour: '#ff8000', founded: 1966,
      perf: { aero: 92, power: 96, mech: 92, eff: 91, rel: 88, pit: 94 },
      prestige: 94, devBudget: 62, tier: 1, drivers: ['norris', 'piastri'],
      livery: { pattern: 'mclaren', base: '#ff8000', second: '#1e1f24', accent: '#47c7fc', wing: '#1e1f24', wingText: '#ff8000', halo: '#ff8000', num: '#1e1f24', nose: '#ff8000' },
      shape: { podW: 0.65, podFront: 0.7, podRear: -1.4, inlet: 'oval', noseW: 0.14, fin: true, wingTips: 'square' },
    },
    {
      id: 'red_bull', name: 'Red Bull', full: 'Red Bull Racing', code: 'RBR', chassis: 'RB22', engine: 'Red Bull Ford',
      base: 'Milton Keynes, United Kingdom', principal: 'Laurent Mekies', colour: '#3671c6', founded: 2005,
      perf: { aero: 91, power: 89, mech: 91, eff: 91, rel: 84, pit: 95 },
      prestige: 94, devBudget: 62, tier: 1, drivers: ['max_verstappen', 'hadjar'],
      livery: { pattern: 'redbull', base: '#1b2443', second: '#e0002a', accent: '#ffcc00', wing: '#1b2443', wingText: '#ffffff', halo: '#1b2443', num: '#ffffff', nose: '#ffcc00' },
      shape: { podW: 0.67, podFront: 0.8, podRear: -1.2, inlet: 'wide', noseW: 0.16, fin: true, wingTips: 'square' },
    },
    {
      id: 'rb', name: 'Racing Bulls', full: 'Racing Bulls', code: 'RCB', chassis: 'VCARB 03', engine: 'Red Bull Ford',
      base: 'Faenza, Italy', principal: 'Alan Permane', colour: '#6692ff', founded: 1985,
      perf: { aero: 85, power: 90, mech: 84, eff: 85, rel: 85, pit: 87 },
      prestige: 70, devBudget: 46, tier: 3, drivers: ['lawson', 'arvid_lindblad'],
      livery: { pattern: 'rb', base: '#f4f5f7', second: '#1534cc', accent: '#e4002b', wing: '#1534cc', wingText: '#ffffff', halo: '#f4f5f7', num: '#1534cc', nose: '#f4f5f7' },
      shape: { podW: 0.66, podFront: 0.78, podRear: -1.2, inlet: 'wide', noseW: 0.16, fin: true, wingTips: 'square' },
    },
    {
      id: 'alpine', name: 'Alpine', full: 'Alpine F1 Team', code: 'ALP', chassis: 'A526', engine: 'Mercedes',
      base: 'Enstone, United Kingdom', principal: 'Flavio Briatore', colour: '#00a1e8', founded: 1981,
      perf: { aero: 81, power: 96, mech: 82, eff: 84, rel: 87, pit: 84 },
      prestige: 72, devBudget: 48, tier: 3, drivers: ['gasly', 'colapinto'],
      livery: { pattern: 'alpine', base: '#0b5bd3', second: '#ff6fb5', accent: '#0a1a3a', wing: '#0a1a3a', wingText: '#ff6fb5', halo: '#0b5bd3', num: '#ffffff', nose: '#ff6fb5' },
      shape: { podW: 0.63, podFront: 0.74, podRear: -1.3, inlet: 'slot', noseW: 0.15, fin: true, wingTips: 'round' },
    },
    {
      id: 'audi', name: 'Audi', full: 'Audi F1 Team', code: 'AUD', chassis: 'R26', engine: 'Audi',
      base: 'Hinwil, Switzerland', principal: 'Jonathan Wheatley', colour: '#ff2d00', founded: 2026,
      perf: { aero: 83, power: 85, mech: 82, eff: 82, rel: 84, pit: 83 },
      prestige: 78, devBudget: 52, tier: 3, drivers: ['hulkenberg', 'bortoleto'],
      livery: { pattern: 'audi', base: '#9ea3a8', second: '#121212', accent: '#ff2d00', wing: '#121212', wingText: '#ff2d00', halo: '#121212', num: '#ffffff', nose: '#9ea3a8' },
      shape: { podW: 0.64, podFront: 0.76, podRear: -1.3, inlet: 'slot', noseW: 0.15, fin: true, wingTips: 'square' },
    },
    {
      id: 'haas', name: 'Haas', full: 'Haas F1 Team', code: 'HAA', chassis: 'VF-26', engine: 'Ferrari',
      base: 'Kannapolis, United States', principal: 'Ayao Komatsu', colour: '#dee1e2', founded: 2016,
      perf: { aero: 78, power: 92, mech: 80, eff: 81, rel: 86, pit: 84 },
      prestige: 62, devBudget: 40, tier: 4, drivers: ['ocon', 'bearman'],
      livery: { pattern: 'haas', base: '#f2f2f2', second: '#141414', accent: '#e10600', wing: '#141414', wingText: '#ffffff', halo: '#f2f2f2', num: '#141414', nose: '#f2f2f2' },
      shape: { podW: 0.66, podFront: 0.8, podRear: -1.2, inlet: 'wide', noseW: 0.17, fin: true, wingTips: 'square' },
    },
    {
      id: 'williams', name: 'Williams', full: 'Williams Racing', code: 'WIL', chassis: 'FW48', engine: 'Mercedes',
      base: 'Grove, United Kingdom', principal: 'James Vowles', colour: '#1868db', founded: 1977,
      perf: { aero: 75, power: 96, mech: 78, eff: 80, rel: 85, pit: 82 },
      prestige: 76, devBudget: 46, tier: 4, drivers: ['albon', 'sainz'],
      livery: { pattern: 'williams', base: '#0a2a5e', second: '#1868db', accent: '#ffffff', wing: '#0a2a5e', wingText: '#ffffff', halo: '#0a2a5e', num: '#ffffff', nose: '#1868db' },
      shape: { podW: 0.65, podFront: 0.76, podRear: -1.3, inlet: 'oval', noseW: 0.15, fin: true, wingTips: 'round' },
    },
    {
      id: 'aston_martin', name: 'Aston Martin', full: 'Aston Martin F1 Team', code: 'AMR', chassis: 'AMR26', engine: 'Honda',
      base: 'Silverstone, United Kingdom', principal: 'Adrian Newey', colour: '#229971', founded: 2021,
      perf: { aero: 81, power: 76, mech: 79, eff: 80, rel: 70, pit: 85 },
      prestige: 82, devBudget: 58, tier: 4, drivers: ['alonso', 'stroll'],
      livery: { pattern: 'aston', base: '#0d4f3c', second: '#cedc00', accent: '#0a0a0a', wing: '#0a0a0a', wingText: '#cedc00', halo: '#0d4f3c', num: '#ffffff', nose: '#0d4f3c' },
      shape: { podW: 0.62, podFront: 0.7, podRear: -1.45, inlet: 'slot', noseW: 0.14, fin: true, wingTips: 'round' },
    },
    {
      id: 'cadillac', name: 'Cadillac', full: 'Cadillac F1 Team', code: 'CAD', chassis: 'MAC-26', engine: 'Ferrari',
      base: 'Fishers, United States', principal: 'Graeme Lowdon', colour: '#aaaaad', founded: 2026,
      perf: { aero: 72, power: 90, mech: 76, eff: 77, rel: 80, pit: 80 },
      prestige: 60, devBudget: 44, tier: 5, drivers: ['perez', 'bottas'],
      livery: { pattern: 'cadillac', base: '#0d0d0f', second: '#f4f4f4', accent: '#b8a46a', wing: '#0d0d0f', wingText: '#f4f4f4', halo: '#0d0d0f', num: '#f4f4f4', nose: '#f4f4f4' },
      shape: { podW: 0.66, podFront: 0.8, podRear: -1.2, inlet: 'wide', noseW: 0.17, fin: true, wingTips: 'square' },
    },
  ];

  // garage order along the pit lane follows the 2025 constructors' result, newcomers last
  APEX.PIT_ORDER = ['mclaren', 'mercedes', 'red_bull', 'ferrari', 'williams', 'rb', 'aston_martin', 'haas', 'audi', 'alpine', 'cadillac'];

  APEX.teamById = (id) => APEX.TEAMS.find((t) => t.id === id);
  /** single overall rating 0..100 */
  APEX.teamRating = (perf) => perf.aero * 0.45 + perf.power * 0.3 + perf.mech * 0.15 + perf.eff * 0.1;

  /* Expectations by tier: what each team wants from a driver */
  APEX.TEAM_EXPECT = {
    1: { label: 'Fight for wins and the title', avgPos: 4, champPos: 3 },
    2: { label: 'Regular podiums', avgPos: 6, champPos: 6 },
    3: { label: 'Regular points finishes', avgPos: 10, champPos: 11 },
    4: { label: 'Occasional points', avgPos: 13, champPos: 15 },
    5: { label: 'Beat the other backmarkers, develop the car', avgPos: 16, champPos: 19 },
  };
})();
