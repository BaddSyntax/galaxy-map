// (user 2026-12-06) galaxy/index.html: a standalone view of the whole galaxy as the "Milky Way" wheel diagram draws it - the core, the
// radiation and storm zones, 24 sectors in 8 octants with a void more than eight hexes thick between octants - on one hex grid, with
// the Alpha Octant (the F&E map, owners in Y168) and the Omega Octant (the Omega map circa Y162) placed in it. Every other hex is blank.
// Nothing else in the game uses this page. Zoom / pan; the pointer shows the galaxy x / y of the hex under it.
//
// Layout: flat-top hexes of radius 27.5 map units (half the campaign maps' 55), even columns half a row lower (as maps/fe/meta.json).
// The galaxy is GALAXY_RADIUS rows of hexes in radius around hex (CENTRE_COL, CENTRE_ROW); rings as the diagram: core to 17 %, radiation
// zone to 52 %, storm zone to 66 %, the sectors beyond. Octant boundaries every 45 degrees from straight down (Alpha / Omega); a void band
// 10-15 hexes wide, irregular (voidCentre / zoneAt), runs along each boundary from the storm zone to the rim. Angles: degrees clockwise from east (y down).
// (user: "I do not want to see 2 squares on a round map") the two maps are bent into their octants: a map's columns run round the ring
// and its rows outward (row 1 toward the core, its last row RIM_INSET rows inside the rim), each hex warped with its corners
// (bentPoint); the blank galaxy hexes under a map are left out. Hex order, neighbours and borders are the map's own.
//
// How this file is laid out (top to bottom):
//   settings          sizes, zone shares, sector / octant names, the two maps, colours, the Proper Distance switch
//   geometry          centreOf / key (the hex grid), zoneAt (which zone a point is in), the zone edges (edgeRows and its tables),
//                     the void bands (voidCentre) and setUpLayout (where the maps, zones and voids go)
//   the hexes         buildGalaxy and zoneShade (the galaxy's cells and their colours), the zones' hex outlines (traceZonePaths)
//   the bent maps     shapeMap / bentPoint / unbent / placeMap (each map warped into its octant)
//   view              resize / fit (the canvas and the zoom / pan state)
//   drawing           the overview picture, the sky (nebula and stars), paintCells, draw, the rim / sector lines and the labels
//   pointer           cellAt / galaxyHexAt / describe (the hover read-out) and the mouse / keyboard / button handlers
//   start             loads the data and builds everything in order
// Units: "map units" are the canvas drawing units (a hex is HEX_RADIUS = 27.5 of them from centre to corner); "rows" are hex steps
// (one hex centre to the next, ROW_SPACING map units); a galaxy hex is 500 light-years at the Milky Way's 100,000 light-years across.
import { startEffects } from './galaxyEffects.js';   // (user 2026-12-06) the animated storm / radiation / core layer
// Self-contained (user: "put all those files in its own folder, so it can easily be copy/pasted so others can host it"): this folder holds
// the page, its two scripts and data/ (alpha.json, omega.json, colors.json - written by the game's tools/galaxy/export_galaxy_map.mjs).
let empireColours = {};
/** An empire's territory colour (data/colors.json, the campaign maps' colours); grey for an empire it does not list. */
const empireColor = (empire) => empireColours[empire] || '#8899aa';

const HEX_RADIUS = 27.5;
const COL_SPACING = 1.5 * HEX_RADIUS;
const ROW_SPACING = Math.sqrt(3) * HEX_RADIUS;
const MARGIN = 80;
const COLUMNS = 236, ROWS = 206, CENTRE_COL = 118, CENTRE_ROW = 103;
const GALAXY_RADIUS = 100;                 // in rows (one hex centre to the next)
const RIM_INSET = 1.2;                     // a bent map's last row: this many rows inside the rim
const CORE = 0.17, RADIATION = 0.52, STORM = 0.66;   // shares of the radius, as the wheel diagram
const OCTANT_START = 90;                   // the Alpha / Omega boundary: straight down
const SECTORS = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta', 'Iota', 'Kappa', 'Lambda', 'Mu', 'Nu', 'Xi', 'Omicron', 'Pi',
  'Rho', 'Sigma', 'Tau', 'Upsilon', 'Phi', 'Chi', 'Psi', 'Omega'];   // 15 degrees each, clockwise from OCTANT_START
// the regions the diagram names, by sector
const SECTOR_REGIONS = { Zeta: 'Sargasso Storm Sector', Eta: 'Sargasso Storm Sector', Theta: 'Sargasso Storm Sector', Kappa: 'Xorkaelian Slave Sector',
  Lambda: 'Xorkaelian Slave Sector', Mu: 'Xorkaelian Home Sector', Nu: 'Xorkaelian Slave Sector', Xi: 'Xorkaelian Slave Sector', Omicron: 'Xorkaelian Slave Sector',
  Rho: 'Sigma Sector', Sigma: 'Sigma Sector', Tau: 'Sigma Sector', Phi: 'Zosman Marauders' };
const OCTANT_NAMES = ['Alpha Octant', 'Delta Octant', 'Eta Octant', 'Kappa Octant', 'Nu Octant', 'Pi Octant', 'Tau Octant', 'Omega Octant'];
const MAPS = [
  { key: 'alpha', label: 'Alpha Octant', year: 'Y168', url: './data/alpha.json', centreAngle: 112.5, ownerOf: (hex) => hex.owner168 || hex.empire || null },
  { key: 'omega', label: 'Omega Octant', year: 'Y162', url: './data/omega.json', centreAngle: 67.5, ownerOf: (hex) => hex.empire || null },
];
const ZONE_FILL = { core: '#4d3714', radiation: '#3f1340', storm: '#45290f' };   // solid rings (no hexes drawn there)
const STAR_TINTS = ['#ffffff', '#cfe0ff', '#9fc4ff', '#fff1c8', '#ffd08a', '#ff9a6a'];   // as render/feMapArt.js
const MAP_ZONE_FILL = { 'The Void': '#000000', 'Galactic Rim': '#070a12', Wasteland: '#1b1510' };
const NEUTRAL_FILL = '#55627a';
const UNCLAIMED_FILL = '#1a2438';
const FONT = "'Bahnschrift', 'Segoe UI', sans-serif";

const canvas = document.getElementById('galaxy');
const context = canvas.getContext('2d');
const tip = document.getElementById('tip');
const status = document.getElementById('status');

/** The centre of galaxy hex (col, row) in map units: flat-top hexes, even columns half a row lower. */
const centreOf = (col, row) => ({ x: MARGIN + (col - 1) * COL_SPACING, y: MARGIN + (row - 1) * ROW_SPACING + (col % 2 === 0 ? ROW_SPACING / 2 : 0) });
const GALAXY_CENTRE = centreOf(CENTRE_COL, CENTRE_ROW);
const WORLD_WIDTH = MARGIN * 2 + (COLUMNS - 1) * COL_SPACING;
const WORLD_HEIGHT = MARGIN * 2 + ROWS * ROW_SPACING;
/** One number for a (col, row) pair, used as a Map key for hexes. */
const key = (col, row) => col * 1000 + row;

