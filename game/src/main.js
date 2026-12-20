// Emberline Circuit — thread ten golden gates up a desert canyon at
// sunset, then land back on the strip before the light goes.
// Mouse or arrows steer; W/S works the throttle; C swaps chase/cockpit.

import { RUNWAY, ringCourse, townCenter, clamp } from './world.js';
import {
  createAircraft, airStart, stepFlight, ringCrossing, altitudeAgl,
} from './flight.js';
import {
  VIEW, makeCamera, projectWorld, drawSky, drawFarMesas, drawTerrain,
  drawRiver, drawRunway, drawTown, drawTrees, drawRings, drawClouds,
  drawAircraftChase, drawCockpitFrame, drawParticles,
} from './render.js';
import {
  drawCompass, drawFlightTapes, drawHorizon, drawQuadrant, drawMinimap,
  drawScoreboard, drawTargetCue, drawMessage, drawWarnings,
  drawCockpitPanel, drawMenu, drawPause, drawEndScreen,
} from './hud.js';
import {
  initAudio, setMuted, isMuted, updateEngine, ringChime, missBuzz,
  touchdownThump, crashNoise, stallHorn,
} from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');

const DIFFICULTY = [
  null,
  { name: 'CALM DUSK', time: 310, wind: 0.8 },
  { name: 'CANYON BREEZE', time: 262, wind: 4.2 },
  { name: 'EMBER STORM', time: 218, wind: 8.0 },
];

const game = {
  state: 'menu',           // menu | flying | paused | ended
  difficulty: 1,
  difficultyName: DIFFICULTY[1].name,
  level: 1,
  score: 0,
  gatePoints: 0,
  timeBonus: 0,
  landingScore: 0,
  landingWord: '',
  timeLeft: DIFFICULTY[1].time,
  rings: ringCourse(1),
  nextRing: 0,
  camera: 'chase',
  message: '',
  messageSub: '',
  messageAt: -10,
  won: false,
  endTitle: '',
  endReason: '',
  landed: false,
  shotMode: false,
};

let plane = createAircraft();
let particles = [];
let time = 0;
let lastStamp = performance.now();
let hornTimer = 0;

const keys = new Set();
const mouse = { x: 0, y: 0, active: false, lastMove: -10 };
const input = { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0, pitchHeld: false };

// ------------------------------------------------------------- messages
function say(text, sub = '') {
  game.message = text;
  game.messageSub = sub;
  game.messageAt = time;
}

// ------------------------------------------------------------ lifecycle
function startCircuit(level) {
  game.level = level;
  game.score = 0;
  game.gatePoints = 0;
  game.timeBonus = 0;
  game.landingScore = 0;
  game.landingWord = '';
  game.rings = ringCourse(level);
  game.nextRing = 0;
  game.landed = false;
  game.won = false;
  const d = DIFFICULTY[game.difficulty];
  game.difficultyName = d.name;
  game.timeLeft = Math.max(150, d.time - (level - 1) * 18);
  plane = createAircraft();
  particles = [];
  game.state = 'flying';
  say('ROLL FOR TAKEOFF', 'Full throttle (W), ease back at 70 knots — gate 1 is north');
}

function endFlight(won, title, reason) {
  game.state = 'ended';
  game.won = won;
  game.endTitle = title;
  game.endReason = reason;
  updateEngine(0, 0, false);
}

function windNow() {
  const base = DIFFICULTY[game.difficulty].wind + (game.level - 1) * 0.9;
  const gust = game.difficulty === 3 ? Math.sin(time * 0.7) * 2.6 : Math.sin(time * 0.4) * 0.8;
  return { x: base + gust, z: Math.sin(time * 0.23) * base * 0.35 };
}

