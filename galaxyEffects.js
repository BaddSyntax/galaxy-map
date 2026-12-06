// (user 2026-12-06 "animating lightning and stuff throughout the storm zone ... a radiation like effect in the radiation zone ... the 3
// zones would have different effects") the galaxy map's animated layer (galaxy/index.html): a transparent canvas over the map, redrawn on its
// own (the hex map is never redrawn for an animation frame), each effect clipped to its own zone's hex outline:
//   storm zone      - lightning: many small, quick bolts all round the ring, each pointing any way, kinked and forked, with a flickering
//                     flash around it (now and then a bigger strike);
//   radiation zone  - a slow faint ring rolling outward now and then, and tiny sparkles struck where you are looking (sized on screen);
//   core            - a galaxy's central bulge: a hot white-gold centre fading through amber, over three thousand tiny stars hardly
//                     turning (the inner ones faster).
// About 30 frames a second, a few dozen drawing calls each; requestAnimationFrame stops by itself while the tab is hidden. Effects are
// skipped when the rings are too small on screen to read. The lightning and the sparkles are sized in screen pixels and struck only in the
// part of their zone that is in view, at a steady rate per screen pixel, so they look the same at any zoom.
//
// Units: "map units" are the map's drawing units (galaxyMap.js); `unit` in the drawing functions is one screen pixel in map units.

const FRAME_MS = 33;
const MIN_RING_PIXELS = 70;      // below this on-screen storm-ring radius the effects are not drawn
const STORM_PIXELS_PER_BOLT = 380;          // one new bolt a second for every this many screen pixels of storm zone in view
const RADIATION_PIXELS_PER_SPARKLE = 140;   // one new sparkle a second for every this many screen pixels of radiation zone in view

/**
 * Starts the effects. Options:
 *   canvas       the transparent canvas over the map
 *   getView      () => ({ x, y, scale, pixelRatio }): the map's current pan / zoom
 *   centre       { x, y }: the galaxy's centre in map units
 *   radii        { core, radiation, storm }: each zone's average outer radius in map units
 *   edge         (name, theta) => radius: a zone's actual edge at an angle (else the average radius, a circle)
 *   inset        how far the circular clip is pulled in (only without zonePaths)
 *   zonePaths    { core, radiation, storm }: each zone's hex outline as a Path2D (clipped with 'evenodd')
 *   zoneOfPoint  (x, y) => 'core' | 'radiation' | 'storm' | ...: the zone of the hex a point falls in
 *   enabled      start on (true) or off
 * Returns { setEnabled(on), resize(), redraw() } (redraw: paint now, e.g. after the view moved).
 */