/** The galaxy zone of a hex centre: core / radiation / storm / void / sector / outside, its distance (rows) and angle (degrees). */
function zoneAt(x, y) {
  const dx = x - GALAXY_CENTRE.x, dy = y - GALAXY_CENTRE.y;
  const distance = Math.hypot(dx, dy) / ROW_SPACING;
  const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
  if (distance > GALAXY_RADIUS) return { zone: 'outside', distance, angle };
  const theta = (angle * Math.PI) / 180;
  if (distance <= edgeRows('core', theta)) return { zone: 'core', distance, angle };
  if (distance <= edgeRows('radiation', theta)) return { zone: 'radiation', distance, angle };
  if (distance <= edgeRows('storm', theta)) return { zone: 'storm', distance, angle };
  for (const band of voidBands) {
    if (band.gap) { if (angle >= band.from && angle <= band.to) return { zone: 'void', distance, angle }; continue; }
    if (band.anchor !== undefined) {   // west of Alpha: the edge facing Alpha ALPHA_WEST_OPEN hexes out all along (a little rough), 10-15 wide
      const out = angularGap(angle, band.anchor) * distance - ALPHA_WEST_OPEN;   // hexes beyond the open strip
      const width = 10 + 5 * smoothNoise(distance * 0.11 + 29) + 1.4 * (smoothNoise(distance * 0.6 + 3) - 0.35);
      const near = 0.8 * hash01(Math.round(x), Math.round(y)) - 0.4;
      if (out >= near && out <= width) return { zone: 'void', distance, angle };
      continue;
    }
    // (user: "anywhere between 10-15 hexes in width, irregular shaped ... a little off a few hexes to either side") the band's centre line
    // drifts sideways along its length, its width wanders between 10 and 15 hexes, and each edge is roughened hex by hex
    const across = angularGap(angle, voidCentre(band, distance)) * distance;   // hexes from the centre line, round the ring
    const half = 5 + 2.5 * smoothNoise(distance * 0.11 + band.index * 29);
    const rough = 0.9 * hash01(Math.round(x), Math.round(y)) - 0.45 + 1.4 * (smoothNoise(distance * 0.6 + band.index * 7 + (across > 0 ? 3 : 0)) - 0.35);
    if (Math.abs(across) <= half + rough) return { zone: 'void', distance, angle };
  }
  return { zone: 'sector', distance, angle };
}
/** Deterministic 0..1 noise: per point (hash01) and smooth along a line (smoothNoise). */
function hash01(x, y) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
/** Smooth 1-D noise 0..1: random values at whole numbers, eased between them (the voids' drift and width). */
function smoothNoise(t) { const i = Math.floor(t), f = t - i, s = f * f * (3 - 2 * f); return hash01(i, 7) * (1 - s) + hash01(i + 1, 7) * s; }
/** A seeded random number generator (0..1): the same seed gives the same sequence, so the sky and edges are the same every load. */
function seededRandom(seed) { let state = seed >>> 0 || 1; return () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; }; }
// (user: "jagged them up like +/- 5 hexes" -> +/- 3) each zone edge wanders in and out by up to
// EDGE_WANDER hexes round the ring: a seeded sum of waves (2 to 18 round the circle), the same every load; the zones are filled hex by
// hex, so the edge steps along the grid
const EDGE_WANDER = 3;
const EDGE_SHARES = { core: CORE, radiation: RADIATION, storm: STORM };   // the zones' sizes (setUpLayout scales them for Proper Distance)
const EDGE_WAVES = Object.fromEntries(Object.keys(EDGE_SHARES).map((name, index) => {
  const random = seededRandom(9100 + index * 77);
  const waves = [];
  for (let k = 2; k <= 18; k++) waves.push({ k, amp: Math.pow(k, -0.8) * (0.4 + random()), phase: random() * Math.PI * 2 });
  let peak = 0;
  for (let step = 0; step < 720; step++) { const a = (step / 720) * Math.PI * 2; peak = Math.max(peak, Math.abs(waves.reduce((sum, wave) => sum + wave.amp * Math.sin(wave.k * a + wave.phase), 0))); }
  return [name, { waves, peak }];
}));
/** Each zone's edge as a table of radii round the circle (EDGE_STEPS samples); the core's wander is scaled to its smaller size. */
const EDGE_STEPS = 2048;   // each edge is looked up from a table (the effects ask thousands of times a frame)
let EDGE_TABLES = null;
/** Fills EDGE_TABLES: each zone edge's radius sampled EDGE_STEPS times round the circle (called once the zones' sizes are known). */
function buildEdgeTables() { EDGE_TABLES = Object.fromEntries(Object.keys(EDGE_SHARES).map((name) => {
  const { waves, peak } = EDGE_WAVES[name];
  const wander = name === 'core' ? EDGE_WANDER * 0.6 : EDGE_WANDER;
  const table = new Float32Array(EDGE_STEPS + 1);
  for (let step = 0; step <= EDGE_STEPS; step++) {
    const theta = (step / EDGE_STEPS) * Math.PI * 2;
    table[step] = GALAXY_RADIUS * EDGE_SHARES[name] + (wander * waves.reduce((sum, wave) => sum + wave.amp * Math.sin(wave.k * theta + wave.phase), 0)) / peak;
  }
  return [name, table];
})); }
/** A zone's outer edge at angle theta (radians), in rows from the centre: looked up in its table, interpolated between samples. */
function edgeRows(name, theta) {
  const table = EDGE_TABLES[name];
  let position = (theta / (Math.PI * 2)) * EDGE_STEPS;
  position = ((position % EDGE_STEPS) + EDGE_STEPS) % EDGE_STEPS;
  const index = Math.floor(position), share = position - index;
  return table[index] + (table[index + 1] - table[index]) * share;
}
/** Signed angle a - b in radians, wrapped to (-pi, pi]. */
function angularGap(a, b) { let delta = ((a - b) * Math.PI) / 180; while (delta > Math.PI) delta -= Math.PI * 2; while (delta <= -Math.PI) delta += Math.PI * 2; return delta; }
/** A void band's centre line (degrees) at `distance` rows: its octant line, shifted a few hexes, drifting up to about 4.5 hexes either way. */
function voidCentre(band, distance) {
  const drift = band.shift + 3.5 * (2 * smoothNoise(distance * 0.09 + band.index * 13) - 1) + 1.2 * (2 * smoothNoise(distance * 0.3 + band.index * 5) - 1);
  return band.base + ((drift / Math.max(distance, 1)) * 180) / Math.PI;
}
/** The 8 void bands (setUpLayout): the one between Alpha and Omega fills the gap between the two maps exactly (no blank hex on Alpha's
 * east side); the others follow their octant line with a seeded shift. */
let voidBands = [];
/** Radians to degrees. */
const degrees = (radians) => (radians * 180) / Math.PI;
/**
 * (user: "the alpha map should have like 6 hexes on its left side before void, but none on its right side") the maps' angles and the
 * void bands: Alpha's east edge and Omega's west edge (its printed Void column) sit GAP_BAND / 2 hexes either side of the Alpha / Omega
 * line, the band between them is void; the next band west of Alpha has its edge ALPHA_WEST_OPEN hexes from Alpha's west edge.
 */
const GAP_BAND = 6.8, ALPHA_WEST_OPEN = 6;
// Proper Distance (?layout=proper): Earth 26,700 light-years from the core at 500 light-years a hex (this galaxy = a Milky Way 100,000
// light-years across)
const PROPER_DISTANCE = new URLSearchParams(location.search).get('layout') === 'proper';
const LIGHT_YEARS_PER_HEX = 500;
const EARTH_HEX = '2908';                 // Sol, the Federation capital, on the F&E map
const EARTH_ROWS = 26700 / LIGHT_YEARS_PER_HEX;
const ZONE_CLEARANCE = 2.5;
/**
 * Works out where everything goes once both maps are loaded and shaped: (Proper Distance) moves the maps in and shrinks the zones, builds
 * the zone edge tables, sets Alpha's and Omega's angles so the void between them fills the gap exactly, and makes the 8 void bands.
 */