// ---------------------------------------------------------------- input
function readInput() {
  let pitch = 0, roll = 0, yaw = 0, throttleDelta = 0;
  if (keys.has('ArrowUp')) pitch += 1;
  if (keys.has('ArrowDown')) pitch -= 1;
  if (keys.has('ArrowLeft')) roll -= 1;
  if (keys.has('ArrowRight')) roll += 1;
  if (keys.has('KeyA')) yaw -= 1;
  if (keys.has('KeyD')) yaw += 1;
  if (keys.has('KeyW') || keys.has('ShiftLeft') || keys.has('ShiftRight')) throttleDelta += 0.55;
  if (keys.has('KeyS') || keys.has('ControlLeft') || keys.has('ControlRight')) throttleDelta -= 0.7;
  const mouseFresh = mouse.active && time - mouse.lastMove < 6;
  if (mouseFresh && pitch === 0 && roll === 0) {
    roll = clamp(mouse.x * 1.25, -1, 1);
    pitch = clamp(-mouse.y * 1.15, -1, 1);
    if (Math.abs(roll) < 0.06) roll = 0;
    if (Math.abs(pitch) < 0.06) pitch = 0;
  }
  input.pitch = pitch;
  input.roll = roll;
  input.yaw = yaw;
  input.throttleDelta = throttleDelta;
  input.pitchHeld = pitch !== 0;
  plane.braking = keys.has('KeyB') || keys.has('Space');
}

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  initAudio();
  if (game.state === 'menu') {
    if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
      game.difficulty = Number(e.code.slice(-1));
      game.difficultyName = DIFFICULTY[game.difficulty].name;
    }
    if (e.code === 'Enter' || e.code === 'Space') startCircuit(1);
    return;
  }
  if (game.state === 'ended') {
    if (e.code === 'Enter' || e.code === 'KeyR') startCircuit(game.won ? game.level + 1 : game.level);
    return;
  }
  switch (e.code) {
    case 'KeyP': case 'Escape':
      game.state = game.state === 'paused' ? 'flying' : 'paused';
      break;
    case 'KeyR': startCircuit(game.level); break;
    case 'KeyC': game.camera = game.camera === 'chase' ? 'cockpit' : 'chase'; break;
    case 'KeyM': say(setMuted(!isMuted()) ? 'SOUND OFF' : 'SOUND ON'); break;
    case 'KeyG':
      if (!plane.onGround) {
        plane.gearDown = !plane.gearDown;
        say(plane.gearDown ? 'GEAR DOWN' : 'GEAR UP');
      }
      break;
    case 'KeyF':
      plane.flaps = (plane.flaps + 1) % 3;
      say(plane.flaps ? `FLAPS ${plane.flaps}` : 'FLAPS UP');
      break;
    default: break;
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
  mouse.active = true;
  mouse.lastMove = time;
});
canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  const rect = canvas.getBoundingClientRect();
  const px = ((e.clientX - rect.left) / rect.width) * VIEW.w;
  const py = ((e.clientY - rect.top) / rect.height) * VIEW.h;
  if (game.state === 'menu') {
    if (py > 546 && py < 600) {
      const idx = Math.floor((px - (VIEW.w / 2 - 360)) / 248);
      if (idx >= 0 && idx <= 2) {
        game.difficulty = idx + 1;
        game.difficultyName = DIFFICULTY[game.difficulty].name;
        return;
      }
    }
    startCircuit(1);
  } else if (game.state === 'ended') {
    startCircuit(game.won ? game.level + 1 : game.level);
  }
});

// Fit the 1280x800 stage into the window, keeping the aspect.
function fitStage() {
  const scale = Math.min(window.innerWidth / VIEW.w, window.innerHeight / VIEW.h);
  canvas.style.width = `${Math.floor(VIEW.w * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW.h * scale)}px`;
}
window.addEventListener('resize', fitStage);
fitStage();

// -------------------------------------------------------------- particles
function spawnParticles(dt) {
  if (game.state !== 'flying') return;
  if (plane.speed > 66 && !plane.onGround) {
    for (let i = 0; i < 2; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      particles.push({
        kind: 'streak',
        x: VIEW.w / 2 + side * (240 + Math.random() * 380),
        y: VIEW.h / 2 + (Math.random() - 0.5) * 520,
        vx: side * (420 + plane.speed * 5),
        vy: (Math.random() - 0.5) * 90,
        life: 0.55,
      });
    }
  }
  if (plane.throttle > 0.25) {
    particles.push({
      kind: 'puff', col: '210,190,175',
      x: VIEW.w / 2 + (Math.random() - 0.5) * 60,
      y: VIEW.h * 0.72 + Math.random() * 30,
      vx: (Math.random() - 0.5) * 40, vy: 90 + Math.random() * 60,
      r: 5 + Math.random() * 9, life: 0.8,
    });
  }
  if (plane.onGround && plane.speed > 16) {
    particles.push({
      kind: 'puff', col: '216,164,106',
      x: VIEW.w / 2 + (Math.random() - 0.5) * 340,
      y: VIEW.h * 0.86 + Math.random() * 40,
      vx: (Math.random() - 0.5) * 120, vy: 40 + Math.random() * 50,
      r: 10 + Math.random() * 20, life: 0.9,
    });
  }
  for (const p of particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.r) p.r += dt * 16;
  }
  particles = particles.filter((p) => p.life > 0).slice(-260);
}