export function startEffects({ canvas, getView, centre, radii, edge = null, inset = 0, zonePaths = null, zoneOfPoint = null, enabled = true }) {
  // (user: zones "not a perfect circle") a zone's edge at an angle, in map units (a circle when the page gives none)
  const edgeAt = (name, theta) => (edge ? edge(name, theta) : radii[name]);
  // (user: "lock to hexes") the page's own hex test when it gives one: a point is in the zone of the hex it falls in
  const zoneOf = zoneOfPoint || ((x, y) => {
    const distance = Math.hypot(x - centre.x, y - centre.y), theta = Math.atan2(y - centre.y, x - centre.x);
    if (distance <= edgeAt('core', theta)) return 'core';
    if (distance <= edgeAt('radiation', theta)) return 'radiation';
    if (distance <= edgeAt('storm', theta)) return 'storm';
    return 'outside';
  });
  const context = canvas.getContext('2d');
  const random = Math.random;
  const bolts = [];
  const pulses = [];
  const sparkles = [];
  let on = enabled, last = 0, nextBolt = 0, nextPulse = 0, frameRequest = 0;


  // core stars: orbiting the centre, crowded toward it, the inner ones faster (about 1 / sqrt(r))
  const coreStars = [];
  for (let index = 0; index < 3200; index++) {
    const share = Math.pow(random(), 2.1);
    coreStars.push({ radius: radii.core * (0.015 + share * 0.97), angle: random() * Math.PI * 2, speed: 0.0000022 / Math.sqrt(0.05 + share),   // hardly turning
      squash: 0.9 + random() * 0.1, size: 0.45 + Math.pow(random(), 3) * 1.2, twinkle: random() * Math.PI * 2,
      colour: random() < 0.55 ? 'rgb(255, 236, 190)' : random() < 0.6 ? 'rgb(255, 255, 245)' : 'rgb(255, 190, 120)' });
  }

  /** Sizes the effects canvas to the window, in device pixels. */
  function resize() {
    const view = getView();
    canvas.width = Math.round(canvas.clientWidth * view.pixelRatio);
    canvas.height = Math.round(canvas.clientHeight * view.pixelRatio);
  }

  // ---------------------------------------------------------------- storm: lightning
  // (user: "orientation should be completely random and each little bolt a bit more complex with a slight flashing effect around it")
  /** One soft round glow, rendered once: every bolt's flash is this image (a gradient per bolt would cost too much at this rate). */
  const flashSprite = (() => {
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 64;
    const target = sprite.getContext('2d');
    const glow = target.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, 'rgba(255, 236, 200, 0.9)'); glow.addColorStop(0.3, 'rgba(255, 200, 130, 0.35)'); glow.addColorStop(1, 'rgba(255, 170, 90, 0)');
    target.fillStyle = glow; target.fillRect(0, 0, 64, 64);
    return sprite;
  })();
  /** A bolt: from a random point in the ring, in a random direction, jagged and kinked, with a few forks (kept inside the ring). */
  function makeBolt(now, unit, start) {
    const inner = radii.radiation, outer = radii.storm;
    const big = random() < 0.015;                                    // now and then a bigger strike
    // sized on screen (unit = one screen pixel in map units), so the storm looks the same at any zoom
    const length = unit * (big ? 70 + random() * 70 : 9 + random() * 22);
    const heading = random() * Math.PI * 2;                          // any direction at all
    const main = boltPath(start, heading, length, big ? 12 : 7, inner, outer);
    const branches = [];
    const forks = big ? 2 + Math.floor(random() * 3) : 1 + Math.floor(random() * 2.4);
    for (let index = 0; index < forks; index++) {
      const from = main[1 + Math.floor(random() * (main.length - 2))];
      const twig = boltPath(from, heading + (random() < 0.5 ? -1 : 1) * (0.5 + random() * 0.9), length * (0.25 + random() * 0.4), big ? 6 : 4, inner, outer);
      branches.push(twig);
      if (random() < 0.3 && twig.length > 2) branches.push(boltPath(twig[1], heading + (random() - 0.5) * 2.4, length * 0.18, 3, inner, outer));
    }
    return { born: now, life: big ? 380 + random() * 300 : 160 + random() * 240, main, branches, centreAt: main[Math.floor(main.length / 2)],
      flicker: random() * 1000, big, reach: length };
  }
  /** One jagged line: `steps` kinked steps from `from` roughly along `heading`, stopping if it would leave the storm zone. */
  function boltPath(from, heading, length, steps, inner, outer) {
    const points = [{ x: from.x, y: from.y }];
    const stepLength = length / steps;
    let x = from.x, y = from.y;
    for (let step = 0; step < steps; step++) {
      const turn = heading + (random() - 0.5) * 1.6;                // sharp kinks either way
      const nextX = x + Math.cos(turn) * stepLength * (0.6 + random() * 0.8), nextY = y + Math.sin(turn) * stepLength * (0.6 + random() * 0.8);
      if (zoneOf(nextX, nextY) !== 'storm') break;                    // stays in the storm zone
      x = nextX; y = nextY;
      points.push({ x, y });
    }
    return points;
  }
  /** A random point of zone `name` inside the visible box, or null. */
  function pointIn(box, name) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const x = box.left + random() * (box.right - box.left), y = box.top + random() * (box.bottom - box.top);
      if (zoneOf(x, y) === name) return { x, y };
    }
    return null;
  }
  /** The share of the visible box that is zone `name` (a few samples a frame). */
  function shareOf(box, name) {
    let inside = 0;
    for (let sample = 0; sample < 48; sample++) {
      const x = box.left + random() * (box.right - box.left), y = box.top + random() * (box.bottom - box.top);
      if (zoneOf(x, y) === name) inside++;
    }
    return inside / 48;
  }
  let boltDebt = 0;
  /** Strikes new bolts in the visible part of the storm zone (a steady number per screen pixel of it per second), then draws every live bolt with its flash. */
  function drawStorm(now, unit, box, elapsed) {
    // a lot of small strikes where you are looking: a steady number per second for each screen pixel of storm zone on screen
    const screenArea = ((box.right - box.left) * (box.bottom - box.top)) / (unit * unit) * shareOf(box, 'storm');
    boltDebt += Math.min(elapsed, 100) * 0.001 * screenArea / STORM_PIXELS_PER_BOLT;
    while (boltDebt >= 1 && bolts.length < 220) {
      boltDebt -= 1;
      const start = pointIn(box, 'storm');
      if (start) bolts.push(makeBolt(now, unit, start));
    }
    if (boltDebt > 4) boltDebt = 0;
    context.lineJoin = 'round'; context.lineCap = 'round';
    for (let index = bolts.length - 1; index >= 0; index--) {
      const bolt = bolts[index];
      const age = (now - bolt.born) / bolt.life;
      if (age >= 1) { bolts.splice(index, 1); continue; }
      // a quick strike, a flicker or two, then a fade
      const flicker = age < 0.6 ? (Math.sin((now + bolt.flicker) * 0.11) > -0.2 ? 1 : 0.3) : 1;
      const alpha = (age < 0.08 ? age / 0.08 : 1 - (age - 0.08) / 0.92) * flicker;
      // the flash around it (the cloud lit from inside), flickering with the bolt
      const flash = bolt.reach * (bolt.big ? 2.2 : 1.6) * (0.85 + 0.3 * random());
      context.globalAlpha = (bolt.big ? 0.55 : 0.4) * alpha;
      context.drawImage(flashSprite, bolt.centreAt.x - flash, bolt.centreAt.y - flash, flash * 2, flash * 2);
      context.globalAlpha = 1;
      const size = bolt.big ? 1 : 0.55;
      for (const [path, weight] of [[bolt.main, 1], ...bolt.branches.map((branch) => [branch, 0.55])]) {
        if (path.length < 2) continue;
        context.beginPath();
        path.forEach((point, pointIndex) => (pointIndex ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y)));
        context.strokeStyle = `rgba(255, 200, 120, ${0.3 * alpha * weight})`; context.lineWidth = 5 * unit * weight * size; context.stroke();   // glow
        context.strokeStyle = `rgba(255, 250, 235, ${0.95 * alpha * weight})`; context.lineWidth = 1.4 * unit * weight * size; context.stroke();   // the bolt
      }
    }
  }

  // ---------------------------------------------------------------- radiation: slow rings and tiny sparkles
  let sparkleDebt = 0;
  /** Starts a slow ring now and then and new sparkles in the visible part of the radiation zone, then draws the rings and the sparkles. */
  function drawRadiation(now, unit, box, elapsed) {
    // (user: "the lightning effects amplify as I zoom in, but the radiation effects don't") tiny sparkles struck where you are looking,
    // a steady number per second for each screen pixel of radiation zone on screen (denser than the lightning), sized on screen
    const screenArea = ((box.right - box.left) * (box.bottom - box.top)) / (unit * unit) * shareOf(box, 'radiation');
    sparkleDebt += Math.min(elapsed, 100) * 0.001 * screenArea / RADIATION_PIXELS_PER_SPARKLE;
    while (sparkleDebt >= 1 && sparkles.length < 1400) {
      sparkleDebt -= 1;
      const at = pointIn(box, 'radiation');
      if (at) sparkles.push({ x: at.x, y: at.y, born: now, life: 220 + random() * 520, size: (0.7 + random() * 1.3) * unit,
        tint: random() < 0.6 ? [210, 255, 180] : [255, 185, 240] });
    }
    if (sparkleDebt > 6) sparkleDebt = 0;
    if (now >= nextPulse) { pulses.push({ born: now, life: 9000 + random() * 3500, seed: random() * 100 }); nextPulse = now + 4500 + random() * 3500; }   // slow, now and then
    const span = radii.radiation - radii.core;
    for (let index = pulses.length - 1; index >= 0; index--) {
      const pulse = pulses[index];
      const age = (now - pulse.born) / pulse.life;
      if (age >= 1) { pulses.splice(index, 1); continue; }
      const radius = radii.core + span * age;
      const alpha = Math.sin(age * Math.PI) * 0.18;
      context.beginPath();
      for (let step = 0; step <= 96; step++) {
        const angle = (step / 96) * Math.PI * 2;
        const wobble = Math.sin(angle * 7 + pulse.seed + now * 0.0005) * span * 0.012 + Math.sin(angle * 13 - now * 0.0008 + pulse.seed) * span * 0.008;
        const x = centre.x + Math.cos(angle) * (radius + wobble), y = centre.y + Math.sin(angle) * (radius + wobble);
        if (step) context.lineTo(x, y); else context.moveTo(x, y);
      }
      context.strokeStyle = `rgba(210, 255, 190, ${alpha})`; context.lineWidth = 2.2 * unit; context.stroke();
      context.strokeStyle = `rgba(255, 150, 240, ${alpha * 0.6})`; context.lineWidth = 9 * unit; context.stroke();
    }
    for (let index = sparkles.length - 1; index >= 0; index--) {
      const sparkle = sparkles[index];
      const age = (now - sparkle.born) / sparkle.life;
      if (age >= 1) { sparkles.splice(index, 1); continue; }
      const alpha = Math.sin(age * Math.PI) * (0.6 + 0.4 * Math.sin(now * 0.05 + sparkle.x));   // up, a flicker, gone
      const size = sparkle.size * (0.8 + 0.4 * alpha);
      context.fillStyle = `rgba(${sparkle.tint[0]}, ${sparkle.tint[1]}, ${sparkle.tint[2]}, ${Math.max(0, alpha) * 0.95})`;
      context.fillRect(sparkle.x - size / 2, sparkle.y - size / 2, size, size);
    }
  }

  // ---------------------------------------------------------------- core: the bulge and its stars
  function drawCore(now, unit) {
    const core = radii.core, beat = 0.5 + 0.5 * Math.sin(now * 0.0009);
    // the bulge: white-hot centre, gold, amber, fading out to the ring's edge
    const bulge = context.createRadialGradient(centre.x, centre.y, 0, centre.x, centre.y, core);
    bulge.addColorStop(0, `rgba(255, 252, 240, ${0.92})`);
    bulge.addColorStop(0.08, `rgba(255, 238, 190, ${0.75 + 0.1 * beat})`);
    bulge.addColorStop(0.3, `rgba(255, 196, 110, ${0.5 + 0.06 * beat})`);
    bulge.addColorStop(0.65, 'rgba(210, 120, 60, 0.24)');
    bulge.addColorStop(1, 'rgba(120, 60, 30, 0)');
    context.fillStyle = bulge;
    context.fillRect(centre.x - core, centre.y - core, core * 2, core * 2);
    // the orbiting stars
    for (const star of coreStars) {
      const angle = star.angle + now * star.speed;
      const x = centre.x + Math.cos(angle) * star.radius, y = centre.y + Math.sin(angle) * star.radius * star.squash;
      const size = star.size * unit;
      context.globalAlpha = 0.55 + 0.45 * Math.sin(now * 0.004 + star.twinkle);
      context.fillStyle = star.colour;
      context.fillRect(x - size / 2, y - size / 2, size, size);
    }
    context.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- the loop
  /** Clip to a zone: inside `outer`'s edge, outside `inner`'s (zone names), each pulled in by `inset` so nothing spills into a blank hex. */
  function clip(outer, inner) {
    if (zonePaths) { context.clip(zonePaths[outer], 'evenodd'); return; }   // the zone's hex outline (traced once by the page)
    // a zone edge as a closed curve (only when the page gives no traced hex outlines), moved outward by `grow`
    const outline = (name, grow) => {
      for (let step = 0; step <= 240; step++) {
        const theta = (step / 240) * Math.PI * 2, radius = edgeAt(name, theta) + grow;
        const x = centre.x + Math.cos(theta) * radius, y = centre.y + Math.sin(theta) * radius;
        if (step) context.lineTo(x, y); else context.moveTo(x, y);
      }
      context.closePath();
    };
    context.beginPath();
    outline(outer, -inset);
    if (inner) outline(inner, inset);
    context.clip('evenodd');
  }
  /** The animation loop: about 30 paints a second (requestAnimationFrame stops by itself while the tab is hidden). */
  function frame(now) {
    frameRequest = requestAnimationFrame(frame);
    if (now - last < FRAME_MS) return;
    const elapsed = last ? now - last : FRAME_MS;
    last = now;
    paint(now, elapsed);
  }
  /** Clears the layer and, when on and the rings are big enough on screen, draws the three effects, each clipped to its zone. */
  function paint(now = performance.now(), elapsed = 0) {
    const view = getView();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (!on || radii.storm * view.scale < MIN_RING_PIXELS) return;
    context.setTransform(view.scale * view.pixelRatio, 0, 0, view.scale * view.pixelRatio, view.x * view.pixelRatio, view.y * view.pixelRatio);
    const unit = 1 / view.scale;                                      // one screen pixel in map units
    const box = { left: -view.x / view.scale, top: -view.y / view.scale };
    box.right = box.left + canvas.clientWidth / view.scale; box.bottom = box.top + canvas.clientHeight / view.scale;
    context.save(); clip('storm', 'radiation'); drawStorm(now, unit, box, elapsed); context.restore();
    context.save(); clip('radiation', 'core'); drawRadiation(now, unit, box, elapsed); context.restore();
    context.save(); clip('core', null); drawCore(now, unit); context.restore();
  }
  /** Turns the effects on (starts the loop) or off (stops it and clears the layer). */
  function setEnabled(value) {
    on = Boolean(value);
    if (on && !frameRequest) frameRequest = requestAnimationFrame(frame);
    if (!on) { cancelAnimationFrame(frameRequest); frameRequest = 0; paint(); }
  }
  resize();
  setEnabled(on);
  return { setEnabled, resize, redraw: () => paint() };
}