function setUpLayout() {
  const [alpha, omega] = MAPS;
  if (PROPER_DISTANCE) {
    // (user: "an alternate version ... that has Earth at the right place, and maybe just scale back the radiation/storm/core zones so it
    // fits") both maps move in together (their galactic-barrier edges level) until Earth (Alpha hex EARTH_HEX) is EARTH_ROWS from the
    // core; the core, radiation and storm zones shrink in proportion so the storm zone ends ZONE_CLEARANCE hexes inside the nearer map
    const earth = localOf(Number(EARTH_HEX.slice(0, 2)), Number(EARTH_HEX.slice(2)));
    const shift = alpha.rim - (alpha.vMax - earth.v) - EARTH_ROWS;
    for (const map of MAPS) { map.rim -= shift; map.middle -= shift; }
    const innermost = Math.min(...MAPS.map((map) => map.rim - map.vMax));
    const scale = (innermost - ZONE_CLEARANCE) / (GALAXY_RADIUS * STORM);
    EDGE_SHARES.core = CORE * scale; EDGE_SHARES.radiation = RADIATION * scale; EDGE_SHARES.storm = STORM * scale;
  }
  buildEdgeTables();
  // half a bent map's width, as an angle in degrees (measured on its middle row)
  const halfWidth = (map) => degrees(map.uMax / 2 / map.middle);
  alpha.centreAngle = OCTANT_START + degrees(GAP_BAND / 2 / alpha.middle) + halfWidth(alpha);
  omega.centreAngle = OCTANT_START - degrees(GAP_BAND / 2 / omega.middle) - halfWidth(omega);
  for (const map of MAPS) map.theta = (map.centreAngle * Math.PI) / 180;
  const alphaEast = alpha.centreAngle - halfWidth(alpha), alphaWest = alpha.centreAngle + halfWidth(alpha);
  const omegaWest = omega.centreAngle + halfWidth(omega);
  voidBands = [];
  for (let index = 0; index < 8; index++) {
    const base = OCTANT_START + 45 * index;
    if (index === 0) { voidBands.push({ index, gap: true, from: omegaWest - 0.6, to: alphaEast + 0.6, base }); continue; }
    if (index === 1) { voidBands.push({ index, anchor: alphaWest, base }); continue; }   // west of Alpha (zoneAt: anchored on Alpha's west edge)
    voidBands.push({ index, base, shift: (hash01(index, 3) - 0.5) * 6 });   // a few hexes off the octant line
  }
}
/** The name of the 15-degree sector an angle (degrees) falls in. */
const sectorOf = (angle) => SECTORS[Math.floor((((angle - OCTANT_START) % 360) + 360) % 360 / 15)];
/** The name of the 45-degree octant an angle (degrees) falls in. */
const octantOf = (angle) => OCTANT_NAMES[Math.floor((((angle - OCTANT_START) % 360) + 360) % 360 / 45)];

// ------------------------------------------------------------------ the hexes
const cells = new Map();   // key -> { col, row, x, y, zone, distance, angle, map?, local?, owner?, fill }
/** Makes a cell for every galaxy hex inside the rim: its zone, its fill colour (zoneShade; voids black) and its distance / angle. */
function buildGalaxy() {
  for (let col = 1; col <= COLUMNS; col++) {
    for (let row = 1; row <= ROWS; row++) {
      const { x, y } = centreOf(col, row);
      const where = zoneAt(x, y);
      if (where.zone === 'outside') continue;
      // the core / radiation / storm: filled hexes with no grid lines (a solid zone with a hex-stepped edge), blending into the next
      // zone over its last hexes (zoneShade); the voids black
      const shade = where.zone === 'void' ? { fill: '#000000', alpha: 1 } : zoneShade(where);
      cells.set(key(col, row), { col, row, x, y, ...where, fill: shade.fill, alpha: shade.alpha });
    }
  }
}

/**
 * (user: "All the zones need a bit of transition between each other too, so it isn't a hard cutoff") a hex within BLEND hexes of a zone
 * edge takes some of the colour on the other side (half and half at the edge); past the storm zone's outer edge the storm colour fades
 * out over the open space. Returns { fill, alpha }.
 */
const BLEND = 3;
/** A galaxy hex's fill { fill, alpha }: its zone's colour, mixed toward the next zone's within BLEND hexes of an edge (see above). */
function zoneShade(where) {
  const theta = (where.angle * Math.PI) / 180, distance = where.distance;
  const edges = { core: edgeRows('core', theta), radiation: edgeRows('radiation', theta), storm: edgeRows('storm', theta) };
  // how much of the colour across `edge` this hex takes: 0.5 right at the edge, 0 at BLEND hexes or more
  const towards = (edge) => Math.max(0, 0.5 - Math.abs(distance - edge) / (2 * BLEND));   // 0.5 at the edge, 0 at BLEND away
  if (where.zone === 'core') return { fill: mixColour(ZONE_FILL.core, ZONE_FILL.radiation, towards(edges.core)), alpha: 1 };
  if (where.zone === 'radiation') {
    const inner = towards(edges.core), outer = towards(edges.radiation);
    return { fill: inner > outer ? mixColour(ZONE_FILL.radiation, ZONE_FILL.core, inner) : mixColour(ZONE_FILL.radiation, ZONE_FILL.storm, outer), alpha: 1 };
  }
  if (where.zone === 'storm') {
    const inner = towards(edges.radiation), outer = towards(edges.storm);
    return { fill: mixColour(ZONE_FILL.storm, ZONE_FILL.radiation, inner), alpha: 1 - outer * 1.1 };
  }
  // open space just past the storm zone: a little storm colour, fading out
  const past = distance - edges.storm;
  if (where.zone === 'sector' && past > 0 && past < BLEND) return { fill: ZONE_FILL.storm, alpha: 0.45 * (1 - past / BLEND) };
  return { fill: null, alpha: 1 };
}
// ------------------------------------------------------------------ the zones' hex outlines (user: "have the zones / transitions lock to hexes")
/** The zone of the galaxy hex containing a map point (core / radiation / storm / ...), so the effects stop exactly at hex edges. */
const hexZoneCache = new Map();
/** The zone of galaxy hex (col, row), cached (the effects ask for the same hexes over and over). */
function hexZone(col, row) {
  const cellKey = key(col, row);
  if (!hexZoneCache.has(cellKey)) { const centre = centreOf(col, row); hexZoneCache.set(cellKey, zoneAt(centre.x, centre.y).zone); }
  return hexZoneCache.get(cellKey);
}
/** The zone of the hex a map point falls in. */
function zoneOfPoint(x, y) { const grid = galaxyHexAt(x, y); return hexZone(grid.col, grid.row); }
/**
 * Each zone's outline along its hexes' edges, traced once: every hex edge between a zone hex and a hex of another zone, chained into
 * closed loops (the storm and radiation zones have an outer and an inner loop: clip with 'evenodd'). Returns { core, radiation, storm }
 * as Path2D in map units.
 */