function ringBurst() {
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2;
    particles.push({
      kind: 'puff', col: i % 3 ? '255,217,77' : '255,150,70',
      x: VIEW.w / 2, y: VIEW.h / 2 - 36,
      vx: Math.cos(a) * (190 + Math.random() * 220),
      vy: Math.sin(a) * (150 + Math.random() * 180),
      r: 3 + Math.random() * 5, life: 0.95,
    });
  }
}

// -------------------------------------------------------------- gameplay
function update(dt) {
  if (game.state !== 'flying' || game.shotMode) return;
  readInput();
  const prev = { x: plane.x, y: plane.y, z: plane.z };
  const events = stepFlight(plane, input, dt, windNow());
  game.timeLeft -= dt;

  for (const ev of events) {
    if (ev === 'liftoff') say('AIRBORNE', 'Gear up (G) — follow the gold gate');
    if (ev === 'crash') {
      crashNoise();
      endFlight(false, 'DOWN IN THE CANYON', plane.crashReason);
      return;
    }
    if (ev === 'touchdown-strip' || ev === 'touchdown-rough') {
      const v = plane.lastTouchdown;
      touchdownThump(v.sink > 2.4);
      if (game.nextRing >= game.rings.length && v.onStrip) {
        game.landed = true;
        game.landingScore = v.score;
        game.landingWord = v.word;
        say(v.word, 'Roll her out and stop on the strip');
      } else if (v.onStrip) {
        say('TOUCHDOWN', 'Gates still open — throttle up and go again');
      } else {
        say('ROUGH FIELD', 'She survived it. Take off and find the strip');
      }
    }
  }

  // Gate threading.
  const ring = game.rings[game.nextRing];
  if (ring && !plane.onGround) {
    const crossing = ringCrossing(prev, plane, ring);
    if (crossing && crossing.hit) {
      ring.passed = true;
      game.nextRing += 1;
      const points = 1000 + crossing.bonus;
      game.gatePoints += points;
      game.score += points;
      ringChime(crossing.bonus > 320);
      ringBurst();
      if (game.nextRing >= game.rings.length) {
        say('ALL GATES CLEAR', 'Bring her home — land on the strip, gear down');
      } else {
        say(`GATE ${ring.index + 1} CLEAR  +${points}`,
          crossing.bonus > 320 ? 'Dead centre. Beautiful.' : `Gate ${game.nextRing + 1} is lit gold`);
      }
    } else if (crossing && !crossing.hit && crossing.dist < ring.r * 2.6) {
      missBuzz();
      say('MISSED THE GATE', 'Circle back and thread it through the middle');
    }
  }

  // Win: home, stopped, on the asphalt.
  if (game.landed && plane.onGround && plane.speed < 6) {
    game.timeBonus = Math.round(Math.max(0, game.timeLeft) * 12);
    game.score += game.timeBonus + game.landingScore;
    endFlight(true, 'HOME BEFORE DARK',
      `Level ${game.level} complete with ${Math.ceil(game.timeLeft)} seconds of light to spare.`);
    return;
  }
  if (game.timeLeft <= 0) {
    endFlight(false, 'THE LIGHT WENT', 'Dusk swallowed the canyon. The gates will keep until tomorrow.');
    return;
  }
  if (plane.stallBuffet > 0.4) {
    hornTimer -= dt;
    if (hornTimer <= 0) { stallHorn(true); hornTimer = 0.42; }
  }
  updateEngine(plane.throttle, plane.speed, true);
  spawnParticles(dt);
}

// --------------------------------------------------------------- drawing
function currentTarget() {
  if (game.nextRing < game.rings.length) return game.rings[game.nextRing];
  return { x: RUNWAY.cx, y: RUNWAY.elev + 30, z: RUNWAY.cz };
}

function draw() {
  const cam = makeCamera(plane, game.camera, time);
  const dusk = game.state === 'flying' ? clamp(1 - game.timeLeft / 310, 0, 1) : 0.25;
  drawSky(ctx, cam, time, dusk);
  drawFarMesas(ctx, cam, plane);
  drawTerrain(ctx, cam, plane);
  drawRiver(ctx, cam, plane, time);
  drawRunway(ctx, cam, time);
  drawTown(ctx, cam, plane);
  drawTrees(ctx, cam, plane);
  drawRings(ctx, cam, game.rings, game.nextRing, time);
  drawClouds(ctx, cam, plane, time);

  if (game.camera === 'cockpit' && game.state !== 'menu') {
    drawCockpitFrame(ctx, plane);
  } else {
    drawAircraftChase(ctx, plane, input, time);
  }
  drawParticles(ctx, particles);

  if (game.state === 'menu') {
    drawMenu(ctx, game, time);
    return;
  }
  drawCompass(ctx, plane);
  drawFlightTapes(ctx, plane);
  drawHorizon(ctx, plane);
  drawScoreboard(ctx, game);
  if (game.camera !== 'cockpit') drawMinimap(ctx, plane, game.rings, game.nextRing);
  if (game.camera === 'cockpit') drawCockpitPanel(ctx, plane, input);
  else drawQuadrant(ctx, plane, isMuted());
  const target = currentTarget();
  drawTargetCue(ctx, plane, target, projectWorld(cam, target.x, target.y, target.z));
  const age = time - game.messageAt;
  const msgAlpha = game.shotMode ? 1 : age < 3.4 ? Math.min(1, (3.4 - age) / 0.7) : 0;
  drawMessage(ctx, game.message, game.messageSub, msgAlpha);
  drawWarnings(ctx, plane, time);
  if (game.state === 'paused') drawPause(ctx);
  if (game.state === 'ended') drawEndScreen(ctx, game);
}

