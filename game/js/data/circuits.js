/* APEX — circuits and the 2026 calendar.
 * Calendar verified: Bahrain (Sakhir) and Saudi Arabia (Jeddah) were cancelled in March 2026 because
 * of the Middle East conflict; the Bahrain Grand Prix was later re-hosted at Sepang, Malaysia (4 Oct).
 * Sakhir and Jeddah remain playable outside the championship.
 * Layouts: real centrelines from bacinger/f1-circuits (MIT). Laps are scheduled race distances.
 * width = track width (m), type: permanent | street | hybrid, df = downforce need 1..5,
 * abr = tyre abrasiveness 1..5, rain = chance of rain per session, rho = air density factor.
 */
(function () {
  'use strict';
  const APEX = (window.APEX = window.APEX || {});
  const C = (o) => Object.assign({ width: 13.5, type: 'permanent', theme: 'park', night: false, rain: 0.2, temp: 24, df: 3, abr: 3, pit: 80, rho: 1, reverse: false, startShift: 0 }, o);

  APEX.CIRCUITS = [
    C({ id: 'albert_park', grip: 1.035, geo: 'au-1953', name: 'Albert Park Circuit', short: 'Melbourne', gp: 'Australian Grand Prix', country: 'Australia', cc: 'AUS', laps: 58, width: 14, type: 'hybrid', theme: 'park', rain: 0.2, temp: 22, df: 3, abr: 2, desc: 'Fast lakeside parkland circuit with flowing chicanes.' }),
    C({ id: 'shanghai', geo: 'cn-2004', name: 'Shanghai International Circuit', short: 'Shanghai', gp: 'Chinese Grand Prix', country: 'China', cc: 'CHN', laps: 56, width: 15, theme: 'modern', rain: 0.3, temp: 18, df: 3, abr: 3, desc: 'The endless snail-shell Turn 1 and a 1.2 km back straight.' }),
    C({ id: 'suzuka', geo: 'jp-1962', name: 'Suzuka International Racing Course', short: 'Suzuka', gp: 'Japanese Grand Prix', country: 'Japan', cc: 'JPN', laps: 53, width: 12.5, theme: 'forest', rain: 0.35, temp: 18, df: 4, abr: 4, desc: 'Figure-of-eight classic: the Esses, Degner and 130R.' }),
    C({ id: 'bahrain', geo: 'bh-2002', name: 'Bahrain International Circuit', short: 'Sakhir', gp: 'Bahrain Grand Prix', country: 'Bahrain', cc: 'BRN', laps: 57, width: 15, theme: 'desert', night: true, rain: 0.02, temp: 27, df: 3, abr: 5, desc: 'Abrasive desert circuit under floodlights. (Cancelled from the 2026 calendar.)' }),
    C({ id: 'jeddah', grip: 1.02, geo: 'sa-2021', name: 'Jeddah Corniche Circuit', short: 'Jeddah', gp: 'Saudi Arabian Grand Prix', country: 'Saudi Arabia', cc: 'KSA', laps: 50, width: 12.5, type: 'street', theme: 'waterfront', night: true, rain: 0.02, temp: 27, df: 2, abr: 2, desc: 'Fastest street circuit in the world. (Cancelled from the 2026 calendar.)' }),
    C({ id: 'miami', geo: 'us-2022', name: 'Miami International Autodrome', short: 'Miami', gp: 'Miami Grand Prix', country: 'United States', cc: 'USA', laps: 57, width: 13.5, type: 'hybrid', theme: 'tropical', rain: 0.25, temp: 30, df: 3, abr: 2, desc: 'Temporary circuit around Hard Rock Stadium.' }),
    C({ id: 'villeneuve', geo: 'ca-1978', name: 'Circuit Gilles-Villeneuve', short: 'Montréal', gp: 'Canadian Grand Prix', country: 'Canada', cc: 'CAN', laps: 70, width: 12, type: 'hybrid', theme: 'park', rain: 0.3, temp: 20, df: 2, abr: 2, desc: 'Stop-start island circuit — mind the Wall of Champions.' }),
    C({ id: 'monaco', grip: 0.89, geo: 'mc-1929', name: 'Circuit de Monaco', short: 'Monte Carlo', gp: 'Monaco Grand Prix', country: 'Monaco', cc: 'MON', laps: 78, width: 9.5, type: 'street', theme: 'city', rain: 0.15, temp: 23, df: 5, abr: 1, pit: 60, desc: 'The jewel in the crown. No margin for error.' }),
    C({ id: 'catalunya', geo: 'es-1991', name: 'Circuit de Barcelona-Catalunya', short: 'Barcelona', gp: 'Barcelona-Catalunya Grand Prix', country: 'Spain', cc: 'ESP', laps: 66, width: 13, theme: 'modern', rain: 0.1, temp: 25, df: 4, abr: 4, desc: 'The ultimate all-round test of a car.' }),
    C({ id: 'red_bull_ring', geo: 'at-1969', name: 'Red Bull Ring', short: 'Spielberg', gp: 'Austrian Grand Prix', country: 'Austria', cc: 'AUT', laps: 71, width: 13, theme: 'alpine', rain: 0.3, temp: 22, df: 2, abr: 3, desc: 'Short, steep and fast — heavy braking into Turns 3 and 4.' }),
    C({ id: 'silverstone', grip: 1.035, geo: 'gb-1948', name: 'Silverstone Circuit', short: 'Silverstone', gp: 'British Grand Prix', country: 'United Kingdom', cc: 'GBR', laps: 52, width: 15, theme: 'park', rain: 0.35, temp: 20, df: 3, abr: 4, desc: 'Home of British motorsport: Copse, Maggotts and Becketts.' }),
    C({ id: 'spa', geo: 'be-1925', name: 'Circuit de Spa-Francorchamps', short: 'Spa', gp: 'Belgian Grand Prix', country: 'Belgium', cc: 'BEL', laps: 44, width: 13, theme: 'forest', rain: 0.45, temp: 18, df: 2, abr: 3, desc: 'Eau Rouge, Raidillon and unpredictable Ardennes weather.' }),
    C({ id: 'hungaroring', geo: 'hu-1986', name: 'Hungaroring', short: 'Budapest', gp: 'Hungarian Grand Prix', country: 'Hungary', cc: 'HUN', laps: 70, width: 13, theme: 'park', rain: 0.2, temp: 29, df: 5, abr: 3, desc: 'Twisty and dusty — Monaco without the walls.' }),
    C({ id: 'zandvoort', geo: 'nl-1948', name: 'Circuit Zandvoort', short: 'Zandvoort', gp: 'Dutch Grand Prix', country: 'Netherlands', cc: 'NED', laps: 72, width: 12, theme: 'dunes', rain: 0.3, temp: 19, df: 4, abr: 3, pit: 80, desc: 'Banked corners among the North Sea dunes.' }),
    C({ id: 'monza', geo: 'it-1922', name: 'Autodromo Nazionale Monza', short: 'Monza', gp: 'Italian Grand Prix', country: 'Italy', cc: 'ITA', laps: 53, width: 13, theme: 'forest', rain: 0.15, temp: 25, df: 1, abr: 2, desc: 'The Temple of Speed — minimum downforce, maximum slipstream.' }),
    C({ id: 'madring', geo: 'es-2026', name: 'Madring', short: 'Madrid', gp: 'Spanish Grand Prix', country: 'Spain', cc: 'ESP', laps: 57, width: 13.5, type: 'hybrid', theme: 'city', rain: 0.08, temp: 26, df: 3, abr: 2, desc: 'New for 2026: a hybrid street circuit around IFEMA Madrid.' }),
    C({ id: 'baku', geo: 'az-2016', name: 'Baku City Circuit', short: 'Baku', gp: 'Azerbaijan Grand Prix', country: 'Azerbaijan', cc: 'AZE', laps: 51, width: 11, type: 'street', theme: 'city', rain: 0.05, temp: 24, df: 2, abr: 2, desc: 'A 2.2 km flat-out blast and the narrow castle section.' }),
    C({ id: 'sepang', geo: 'my-1999', name: 'Sepang International Circuit', short: 'Sepang', gp: 'Bahrain Grand Prix', gpNote: 'Relocated to Malaysia', country: 'Malaysia', cc: 'MAS', laps: 56, width: 16, theme: 'tropical', rain: 0.5, temp: 33, df: 3, abr: 4, desc: 'Sepang returns to host the relocated 2026 Bahrain Grand Prix.' }),
    C({ id: 'marina_bay', grip: 0.97, geo: 'sg-2008', name: 'Marina Bay Street Circuit', short: 'Singapore', gp: 'Singapore Grand Prix', country: 'Singapore', cc: 'SGP', laps: 62, width: 11, type: 'street', theme: 'city', night: true, rain: 0.3, temp: 30, df: 5, abr: 2, pit: 60, reverse: true, desc: 'The original night race — hot, humid and relentless.' }),
    C({ id: 'americas', grip: 1.02, geo: 'us-2012', name: 'Circuit of the Americas', short: 'Austin', gp: 'United States Grand Prix', country: 'United States', cc: 'USA', laps: 56, width: 15, theme: 'modern', rain: 0.15, temp: 26, df: 3, abr: 3, desc: 'Steep climb to Turn 1 and a Becketts-style sweep.' }),
    C({ id: 'rodriguez', geo: 'mx-1962', name: 'Autódromo Hermanos Rodríguez', short: 'Mexico City', gp: 'Mexico City Grand Prix', country: 'Mexico', cc: 'MEX', laps: 71, width: 13, theme: 'park', rain: 0.15, temp: 22, df: 5, abr: 2, rho: 0.78, desc: '2,200 m altitude: thin air means less drag — and less downforce.' }),
    C({ id: 'interlagos', geo: 'br-1940', name: 'Autódromo José Carlos Pace', short: 'Interlagos', gp: 'São Paulo Grand Prix', country: 'Brazil', cc: 'BRA', laps: 71, width: 13, theme: 'park', rain: 0.4, temp: 24, df: 3, abr: 3, desc: 'Anti-clockwise, undulating and famous for drama.' }),
    C({ id: 'vegas', geo: 'us-2023', name: 'Las Vegas Strip Circuit', short: 'Las Vegas', gp: 'Las Vegas Grand Prix', country: 'United States', cc: 'USA', laps: 50, width: 13, type: 'street', theme: 'city', night: true, rain: 0.03, temp: 12, df: 1, abr: 1, desc: 'Down the Strip at night — cold tyres, huge top speeds.' }),
    C({ id: 'losail', grip: 1.035, geo: 'qa-2004', name: 'Lusail International Circuit', short: 'Lusail', gp: 'Qatar Grand Prix', country: 'Qatar', cc: 'QAT', laps: 57, width: 13, theme: 'desert', night: true, rain: 0.02, temp: 27, df: 4, abr: 5, desc: 'High-speed corners that punish tyres and necks.' }),
    C({ id: 'yas_marina', grip: 1.02, geo: 'ae-2009', name: 'Yas Marina Circuit', short: 'Abu Dhabi', gp: 'Abu Dhabi Grand Prix', country: 'United Arab Emirates', cc: 'UAE', laps: 58, width: 14, theme: 'desert', night: true, rain: 0.02, temp: 26, df: 3, abr: 2, desc: 'Twilight season finale under the Yas Hotel.' }),
  ];

  // Official 2026 calendar as raced (23 rounds)
  APEX.CALENDAR_2026 = [
    ['albert_park', '2026-03-08'], ['shanghai', '2026-03-15', true], ['suzuka', '2026-03-29'], ['miami', '2026-05-03', true],
    ['villeneuve', '2026-05-24', true], ['monaco', '2026-06-07'], ['catalunya', '2026-06-14'], ['red_bull_ring', '2026-06-28'],
    ['silverstone', '2026-07-05', true], ['spa', '2026-07-19'], ['hungaroring', '2026-07-26'], ['zandvoort', '2026-08-23', true],
    ['monza', '2026-09-06'], ['madring', '2026-09-13'], ['baku', '2026-09-26'], ['sepang', '2026-10-04'],
    ['marina_bay', '2026-10-11', true], ['americas', '2026-10-25'], ['rodriguez', '2026-11-01'], ['interlagos', '2026-11-08'],
    ['vegas', '2026-11-22'], ['losail', '2026-11-29'], ['yas_marina', '2026-12-06'],
  ].map(([id, date, sprint], i) => ({ round: i + 1, circuit: id, date, sprint: !!sprint }));

  APEX.circuitById = (id) => APEX.CIRCUITS.find((c) => c.id === id);
  APEX.THEMES = {
    park: { ground: '#2f6b2a', ground2: '#3a7a33', runoff: '#5a5d63', gravel: '#c8b27a', tree: ['#2c5e25', '#3f7d30', '#24521f'], build: ['#8a8f99', '#a3a8b0', '#6e737c'] },
    forest: { ground: '#285f26', ground2: '#2f6d2c', runoff: '#55585e', gravel: '#c2ad78', tree: ['#1f4d1c', '#2a5e24', '#174018'], build: ['#7d828a', '#9096a0'] },
    modern: { ground: '#3b7431', ground2: '#46823a', runoff: '#5c6068', gravel: '#cdb886', tree: ['#36702e', '#2d6128'], build: ['#9aa0aa', '#c0c5cc', '#7b818b'] },
    alpine: { ground: '#3d7a35', ground2: '#4a8a40', runoff: '#5a5d63', gravel: '#c8b27a', tree: ['#1d4a24', '#24592b', '#163d1c'], build: ['#8a8f99', '#b0b5bc'] },
    tropical: { ground: '#2e7a32', ground2: '#3a8a3c', runoff: '#5a5e66', gravel: '#d2bf8a', tree: ['#2f8a3a', '#2a7a33'], palm: true, build: ['#c9ccd1', '#9ea4ad', '#e3e5e8'] },
    desert: { ground: '#c9a86a', ground2: '#d4b67c', runoff: '#6a6c70', gravel: '#e0c690', tree: ['#3f6b2e', '#4f7a35'], palm: true, build: ['#d8cdb8', '#bfb39b', '#e8e0d0'] },
    dunes: { ground: '#7f9a4a', ground2: '#c9b98a', runoff: '#5a5d63', gravel: '#ddc995', tree: ['#55743a', '#6b8a44'], build: ['#9aa0aa', '#c0c5cc'] },
    city: { ground: '#4a4d54', ground2: '#565a62', runoff: '#5e6169', gravel: '#c8b27a', tree: ['#2f6b2a', '#3a7a33'], urban: true, build: ['#8b9099', '#a9aeb6', '#6f747e', '#c4c8ce', '#5d626b'] },
    waterfront: { ground: '#bfa775', ground2: '#cdb586', runoff: '#62656c', gravel: '#e0c690', tree: ['#3f6b2e'], palm: true, urban: true, build: ['#d9dde3', '#aeb4bd', '#8b919b'] },
  };
})();