function traceZonePaths() {
  const paths = {};
  // corner `index` (0 = east, then clockwise) of the hex centred on (x, y)
  const corner = (x, y, index) => ({ x: x + Math.cos((Math.PI / 3) * index) * HEX_RADIUS, y: y + Math.sin((Math.PI / 3) * index) * HEX_RADIUS });
  // a text key for a point (to a tenth of a unit), so the ends of neighbouring edges match up
  const pointKey = (point) => `${Math.round(point.x * 10)},${Math.round(point.y * 10)}`;
  const reach = Math.ceil((GALAXY_RADIUS * EDGE_SHARES.storm + EDGE_WANDER + 2) / SQRT3_HALF);
  for (const name of ['core', 'radiation', 'storm']) {
    const segments = new Map();   // start point key -> [segment]
    for (let col = CENTRE_COL - reach; col <= CENTRE_COL + reach; col++) {
      for (let row = CENTRE_ROW - reach; row <= CENTRE_ROW + reach; row++) {
        if (hexZone(col, row) !== name) continue;
        const even = col % 2 === 0;
        const steps = [[1, even ? 1 : 0], [0, 1], [-1, even ? 1 : 0], [-1, even ? 0 : -1], [0, -1], [1, even ? 0 : -1]];
        const { x, y } = centreOf(col, row);
        steps.forEach(([dc, dr], edge) => {
          if (hexZone(col + dc, row + dr) === name) return;
          const from = corner(x, y, edge), to = corner(x, y, (edge + 1) % 6);
          const startKey = pointKey(from);
          if (!segments.has(startKey)) segments.set(startKey, []);
          segments.get(startKey).push({ from, to, used: false });
        });
      }
    }
    const path = new Path2D();
    for (const list of segments.values()) {
      for (const first of list) {
        if (first.used) continue;
        first.used = true;
        path.moveTo(first.from.x, first.from.y);
        let current = first;
        for (let guard = 0; guard < 100000; guard++) {
          path.lineTo(current.to.x, current.to.y);
          const next = (segments.get(pointKey(current.to)) || []).find((segment) => !segment.used);
          if (!next) break;
          next.used = true;
          current = next;
        }
        path.closePath();
      }
    }
    paths[name] = path;
  }
  return paths;
}
/** Mixes two '#rrggbb' colours: share 0 = `from`, 1 = `to`. */
function mixColour(from, to, share) {
  const a = parseInt(from.slice(1), 16), b = parseInt(to.slice(1), 16);
  // one colour channel (red, green or blue, by bit shift) mixed
  const channel = (shift) => Math.round(((a >> shift) & 255) * (1 - share) + ((b >> shift) & 255) * share);
  return `#${[16, 8, 0].map((shift) => channel(shift).toString(16).padStart(2, '0')).join('')}`;
}
// ------------------------------------------------------------------ the bent maps
const SQRT3_HALF = Math.sqrt(3) / 2;
const CORNER_SHARE = 1 / Math.sqrt(3);    // a hex corner from its centre, in rows
/** A map's local position in rows: u east, v south (flat-top, even columns half a row lower). */
const localOf = (col, row) => ({ u: (col - 1) * SQRT3_HALF, v: row - 1 + (col % 2 === 0 ? 0.5 : 0) });
/** A map's size in rows (uMax wide, vMax deep), its rim row and its middle row's radius, from its hexes (before setUpLayout). */
function shapeMap(map, hexes) {
  const columns = Math.max(...hexes.map((hex) => hex.col)), rows = Math.max(...hexes.map((hex) => hex.row));
  map.uMax = (columns - 1) * SQRT3_HALF;
  map.vMax = rows - 1 + 0.5;
  map.rim = GALAXY_RADIUS - RIM_INSET;
  map.middle = map.rim - map.vMax / 2;      // the radius whose arc keeps the map's own width
  map.theta = (map.centreAngle * Math.PI) / 180;   // setUpLayout sets the angle from the void bands
}
/** Local (u, v) of a map -> galaxy map point: v outward (row 1 toward the core), u round the ring (west = clockwise). */
function bentPoint(map, u, v) {
  const radius = map.rim - (map.vMax - v);
  const theta = map.theta + (map.uMax / 2 - u) / map.middle;
  return { x: GALAXY_CENTRE.x + Math.cos(theta) * radius * ROW_SPACING, y: GALAXY_CENTRE.y + Math.sin(theta) * radius * ROW_SPACING };
}
/** The inverse: galaxy map point -> the map's local (u, v). */
function unbent(map, x, y) {
  const dx = (x - GALAXY_CENTRE.x) / ROW_SPACING, dy = (y - GALAXY_CENTRE.y) / ROW_SPACING;
  let delta = Math.atan2(dy, dx) - map.theta;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return { u: map.uMax / 2 - delta * map.middle, v: map.vMax - (map.rim - Math.hypot(dx, dy)) };
}
/**
 * Makes the map's cells: each hex bent into the galaxy (centre and six corners, bentPoint), with its owner, province and fill colour;
 * removes the blank galaxy hexes underneath; records the map's bounds (for the Alpha / Omega buttons). Returns the number of hexes.
 */
function placeMap(map, hexes) {
  map.byLocal = new Map();
  map.cells = [];
  for (const hex of hexes) {
    const { u, v } = localOf(hex.col, hex.row);
    const centre = bentPoint(map, u, v);
    const poly = [];
    for (let corner = 0; corner < 6; corner++) {
      const angle = (Math.PI / 3) * corner;
      poly.push(bentPoint(map, u + Math.cos(angle) * CORNER_SHARE, v + Math.sin(angle) * CORNER_SHARE));
    }
    const owner = map.ownerOf(hex);
    const neutral = hex.neutralZone && (!owner || owner === 'Neutral');
    const fill = hex.zone && MAP_ZONE_FILL[hex.zone] ? MAP_ZONE_FILL[hex.zone]
      : owner && owner !== 'Neutral' ? empireColor(owner) : neutral || owner === 'Neutral' ? NEUTRAL_FILL : UNCLAIMED_FILL;
    const cell = { lc: hex.col, lr: hex.row, x: centre.x, y: centre.y, poly, ...zoneAt(centre.x, centre.y), map, local: hex.hex,
      owner: owner && owner !== 'Neutral' ? owner : null, neutral, province: hex.provinceName || null, mapZone: hex.zone || null, fill,
      wash: !(hex.zone && MAP_ZONE_FILL[hex.zone]) };
    map.byLocal.set(key(hex.col, hex.row), cell);
    map.cells.push(cell);
  }
  // the blank galaxy hexes under the map are left out (the map's own hexes are drawn there)
  for (const [cellKey, cell] of cells) {
    const { u, v } = unbent(map, cell.x, cell.y);
    if (u > -0.35 && u < map.uMax + 0.35 && v > -0.35 && v < map.vMax + 0.35) cells.delete(cellKey);
  }
  const points = map.cells.flatMap((cell) => cell.poly);
  const xs = points.map((point) => point.x), ys = points.map((point) => point.y);
  map.bounds = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  return map.cells.length;
}
/** Every drawn hex: the blank / zone galaxy hexes, then the two maps on top. */
const allCells = () => [...cells.values(), ...MAPS.flatMap((map) => map.cells || [])];

// ------------------------------------------------------------------ view (map point (x, y) -> canvas pixel offset + x * scale)
const view = { x: 0, y: 0, scale: 0.05 };
let pixelRatio = 1;
/** Sizes the canvases to the window (in device pixels) and redraws. */
function resize() {
  pixelRatio = window.devicePixelRatio || 1;
  canvas.width = Math.round(canvas.clientWidth * pixelRatio);
  canvas.height = Math.round(canvas.clientHeight * pixelRatio);
  effects?.resize();
  draw();
}
let effects = null;
/** Zooms and centres the view on `bounds` (map units), leaving `padding` screen pixels round it. */
function fit(bounds, padding = 40) {
  hover = null; tip.style.display = 'none';
  const width = canvas.clientWidth, height = canvas.clientHeight;
  view.scale = Math.min((width - padding * 2) / (bounds.maxX - bounds.minX), (height - padding * 2) / (bounds.maxY - bounds.minY));
  view.x = width / 2 - ((bounds.minX + bounds.maxX) / 2) * view.scale;
  view.y = height / 2 - ((bounds.minY + bounds.maxY) / 2) * view.scale;
  draw();
}
/** The whole galaxy plus a little margin (for the sector names outside the rim). */
const galaxyBounds = () => { const reach = (GALAXY_RADIUS + 5) * ROW_SPACING; return { minX: GALAXY_CENTRE.x - reach, maxX: GALAXY_CENTRE.x + reach, minY: GALAXY_CENTRE.y - reach, maxY: GALAXY_CENTRE.y + reach }; };