function frame(stamp) {
  const dt = Math.min(0.05, (stamp - lastStamp) / 1000 || 0.016);
  lastStamp = stamp;
  time += dt;
  if (game.shotMode) plane.propAngle = (plane.propAngle + dt * 30) % (Math.PI * 2);
  if (game.state === 'menu') {
    plane.heading += dt * 0.045;
    plane.roll = 0.3 + Math.sin(time * 0.35) * 0.12;
    plane.propAngle = (plane.propAngle + dt * 34) % (Math.PI * 2);
  }
  update(dt);
  draw();
  requestAnimationFrame(frame);
}

// --------------------------------------------------------- shot scenes
// Deterministic tableaux for the entry screenshots (?shot=chase etc.),
// rendered by the game's own code exactly as in play.
function setupShot(name) {
  game.shotMode = true;
  game.state = 'flying';
  game.score = 3250;
  game.gatePoints = 3250;
  game.timeLeft = 196;
  const tc = townCenter();
  if (name === 'chase') {
    const ring = game.rings[0];
    plane = airStart(ring);
    plane.z = ring.z + 505;
    plane.y = ring.y + 16;
    plane.speed = 66;
    game.camera = 'chase';
    say('GATE 1 — THREAD THE GOLD', 'Ten gates up the canyon, then land her home');
  } else if (name === 'cockpit') {
    game.rings.forEach((r) => { r.passed = true; });
    game.nextRing = game.rings.length;
    game.score = 12480;
    plane = createAircraft();
    plane.x = RUNWAY.cx - 30;
    plane.y = RUNWAY.elev + 122;
    plane.z = RUNWAY.cz + 1010;
    plane.heading = 0.02;
    plane.pitch = -0.07;
    plane.speed = 47;
    plane.throttle = 0.34;
    plane.flaps = 2;
    plane.onGround = false;
    game.camera = 'cockpit';
    say('SHORT FINAL', 'Gear down, flaps set — the strip is yours');
  } else if (name === 'bank') {
    game.rings[0].passed = true;
    game.rings[1].passed = true;
    game.rings[2].passed = true;
    game.nextRing = 3;
    game.score = 4980;
    const ring = game.rings[3];
    plane = airStart(ring);
    plane.x = tc.x - 620;
    plane.y = ring.y + 96;
    plane.z = ring.z + 980;
    plane.heading = 0.42;
    plane.roll = 0.72;
    plane.pitch = 0.05;
    plane.speed = 71;
    input.roll = 0.8;
    game.camera = 'chase';
    say('BANKING OVER EMBER TOWN', 'Gate 4 hangs over the rooftops');
  } else if (name === 'final') {
    game.rings.forEach((r) => { r.passed = true; });
    game.nextRing = game.rings.length;
    game.score = 12480;
    plane = createAircraft();
    plane.x = RUNWAY.cx + 150;
    plane.y = RUNWAY.elev + 96;
    plane.z = RUNWAY.cz + 1060;
    plane.heading = -0.13;
    plane.pitch = -0.09;
    plane.roll = 0.1;
    plane.speed = 44;
    plane.throttle = 0.28;
    plane.flaps = 2;
    plane.onGround = false;
    game.camera = 'chase';
    say('ALL GATES CLEAR', 'Bring her home before dark');
  }
  game.messageAt = time;
}

const shot = new URLSearchParams(window.location.search).get('shot');
if (shot) setupShot(shot);
else {
  // Menu backdrop: a slow scenic orbit over the gorge.
  const ring = game.rings[2];
  plane = airStart(ring);
  plane.y = ring.y + 120;
  plane.roll = 0.3;
  plane.heading = 0.3;
}

window.__emberline = { game, get plane() { return plane; }, startCircuit, altitudeAgl };
requestAnimationFrame(frame);
