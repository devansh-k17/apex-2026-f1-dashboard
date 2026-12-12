/* APEX — 2026 drivers. Numbers, nationalities, teams and birth dates come from the real 2026
 * entry list (APEX dashboard data). Titles and Grand Prix wins are career totals before 2026.
 * Ratings (0-100) are the game's own assessment, informed by real 2026 form:
 *   pace = raw speed, quali = one-lap peak, race = racecraft, aggr = aggression,
 *   cons = consistency (low = more errors), def = defending, tyre = tyre management, wet = wet skill.
 * Helmet colours are stylised approximations, not the drivers' real designs.
 * Drivers flagged `fictional` only appear from the 2027 season onwards (career mode).
 */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const D = (id, first, last, code, number, nat, cc, team, r, titles, wins, helmet, style, bio, extra) =>
    Object.assign({ id, first, last, name: `${first} ${last}`, code, number, nat, cc, team, r, titles, wins, helmet, style, bio }, extra || {});
  const R = (pace, quali, race, aggr, cons, def, tyre, wet) => ({ pace, quali, race, aggr, cons, def, tyre, wet });
  const H = (c1, c2, c3, design) => ({ c1, c2, c3, design });

  APEX.DRIVERS = [
    D('russell', 'George', 'Russell', 'RUS', 63, 'British', 'GBR', 'mercedes', R(92, 94, 86, 72, 86, 85, 83, 86), 0, 5, H('#111318', '#f2f2f2', '#7c3aed', 'stripe'), 'Qualifying specialist', 'Mercedes team leader and one of the fastest over a single lap.'),
    D('antonelli', 'Andrea Kimi', 'Antonelli', 'ANT', 12, 'Italian', 'ITA', 'mercedes', R(93, 92, 88, 78, 88, 84, 85, 86), 0, 0, H('#00d7b6', '#111318', '#ffffff', 'chevron'), 'Fearless prodigy', 'The 2026 breakout star — ruthlessly quick in his second season.'),
    D('leclerc', 'Charles', 'Leclerc', 'LEC', 16, 'Monegasque', 'MON', 'ferrari', R(93, 96, 88, 80, 83, 88, 84, 85), 0, 8, H('#1e3a8a', '#dc0000', '#ffffff', 'stripe'), 'One-lap magician', 'Ferrari favourite with devastating qualifying pace.'),
    D('hamilton', 'Lewis', 'Hamilton', 'HAM', 44, 'British', 'GBR', 'ferrari', R(91, 89, 94, 72, 88, 90, 93, 96), 7, 105, H('#ffd200', '#6d28d9', '#111111', 'split'), 'Tyre whisperer', 'Seven-time world champion and master of the wet.'),
    D('norris', 'Lando', 'Norris', 'NOR', 1, 'British', 'GBR', 'mclaren', R(94, 94, 88, 70, 85, 82, 87, 88), 1, 11, H('#d7ff00', '#111111', '#47c7fc', 'dots'), 'Smooth and precise', 'Reigning 2025 world champion, carrying the No. 1.'),
    D('piastri', 'Oscar', 'Piastri', 'PIA', 81, 'Australian', 'AUS', 'mclaren', R(92, 90, 89, 75, 88, 88, 88, 82), 0, 9, H('#ffffff', '#1d4ed8', '#ff8000', 'ring'), 'Ice-cool racer', 'Unflappable and clinical in wheel-to-wheel combat.'),
    D('max_verstappen', 'Max', 'Verstappen', 'VER', 3, 'Dutch', 'NED', 'red_bull', R(95, 94, 96, 90, 93, 95, 92, 97), 4, 71, H('#1b2443', '#ff6a00', '#ffd200', 'chevron'), 'Relentless attacker', 'Four-time world champion — the benchmark in every condition.'),
    D('hadjar', 'Isack', 'Hadjar', 'HAD', 6, 'French', 'FRA', 'red_bull', R(87, 87, 83, 80, 80, 82, 78, 82), 0, 0, H('#1d4ed8', '#ffffff', '#ef4444', 'split'), 'Raw speed', 'Promoted to Red Bull for 2026 after an impressive rookie year.'),
    D('lawson', 'Liam', 'Lawson', 'LAW', 30, 'New Zealander', 'NZL', 'rb', R(84, 82, 84, 88, 78, 87, 78, 80), 0, 0, H('#111111', '#ffffff', '#22d3ee', 'chevron'), 'Hard-nosed defender', 'Combative racer who never gives a place away easily.'),
    D('arvid_lindblad', 'Arvid', 'Lindblad', 'LIN', 41, 'British', 'GBR', 'rb', R(83, 84, 79, 84, 72, 76, 74, 78), 0, 0, H('#ffffff', '#1534cc', '#f43f5e', 'ring'), 'Rookie talent', 'Red Bull junior making his debut in 2026.'),
    D('gasly', 'Pierre', 'Gasly', 'GAS', 10, 'French', 'FRA', 'alpine', R(85, 86, 85, 74, 84, 84, 82, 86), 0, 1, H('#1e3a8a', '#ffffff', '#ff6fb5', 'stripe'), 'Consistent scorer', 'Experienced Grand Prix winner leading Alpine.'),
    D('colapinto', 'Franco', 'Colapinto', 'COL', 43, 'Argentine', 'ARG', 'alpine', R(81, 79, 81, 82, 74, 78, 77, 76), 0, 0, H('#7dd3fc', '#ffffff', '#facc15', 'dots'), 'Bold overtaker', 'Argentina\'s fan favourite with a flair for late lunges.'),
    D('hulkenberg', 'Nico', 'Hülkenberg', 'HUL', 27, 'German', 'GER', 'audi', R(85, 88, 85, 70, 86, 84, 84, 85), 0, 0, H('#f5f5f5', '#ff2d00', '#111111', 'split'), 'Qualifying veteran', 'Vastly experienced and still lightning over one lap.'),
    D('bortoleto', 'Gabriel', 'Bortoleto', 'BOR', 5, 'Brazilian', 'BRA', 'audi', R(84, 83, 82, 76, 80, 80, 80, 79), 0, 0, H('#16a34a', '#facc15', '#1d4ed8', 'chevron'), 'Rising star', 'Former F2 and F3 champion growing with Audi.'),
    D('ocon', 'Esteban', 'Ocon', 'OCO', 31, 'French', 'FRA', 'haas', R(83, 82, 85, 80, 82, 91, 83, 84), 0, 1, H('#ec4899', '#1d4ed8', '#ffffff', 'ring'), 'Wall-like defender', 'Notoriously difficult to pass.'),
    D('bearman', 'Oliver', 'Bearman', 'BEA', 87, 'British', 'GBR', 'haas', R(85, 84, 82, 88, 74, 80, 78, 79), 0, 0, H('#111111', '#e10600', '#ffffff', 'stripe'), 'Aggressive charger', 'Ferrari junior who attacks everything.'),
    D('albon', 'Alexander', 'Albon', 'ALB', 23, 'Thai', 'THA', 'williams', R(85, 86, 85, 70, 84, 86, 87, 83), 0, 0, H('#ef4444', '#1d4ed8', '#ffffff', 'split'), 'Tyre saver', 'Extracts the maximum from every set of tyres.'),
    D('sainz', 'Carlos', 'Sainz', 'SAI', 55, 'Spanish', 'ESP', 'williams', R(88, 87, 89, 76, 87, 88, 88, 86), 0, 4, H('#dc2626', '#facc15', '#111111', 'chevron'), 'Smooth operator', 'Four-time winner and a strategic thinker.'),
    D('alonso', 'Fernando', 'Alonso', 'ALO', 14, 'Spanish', 'ESP', 'aston_martin', R(88, 86, 96, 85, 90, 96, 94, 92), 2, 32, H('#1d4ed8', '#facc15', '#dc2626', 'stripe'), 'Racecraft master', 'Two-time champion — the cleverest racer on the grid.'),
    D('stroll', 'Lance', 'Stroll', 'STR', 18, 'Canadian', 'CAN', 'aston_martin', R(79, 76, 80, 74, 72, 80, 80, 84), 0, 0, H('#ffffff', '#dc2626', '#111111', 'dots'), 'Wet-weather threat', 'At his best when the rain falls.'),
    D('perez', 'Sergio', 'Pérez', 'PER', 11, 'Mexican', 'MEX', 'cadillac', R(82, 78, 87, 75, 79, 88, 92, 82), 0, 6, H('#16a34a', '#ffffff', '#dc2626', 'ring'), 'Tyre manager', 'Six-time winner leading Cadillac\'s debut season.'),
    D('bottas', 'Valtteri', 'Bottas', 'BOT', 77, 'Finnish', 'FIN', 'cadillac', R(84, 86, 82, 65, 85, 80, 84, 80), 0, 10, H('#ffffff', '#1d4ed8', '#38bdf8', 'split'), 'Steady qualifier', 'Ten-time Grand Prix winner returning to a race seat.'),
    // reserves / free agents (real)
    D('tsunoda', 'Yuki', 'Tsunoda', 'TSU', 22, 'Japanese', 'JPN', null, R(85, 85, 82, 82, 78, 80, 79, 80), 0, 0, H('#ffffff', '#dc2626', '#111111', 'chevron'), 'Fiery and fast', 'Red Bull reserve and proven race-day performer.', { reserve: true }),
    D('ryo_hirakawa', 'Ryo', 'Hirakawa', 'HIR', 50, 'Japanese', 'JPN', null, R(80, 80, 79, 70, 82, 78, 80, 79), 0, 0, H('#ef4444', '#ffffff', '#111111', 'ring'), 'Endurance champion', 'Haas reserve with a world endurance title.', { reserve: true }),
    D('rafael_camara', 'Rafael', 'Câmara', 'CAM', 51, 'Brazilian', 'BRA', null, R(80, 81, 77, 78, 74, 76, 76, 76), 0, 0, H('#facc15', '#16a34a', '#111111', 'stripe'), 'Junior star', 'Highly rated Ferrari junior.', { reserve: true }),
    // fictional F2 graduates (2027+ seasons only)
    D('f_ferraz', 'Mateo', 'Ferraz', 'FRZ', 19, 'Brazilian', 'BRA', null, R(83, 84, 79, 80, 74, 77, 77, 78), 0, 0, H('#22c55e', '#facc15', '#0b0b0f', 'chevron'), 'F2 graduate', 'Fictional: 2026 F2 title contender.', { fictional: true }),
    D('f_brenner', 'Lukas', 'Brenner', 'BRE', 26, 'German', 'GER', null, R(82, 82, 80, 72, 80, 79, 80, 77), 0, 0, H('#111111', '#e5e7eb', '#ef4444', 'split'), 'F2 graduate', 'Fictional: methodical German junior.', { fictional: true }),
    D('f_arata', 'Kenji', 'Arata', 'ARA', 8, 'Japanese', 'JPN', null, R(82, 83, 78, 78, 76, 76, 78, 80), 0, 0, H('#f43f5e', '#ffffff', '#111111', 'ring'), 'F2 graduate', 'Fictional: Super Formula convert.', { fictional: true }),
    D('f_castell', 'Noah', 'Castell', 'CAS', 21, 'French', 'FRA', null, R(81, 80, 81, 80, 76, 80, 79, 78), 0, 0, H('#1d4ed8', '#f4f4f4', '#f59e0b', 'dots'), 'F2 graduate', 'Fictional: aggressive French talent.', { fictional: true }),
    D('f_okafor', 'Daniel', 'Okafor', 'OKA', 37, 'British', 'GBR', null, R(83, 82, 80, 76, 77, 78, 79, 81), 0, 0, H('#a855f7', '#111111', '#22d3ee', 'chevron'), 'F2 graduate', 'Fictional: rapid British junior.', { fictional: true }),
    D('f_vidal', 'Martina', 'Vidal', 'VID', 29, 'Spanish', 'ESP', null, R(82, 83, 79, 74, 79, 78, 80, 79), 0, 0, H('#dc2626', '#facc15', '#f4f4f4', 'stripe'), 'F2 graduate', 'Fictional: F2 race winner from Valencia.', { fictional: true }),
    D('f_lindqvist', 'Elias', 'Lindqvist', 'LDQ', 33, 'Swedish', 'SWE', null, R(81, 81, 80, 70, 81, 79, 81, 82), 0, 0, H('#2563eb', '#facc15', '#ffffff', 'split'), 'F2 graduate', 'Fictional: consistent Scandinavian.', { fictional: true }),
    D('f_reyes', 'Diego', 'Reyes', 'REY', 45, 'Mexican', 'MEX', null, R(80, 79, 80, 82, 75, 78, 79, 77), 0, 0, H('#16a34a', '#ffffff', '#dc2626', 'chevron'), 'F2 graduate', 'Fictional: fearless Mexican racer.', { fictional: true }),
  ];

  // add real dates of birth from the 2026 record
  APEX.DRIVERS.forEach((d) => {
    const real = APEX.REAL2026 && APEX.REAL2026.drivers[d.id];
    if (real && real.dob) d.dob = real.dob;
  });
  const fictionalDob = { f_ferraz: '2006-03-14', f_brenner: '2005-11-02', f_arata: '2005-06-21', f_castell: '2006-01-30', f_okafor: '2005-09-09', f_vidal: '2006-05-05', f_lindqvist: '2005-02-17', f_reyes: '2006-07-12' };
  APEX.DRIVERS.forEach((d) => { if (!d.dob && fictionalDob[d.id]) d.dob = fictionalDob[d.id]; });

  APEX.driverById = (id) => APEX.DRIVERS.find((d) => d.id === id);
  APEX.driverOverall = (r) => Math.round(r.pace * 0.34 + r.quali * 0.12 + r.race * 0.2 + r.cons * 0.12 + r.def * 0.08 + r.tyre * 0.08 + r.wet * 0.06);
  APEX.ageOn = (dob, year) => (dob ? year - parseInt(dob.slice(0, 4), 10) : 25);

  APEX.NATIONS = [
    ['British', 'GBR'], ['Italian', 'ITA'], ['Monegasque', 'MON'], ['Dutch', 'NED'], ['French', 'FRA'], ['Australian', 'AUS'],
    ['New Zealander', 'NZL'], ['Argentine', 'ARG'], ['German', 'GER'], ['Brazilian', 'BRA'], ['Thai', 'THA'], ['Spanish', 'ESP'],
    ['Canadian', 'CAN'], ['Mexican', 'MEX'], ['Finnish', 'FIN'], ['Japanese', 'JPN'], ['American', 'USA'], ['Indian', 'IND'],
    ['Chinese', 'CHN'], ['Belgian', 'BEL'], ['Austrian', 'AUT'], ['Swiss', 'SUI'], ['Danish', 'DEN'], ['Swedish', 'SWE'],
    ['Polish', 'POL'], ['Portuguese', 'POR'], ['Irish', 'IRL'], ['South African', 'RSA'], ['Emirati', 'UAE'], ['Saudi', 'KSA'],
    ['Malaysian', 'MAS'], ['Singaporean', 'SGP'], ['Korean', 'KOR'], ['Indonesian', 'INA'], ['Colombian', 'COL'], ['Chilean', 'CHI'],
    ['Norwegian', 'NOR'], ['Czech', 'CZE'], ['Hungarian', 'HUN'], ['Estonian', 'EST'], ['Nigerian', 'NGR'], ['Egyptian', 'EGY'],
  ];
})();