// ------------------------------------------------------------------ drawing
const HEX_PATH = (() => { const points = []; for (let index = 0; index < 6; index++) { const angle = (Math.PI / 3) * index; points.push([Math.cos(angle) * HEX_RADIUS, Math.sin(angle) * HEX_RADIUS]); } return points; })();
/** Adds a cell's outline to the current path: its own warped corners for a map hex, else a regular hex (scaled by `shrink`). */
function cellPath(target, cell, shrink = 1) {
  if (!cell.poly) { hexPath(target, cell.x, cell.y, shrink); return; }
  // a corner pulled toward (or pushed away from) the centre by `shrink`
  const at = (point) => [cell.x + (point.x - cell.x) * shrink, cell.y + (point.y - cell.y) * shrink];
  target.moveTo(...at(cell.poly[0]));
  for (let index = 1; index < 6; index++) target.lineTo(...at(cell.poly[index]));
  target.closePath();
}
/** Adds a regular galaxy hex centred on (x, y) to the current path (scaled by `shrink`). */
function hexPath(target, x, y, shrink = 1) {
  target.moveTo(x + HEX_PATH[0][0] * shrink, y + HEX_PATH[0][1] * shrink);
  for (let index = 1; index < 6; index++) target.lineTo(x + HEX_PATH[index][0] * shrink, y + HEX_PATH[index][1] * shrink);
  target.closePath();
}

// a picture of the whole galaxy for the zoomed-out view (drawn once)
let overview = null;
const OVERVIEW_SCALE = 0.16;
/** Draws the whole galaxy once into an off-screen picture, used instead of the hexes when they are too small to see (zoomed out). */
function buildOverview() {
  overview = document.createElement('canvas');
  overview.width = Math.ceil(SKY_REACH * 2 * OVERVIEW_SCALE);
  overview.height = overview.width;
  const target = overview.getContext('2d');
  target.setTransform(OVERVIEW_SCALE, 0, 0, OVERVIEW_SCALE, -(GALAXY_CENTRE.x - SKY_REACH) * OVERVIEW_SCALE, -(GALAXY_CENTRE.y - SKY_REACH) * OVERVIEW_SCALE);
  paintBackground(target, OVERVIEW_SCALE, null);
  paintCells(target, allCells(), OVERVIEW_SCALE);
}

// ------------------------------------------------------------------ the sky: nebula and field stars (as render/feMapArt.js), then the solid rings
let nebula = null, stars = null;
const SKY_REACH = (GALAXY_RADIUS + 70) * ROW_SPACING;
/** Nebula: domain-warped value noise in teal, violet and rose with dark dust lanes, brightest inside the rim (rendered once, scaled). */
function buildSky() {
  const extent = { x: GALAXY_CENTRE.x - SKY_REACH, y: GALAXY_CENTRE.y - SKY_REACH, width: SKY_REACH * 2, height: SKY_REACH * 2 };
  const resolution = 0.045;
  const image = document.createElement('canvas');
  image.width = Math.round(extent.width * resolution); image.height = Math.round(extent.height * resolution);
  const target = image.getContext('2d');
  const data = target.createImageData(image.width, image.height);
  const cloud = fractalNoise(29), warp = fractalNoise(83), hue = fractalNoise(151), dust = fractalNoise(211);
  const teal = [18, 92, 118], violet = [74, 36, 128], rose = [128, 34, 78], base = [3, 5, 13];
  const frequency = 1 / 450;   // half the campaign maps' 1 / 900: their hexes are twice the size
  for (let pixelY = 0; pixelY < image.height; pixelY++) {
    for (let pixelX = 0; pixelX < image.width; pixelX++) {
      const mapX = extent.x + pixelX / resolution, mapY = extent.y + pixelY / resolution;
      const nx = mapX * frequency, ny = mapY * frequency;
      const warpX = warp(nx, ny, 4) * 2.2, warpY = warp(nx + 5.2, ny + 1.3, 4) * 2.2;
      const density = smooth(0.42, 0.86, cloud(nx + warpX, ny + warpY, 5));
      const mix = hue(nx * 0.6, ny * 0.6, 3);
      const roseShare = smooth(0.58, 0.78, hue(nx * 0.6 + 9.1, ny * 0.6 + 3.7, 3));
      const lane = 1 - 0.75 * smooth(0.55, 0.78, dust(nx * 1.7 + warpX * 0.4, ny * 1.7, 5));
      const from = Math.hypot(mapX - GALAXY_CENTRE.x, mapY - GALAXY_CENTRE.y);
      const inside = (1 - 0.7 * smooth(GALAXY_RADIUS * 0.98, GALAXY_RADIUS * 1.1, from / ROW_SPACING)) * (1 - smooth(SKY_REACH * 0.7, SKY_REACH * 0.98, from));   // round, never a square edge
      const offset = (pixelY * image.width + pixelX) * 4;
      for (let channel = 0; channel < 3; channel++) {
        const tint = (teal[channel] + (violet[channel] - teal[channel]) * mix) * (1 - roseShare) + rose[channel] * roseShare;
        data.data[offset + channel] = Math.min(255, base[channel] + tint * density * 0.62 * lane * inside);
      }
      data.data[offset + 3] = 255;
    }
  }
  target.putImageData(data, 0, 0);
  nebula = { image, extent };
  // field stars, seeded (the same sky every load); a few more toward the core
  const random = seededRandom(292);
  stars = [];
  for (let index = 0; index < 52000; index++) {
    const brightness = Math.pow(random(), 4);
    const radius = SKY_REACH * Math.sqrt(random()) * (random() < 0.25 ? 0.55 : 1), angle = random() * Math.PI * 2;
    stars.push({ x: GALAXY_CENTRE.x + Math.cos(angle) * radius, y: GALAXY_CENTRE.y + Math.sin(angle) * radius, size: 0.5 + brightness * 1.8,
      alpha: 0.2 + brightness * 0.8, tint: STAR_TINTS[Math.floor(random() * 4)], flare: brightness > 0.55 });
  }
}
/** 0 below edge0, 1 above edge1, an eased curve between (smoothstep). */
function smooth(edge0, edge1, value) { const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0))); return t * t * (3 - 2 * t); }
/** Layered 2-D value noise (seeded), for the nebula: returns (x, y, octaves) => 0..1. */
function fractalNoise(seed) {
  const random = seededRandom(seed);
  const size = 256, lattice = new Float32Array(size * size);
  for (let index = 0; index < lattice.length; index++) lattice[index] = random();
  // the random value at a lattice point (the lattice repeats every 256)
  const at = (ix, iy) => lattice[(iy & 255) * size + (ix & 255)];
  // one layer: the four surrounding lattice values, eased together
  const noise = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * sx, bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * sx;
    return top + (bottom - top) * sy;
  };
  return (x, y, octaves = 5) => {
    let sum = 0, amplitude = 0.5, frequency = 1, total = 0;
    for (let octave = 0; octave < octaves; octave++) { sum += noise(x * frequency, y * frequency) * amplitude; total += amplitude; amplitude *= 0.5; frequency *= 2.03; }
    return sum / total;
  };
}
/** The nebula, the stars (in `box` when given), then the core / radiation / storm as solid rings. */
function paintBackground(target, scale, box) {
  if (nebula) { target.imageSmoothingEnabled = true; target.drawImage(nebula.image, nebula.extent.x, nebula.extent.y, nebula.extent.width, nebula.extent.height); }
  const onePixel = 1 / scale;
  for (const star of stars || []) {
    if (box && (star.x < box.left || star.x > box.right || star.y < box.top || star.y > box.bottom)) continue;
    const size = Math.max(star.size * onePixel, 0.8 * onePixel);
    target.globalAlpha = star.alpha; target.fillStyle = star.tint;
    target.fillRect(star.x - size / 2, star.y - size / 2, size, size);
    if (star.flare && scale > 0.08) {
      target.globalAlpha = star.alpha * 0.35;
      target.fillRect(star.x - size * 3, star.y - size * 0.15, size * 6, size * 0.3);
      target.fillRect(star.x - size * 0.15, star.y - size * 3, size * 0.3, size * 6);
    }
  }
  target.globalAlpha = 1;
}

/**
 * Draws cells: their fills (map hexes as a translucent territory wash, zone hexes with their blend alpha), the grid lines of blank and map
 * hexes (not of voids or zones), and the empire borders inside the two maps.
 */
function paintCells(target, list, scale) {
  // blank hexes: the grid only; the rest filled (maps as a territory wash, the galactic zones a darker tint)
  const outline = scale * HEX_RADIUS >= 3;
  for (const cell of list) {
    if (!cell.fill) continue;
    target.beginPath(); cellPath(target, cell, 1.02);
    target.globalAlpha = cell.map && cell.wash ? 0.55 : cell.alpha ?? 1;
    target.fillStyle = cell.fill; target.fill();
  }
  target.globalAlpha = 1;
  if (outline) {
    target.beginPath();
    for (const cell of list) if (cell.map || !(cell.zone === 'void' || ZONE_FILL[cell.zone])) cellPath(target, cell);   // voids and zones: no grid
    target.lineWidth = 1.1 / scale;
    target.strokeStyle = 'rgba(70, 110, 170, 0.28)';
    target.stroke();
  }
  // empire borders inside the two maps
  if (scale * HEX_RADIUS >= 2) {
    target.beginPath();
    for (const cell of list) {
      if (!cell.map) continue;
      for (let edge = 0; edge < 6; edge++) {
        const other = neighbour(cell, edge);
        if (other && other.owner === cell.owner) continue;
        if (!cell.owner && !(other && other.owner)) continue;
        const from = cell.poly[edge], to = cell.poly[(edge + 1) % 6];
        target.moveTo(from.x, from.y); target.lineTo(to.x, to.y);
      }
    }
    target.lineWidth = Math.min(2.4 / scale, 6);
    target.strokeStyle = 'rgba(220, 235, 255, 0.55)';
    target.stroke();
  }
}

/** The neighbour across edge k of a flat-top hex (corner k to k+1; corner 0 points east, y down; even columns half a row lower). */
function neighbour(cell, edge) {
  const col = cell.map ? cell.lc : cell.col, row = cell.map ? cell.lr : cell.row;
  const even = col % 2 === 0;
  const steps = [[1, even ? 1 : 0], [0, 1], [-1, even ? 1 : 0], [-1, even ? 0 : -1], [0, -1], [1, even ? 0 : -1]];
  const [dc, dr] = steps[edge];
  return (cell.map ? cell.map.byLocal : cells).get(key(col + dc, row + dr)) || null;
}

/**
 * Redraws the map: zoomed out, the cached overview picture; otherwise the sky and only the cells in view. Then the rim and sector lines,
 * the labels and the hover outline; the effects layer is told to follow the view.
 */
function draw() {
  if (!cells.size) return;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = '#02040a';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.setTransform(view.scale * pixelRatio, 0, 0, view.scale * pixelRatio, view.x * pixelRatio, view.y * pixelRatio);
  const hexPixels = view.scale * HEX_RADIUS;
  if (hexPixels < 5 && overview) {
    context.imageSmoothingEnabled = true;
    context.drawImage(overview, GALAXY_CENTRE.x - SKY_REACH, GALAXY_CENTRE.y - SKY_REACH, SKY_REACH * 2, SKY_REACH * 2);
  } else {
    const left = -view.x / view.scale - HEX_RADIUS, top = -view.y / view.scale - HEX_RADIUS;
    const right = left + canvas.clientWidth / view.scale + HEX_RADIUS * 2, bottom = top + canvas.clientHeight / view.scale + HEX_RADIUS * 2;
    paintBackground(context, view.scale, { left, top, right, bottom });
    const visible = [];
    for (const cell of allCells()) if (cell.x >= left && cell.x <= right && cell.y >= top && cell.y <= bottom) visible.push(cell);
    paintCells(context, visible, view.scale);
  }
  drawRingLines();
  drawLabels();
  if (hover) {
    context.beginPath(); cellPath(context, hover);
    context.lineWidth = 2.5 / view.scale; context.strokeStyle = '#ffd27a'; context.stroke();
  }
  effects?.redraw();   // the animated layer follows the view at once (not on its next frame)
}

/** The rim circle and the sector lines (from the storm zone's edge to the rim; none on the octant lines, where the voids are). */
function drawRingLines() {
  // a share of the galaxy's radius, in map units
  const radius = (share) => GALAXY_RADIUS * share * ROW_SPACING;
  context.lineWidth = 1.5 / view.scale;
  context.strokeStyle = 'rgba(160, 190, 235, 0.35)';
  context.beginPath(); context.arc(GALAXY_CENTRE.x, GALAXY_CENTRE.y, radius(1), 0, Math.PI * 2); context.stroke();   // the rim only (the zones' edges are their hexes)
  // sector lines (every 15 degrees) across the sector ring, the octant lines (every 45) a little brighter
  for (let index = 0; index < 24; index++) {
    const theta = ((OCTANT_START + 15 * index) * Math.PI) / 180;
    context.beginPath();
    const from = (edgeRows('storm', theta) + 0.6) * ROW_SPACING;
    context.moveTo(GALAXY_CENTRE.x + Math.cos(theta) * from, GALAXY_CENTRE.y + Math.sin(theta) * from);
    context.lineTo(GALAXY_CENTRE.x + Math.cos(theta) * radius(1), GALAXY_CENTRE.y + Math.sin(theta) * radius(1));
    context.strokeStyle = index % 3 === 0 ? 'rgba(160, 190, 235, 0.0)' : 'rgba(160, 190, 235, 0.22)';
    context.stroke();
  }
}

/** Draws centred text at (x, y) in map units, rotated by `angle` radians, with optional weight and letter spacing. */
function text(label, x, y, size, colour, { angle = 0, weight = 700, spacing = 0.08 } = {}) {
  context.save();
  context.translate(x, y); context.rotate(angle);
  context.font = `${weight} ${size}px ${FONT}`;
  context.textAlign = 'center'; context.textBaseline = 'middle';
  if ('letterSpacing' in context) context.letterSpacing = `${size * spacing}px`;
  context.fillStyle = colour;
  context.fillText(label, 0, 0);
  context.restore();
}
/** (tangent) text along the ring - sector names, map titles - turned so it never reads upside down. */
const tangent = (theta) => theta + Math.PI / 2 - (Math.sin(theta) > 0.001 ? Math.PI : 0);
// (radial) text along a radius - the void bands - turned so it never reads upside down
const radial = (theta) => theta + (Math.cos(theta) < -0.001 ? Math.PI : 0);
/** The zone names, Earth's marker, the sector and region names round the rim, VOID on each void band and the two maps' titles. */
function drawLabels() {
  const unit = ROW_SPACING;
  // the map point `distance` rows from the centre at `angle` degrees (and that angle in radians)
  const at = (distance, angle) => {
    const theta = (angle * Math.PI) / 180;
    return { x: GALAXY_CENTRE.x + Math.cos(theta) * distance * unit, y: GALAXY_CENTRE.y + Math.sin(theta) * distance * unit, theta };
  };
  const shares = EDGE_SHARES, small = PROPER_DISTANCE ? 0.6 : 1;
  text('CORE', GALAXY_CENTRE.x, GALAXY_CENTRE.y + GALAXY_RADIUS * shares.core * unit * 0.62, unit * 3.2 * small, 'rgba(255, 230, 190, 0.8)');
  text('RADIATION ZONE', GALAXY_CENTRE.x, GALAXY_CENTRE.y - GALAXY_RADIUS * (shares.core + shares.radiation) / 2 * unit, unit * 4.5 * small, 'rgba(255, 170, 240, 0.6)');
  text('STORM ZONE', GALAXY_CENTRE.x, GALAXY_CENTRE.y - GALAXY_RADIUS * (shares.radiation + shares.storm) / 2 * unit, unit * 4 * small, 'rgba(255, 200, 140, 0.65)');
  // Earth (Sol, the Federation capital): a small ring and its name, in both layouts
  const earth = MAPS[0].byLocal?.get(key(Number(EARTH_HEX.slice(0, 2)), Number(EARTH_HEX.slice(2))));
  if (earth) {
    context.beginPath(); context.arc(earth.x, earth.y, HEX_RADIUS * 1.6, 0, Math.PI * 2);
    context.lineWidth = Math.max(2 / view.scale, 4); context.strokeStyle = 'rgba(140, 220, 255, 0.9)'; context.stroke();
    text('EARTH', earth.x, earth.y - HEX_RADIUS * 2.6, Math.max(unit * 1.1, 13 / view.scale), 'rgba(170, 230, 255, 0.95)');
  }
  // the Greek sector names just inside the rim, upright toward the centre; the diagram's regions under them
  SECTORS.forEach((name, index) => {
    const angle = OCTANT_START + 15 * index + 7.5;
    const place = at(GALAXY_RADIUS + 2.6, angle);   // just outside the rim (the bent maps reach it)
    text(name.toUpperCase(), place.x, place.y, unit * 1.9, 'rgba(150, 175, 210, 0.75)', { angle: tangent(place.theta) });
    const region = SECTOR_REGIONS[name];
    if (region) { const inner = at(GALAXY_RADIUS * 0.83, angle); text(region, inner.x, inner.y, unit * 1.5, 'rgba(150, 175, 210, 0.45)', { weight: 400, spacing: 0.02, angle: tangent(inner.theta) }); }
  });
  // VOID along each octant boundary
  for (let index = 0; index < 8; index++) {
    const band = voidBands[index];
    const labelAt = GALAXY_RADIUS * 0.84;
    const place = at(labelAt, band.gap ? (band.from + band.to) / 2 : band.anchor !== undefined ? band.anchor + degrees((ALPHA_WEST_OPEN + 6.5) / labelAt) : voidCentre(band, labelAt));
    text('VOID', place.x, place.y, unit * 3, 'rgba(225, 232, 245, 0.85)', { angle: radial(place.theta), spacing: 0.3 });
  }
  for (const map of MAPS) {
    if (!map.bounds) continue;
    const place = bentPoint(map, map.uMax / 2, -4.2);
    text(`${map.label.toUpperCase()} · ${map.year}`, place.x, place.y, unit * 2.4, 'rgba(255, 210, 122, 0.9)', { angle: tangent(map.theta) });
  }
}

// ------------------------------------------------------------------ pointer: hover, pan, zoom
let hover = null, drag = null;
/**
 * The cell under the pointer: a bent map hex first (the pointer turned into the map's own coordinates, unbent), else a galaxy hex; a hex
 * in the core / radiation / storm zones is made on the spot for the read-out. Null outside the galaxy.
 */
function cellAt(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const x = (clientX - rect.left - view.x) / view.scale, y = (clientY - rect.top - view.y) / view.scale;
  // a bent map first: the pointer in the map's own (u, v), the nearest of its hexes
  for (const map of MAPS) {
    if (!map.byLocal) continue;
    const { u, v } = unbent(map, x, y);
    if (u < -0.6 || u > map.uMax + 0.6 || v < -0.6 || v > map.vMax + 0.6) continue;
    const colGuess = Math.round(u / SQRT3_HALF) + 1;
    let best = null, bestDistance = Infinity;
    for (let col = colGuess - 1; col <= colGuess + 1; col++) {
      const rowGuess = Math.round(v - (col % 2 === 0 ? 0.5 : 0)) + 1;
      for (let row = rowGuess - 1; row <= rowGuess + 1; row++) {
        const cell = map.byLocal.get(key(col, row));
        if (!cell) continue;
        const centre = localOf(col, row);
        const distance = Math.hypot(centre.u - u, centre.v - v);
        if (distance < bestDistance) { best = cell; bestDistance = distance; }
      }
    }
    if (best && bestDistance <= 0.58) return best;
  }
  const colGuess = Math.round((x - MARGIN) / COL_SPACING) + 1;
  let best = null, bestDistance = Infinity;
  for (let col = colGuess - 1; col <= colGuess + 1; col++) {
    const rowGuess = Math.round((y - MARGIN - (col % 2 === 0 ? ROW_SPACING / 2 : 0)) / ROW_SPACING) + 1;
    for (let row = rowGuess - 1; row <= rowGuess + 1; row++) {
      const cell = cells.get(key(col, row));
      if (!cell) continue;
      const distance = Math.hypot(cell.x - x, cell.y - y);
      if (distance < bestDistance) { best = cell; bestDistance = distance; }
    }
  }
  if (best && bestDistance <= HEX_RADIUS) return best;
  // the solid rings have no hex cells: the hex under the pointer is made for the read-out (and its outline)
  const grid = galaxyHexAt(x, y);
  const gridKey = key(grid.col, grid.row);
  if (ringCells.has(gridKey)) return ringCells.get(gridKey);
  const centre = centreOf(grid.col, grid.row);
  const where = zoneAt(centre.x, centre.y);
  if (!ZONE_FILL[where.zone]) return null;
  const cell = { col: grid.col, row: grid.row, x: centre.x, y: centre.y, ...where };
  ringCells.set(gridKey, cell);
  return cell;
}
const ringCells = new Map();
/** The galaxy grid's x / y at a map point (a bent map hex shows the galaxy hex under its centre). */
function galaxyHexAt(x, y) {
  const colGuess = Math.round((x - MARGIN) / COL_SPACING) + 1;
  let best = { col: colGuess, row: Math.round((y - MARGIN) / ROW_SPACING) + 1 }, bestDistance = Infinity;
  for (let col = colGuess - 1; col <= colGuess + 1; col++) {
    const rowGuess = Math.round((y - MARGIN - (col % 2 === 0 ? ROW_SPACING / 2 : 0)) / ROW_SPACING) + 1;
    for (let row = rowGuess - 1; row <= rowGuess + 1; row++) {
      const centre = centreOf(col, row);
      const distance = Math.hypot(centre.x - x, centre.y - y);
      if (distance < bestDistance) { best = { col, row }; bestDistance = distance; }
    }
  }
  return best;
}
/** Makes text safe to put into HTML. */
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[character]));
/** The hover read-out for a cell (HTML): galaxy x / y and distance, the map hex / owner / province or the zone, Earth, the octant and sector. */
function describe(cell) {
  const grid = cell.map ? galaxyHexAt(cell.x, cell.y) : cell;
  const lines = [`<span class="xy">x ${grid.col}, y ${grid.row}</span> <span class="dim">· ${Math.round(cell.distance)} hexes (${(Math.round(cell.distance * LIGHT_YEARS_PER_HEX / 100) * 100).toLocaleString()} ly) from the core</span>`];
  if (cell.map === MAPS[0] && cell.local === EARTH_HEX) lines.push('<b>Earth</b> (Sol)');
  if (cell.map) {
    lines.push(`${escapeHtml(cell.map.label)} (${cell.map.year}) hex <b>${escapeHtml(cell.local)}</b>`);
    const who = cell.mapZone || (cell.owner ? cell.owner : cell.neutral ? 'Neutral Zone' : 'unclaimed');
    lines.push(`${escapeHtml(who)}${cell.province ? ` <span class="dim">· ${escapeHtml(cell.province)}</span>` : ''}`);
  } else {
    const zone = { core: 'Core', radiation: 'Radiation Zone', storm: 'Storm Zone', void: 'Void', sector: 'open space' }[cell.zone];
    lines.push(zone);
  }
  if (!['core', 'radiation', 'storm'].includes(cell.zone)) {
    const sector = sectorOf(cell.angle);
    lines.push(`<span class="dim">${escapeHtml(octantOf(cell.angle))} · ${sector} sector${SECTOR_REGIONS[sector] ? ` (${SECTOR_REGIONS[sector]})` : ''}</span>`);
  }
  return lines.join('<br>');
}
// dragging pans the view (the pointer is captured so a drag can leave the canvas)
canvas.addEventListener('pointerdown', (event) => { drag = { x: event.clientX, y: event.clientY, viewX: view.x, viewY: view.y }; canvas.setPointerCapture(event.pointerId); canvas.classList.add('dragging'); });
canvas.addEventListener('pointerup', (event) => { drag = null; canvas.releasePointerCapture?.(event.pointerId); canvas.classList.remove('dragging'); });
// moving: pans while dragging, else outlines the hex under the pointer and shows its read-out next to it (kept on screen)
canvas.addEventListener('pointermove', (event) => {
  if (drag) { view.x = drag.viewX + event.clientX - drag.x; view.y = drag.viewY + event.clientY - drag.y; tip.style.display = 'none'; draw(); return; }
  const cell = cellAt(event.clientX, event.clientY);
  if (cell !== hover) { hover = cell; draw(); }
  if (!cell) { tip.style.display = 'none'; return; }
  tip.innerHTML = describe(cell);
  tip.style.display = 'block';
  const width = tip.offsetWidth, height = tip.offsetHeight;
  tip.style.left = `${Math.min(event.clientX + 16, window.innerWidth - width - 6)}px`;
  tip.style.top = `${Math.min(event.clientY + 16, window.innerHeight - height - 6)}px`;
});
// leaving the canvas hides the read-out
canvas.addEventListener('pointerleave', () => { hover = null; tip.style.display = 'none'; draw(); });
// the wheel zooms about the pointer (the point under it stays put), between the whole sky and 3x
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  const rect = canvas.getBoundingClientRect();
  const px = event.clientX - rect.left, py = event.clientY - rect.top;
  const factor = Math.exp(-event.deltaY * 0.0015);
  const minimum = Math.min(canvas.clientWidth, canvas.clientHeight) / (WORLD_WIDTH * 1.2), maximum = 3;
  const next = Math.min(maximum, Math.max(minimum, view.scale * factor));
  view.x = px - ((px - view.x) / view.scale) * next;
  view.y = py - ((py - view.y) / view.scale) * next;
  view.scale = next;
  draw();
}, { passive: false });
// Home: the whole galaxy; resizing the window resizes the canvases; the top bar's buttons
window.addEventListener('keydown', (event) => { if (event.key === 'Home') fit(galaxyBounds()); });
window.addEventListener('resize', resize);
document.getElementById('fitAll').onclick = () => fit(galaxyBounds());
// Proper Distance: the page reloads with ?layout=proper (the layout is worked out once at load; the address can be shared)
const properBox = document.getElementById('proper');
if (properBox) {
  properBox.checked = PROPER_DISTANCE;
  properBox.onchange = () => {
    const parameters = new URLSearchParams(location.search);
    if (properBox.checked) parameters.set('layout', 'proper'); else parameters.delete('layout');
    location.search = parameters.toString();
  };
}
document.getElementById('fitAlpha').onclick = () => MAPS[0].bounds && fit(MAPS[0].bounds);
document.getElementById('fitOmega').onclick = () => MAPS[1].bounds && fit(MAPS[1].bounds);

// ------------------------------------------------------------------ start
async function start() {
  try {
    const colours = await fetch(new URL('./data/colors.json', import.meta.url), { cache: 'no-cache' });
    if (!colours.ok) throw new Error(`data/colors.json: HTTP ${colours.status}`);
    empireColours = await colours.json();
    const loaded = await Promise.all(MAPS.map(async (map) => {
      const response = await fetch(new URL(map.url, import.meta.url), { cache: 'no-cache' });   // the published data, not a cached copy
      if (!response.ok) throw new Error(`${map.url}: HTTP ${response.status}`);
      return response.json();
    }));
    MAPS.forEach((map, index) => shapeMap(map, loaded[index]));
    setUpLayout();
    buildGalaxy();
    buildSky();
    const counts = MAPS.map((map, index) => `${map.label} ${placeMap(map, loaded[index])} hexes`);
    buildOverview();
    const effectsButton = document.getElementById('effects');
    const effectsOn = localStorage.getItem('galaxyMap.effects') !== 'off';
    effects = startEffects({ canvas: document.getElementById('fx'), getView: () => ({ ...view, pixelRatio }), centre: GALAXY_CENTRE, enabled: effectsOn,
      radii: { core: GALAXY_RADIUS * EDGE_SHARES.core * ROW_SPACING, radiation: GALAXY_RADIUS * EDGE_SHARES.radiation * ROW_SPACING, storm: GALAXY_RADIUS * EDGE_SHARES.storm * ROW_SPACING },
      edge: (name, theta) => edgeRows(name, theta) * ROW_SPACING, zonePaths: traceZonePaths(), zoneOfPoint: zoneOfPoint });
    effectsButton.classList.toggle('on', effectsOn);
    effectsButton.onclick = () => {
      const next = !effectsButton.classList.contains('on');
      effectsButton.classList.toggle('on', next);
      localStorage.setItem('galaxyMap.effects', next ? 'on' : 'off');
      effects.setEnabled(next);
    };
    resize();
    fit(galaxyBounds());
    status.textContent = `${PROPER_DISTANCE ? `Proper Distance: Earth ${EARTH_ROWS.toFixed(0)} hexes (26,700 ly) from the core · ` : ''}${allCells().length.toLocaleString()} hexes · ${counts.join(' · ')} · hexes half the campaign maps' size`;
  } catch (error) {
    status.textContent = `The galaxy map could not be built: ${error.message}`;
    console.error('Galaxy map:', error);
  }
}
start();
