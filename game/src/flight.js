// The aeroplane: a forgiving but honest little tail-dragger. Thrust fights
// drag, lift grows with speed and angle, banked wings turn the nose, and
// asking for too much pitch at too little speed ends in a stall buffet.
// Pure state in, pure state out — the test bench flies it headlessly.

import { RUNWAY, terrainHeight, onRunway, clamp } from './world.js';

export const LIMITS = {
  maxSpeed: 118,        // m/s, full throttle level
  stallSpeed: 27,       // m/s, clean
  rotateSpeed: 34,
  gearDragSpeed: 96,
  maxPitch: 0.62,       // rad
  maxRoll: 1.15,
};

export function createAircraft() {
  return {
    x: RUNWAY.cx, y: RUNWAY.elev + 2.2, z: RUNWAY.cz + RUNWAY.halfLen - 90,
    heading: 0, pitch: 0, roll: 0,
    speed: 0, throttle: 0, vspeed: 0,
    gearDown: true, flaps: 0, braking: false,
    onGround: true, crashed: false, crashReason: '',
    propAngle: 0, gForce: 1, stallBuffet: 0,
  };
}

export function airStart(ring) {
  const a = createAircraft();
  a.x = ring.x; a.y = ring.y + 30; a.z = ring.z + 1500;
  a.speed = 62; a.throttle = 0.72; a.gearDown = false; a.onGround = false;
  return a;
}

export function headingDeg(a) {
  const d = (a.heading * 180) / Math.PI;
  return ((d % 360) + 360) % 360;
}

export function altitudeAgl(a) {
  return a.y - terrainHeight(a.x, a.z);
}

// One physics step. input: {pitch, roll, yaw} in -1..1, throttleDelta,
// wind: {x, z} m/s. Returns events that happened this step.
export function stepFlight(a, input, dt, wind = { x: 0, z: 0 }) {
  const events = [];
  if (a.crashed) return events;
  dt = Math.min(dt, 0.05);

  a.throttle = clamp(a.throttle + (input.throttleDelta || 0) * dt, 0, 1);
  a.propAngle = (a.propAngle + dt * (4 + a.throttle * 46)) % (Math.PI * 2);

  // --- attitude -------------------------------------------------------
  const authority = clamp(a.speed / 55, 0.18, 1);
  const pitchRate = input.pitch * 0.85 * authority;
  a.pitch = clamp(a.pitch + pitchRate * dt, -LIMITS.maxPitch, LIMITS.maxPitch);
  if (!input.pitchHeld) a.pitch += (0 - a.pitch) * Math.min(1, dt * 0.55);
  const rollTarget = input.roll * LIMITS.maxRoll;
  a.roll += (rollTarget - a.roll) * Math.min(1, dt * 3.4);
  a.heading += (input.yaw * 0.32 * authority +
    Math.tan(a.roll) * 9.81 / Math.max(a.speed, 24)) * dt * (a.onGround ? 0.12 : 1);
  a.gForce = 1 / Math.max(0.35, Math.cos(a.roll)) +
    (input.pitch > 0 ? input.pitch * clamp(a.speed / 90, 0, 1) * 0.9 : 0);

  // --- energy ---------------------------------------------------------
  const flapLift = a.flaps * 5;
  const stallAt = LIMITS.stallSpeed - flapLift;
  const stalled = !a.onGround && a.speed < stallAt && a.pitch > 0.05;
  a.stallBuffet = stalled ? Math.min(1, a.stallBuffet + dt * 3) : Math.max(0, a.stallBuffet - dt * 2.4);

  const thrust = a.throttle * 15.5;
  const parasite = 0.00118 * a.speed * a.speed * (a.gearDown ? 1.22 : 1) * (1 + a.flaps * 0.55);
  const gravityAlong = -Math.sin(a.pitch) * 9.81 * (a.onGround ? 0.25 : 1);
  let accel = thrust - parasite + gravityAlong;
  if (a.onGround) {
    accel -= a.braking ? 7.5 : 0.55;              // brakes / rolling drag
    if (a.speed <= 0 && accel < 0) accel = 0;
  }
  a.speed = clamp(a.speed + accel * dt, 0, LIMITS.maxSpeed + 26);

  // --- velocity -------------------------------------------------------
  const liftFactor = clamp((a.speed - stallAt * 0.72) / 26, 0, 1);
  let climb = Math.sin(a.pitch) * a.speed * liftFactor;
  if (stalled) climb -= (stallAt - a.speed) * 0.85 + 4;
  if (!a.onGround && a.speed < stallAt && a.pitch <= 0.05) climb -= 2.2;
  a.vspeed += (climb - a.vspeed) * Math.min(1, dt * 2.6);

  const groundHere = terrainHeight(a.x, a.z);
  if (a.onGround) {
    a.y = groundHere + 2.2;
    a.vspeed = 0;
    a.pitch = Math.max(0, a.pitch - dt * 0.4) * (a.speed > LIMITS.rotateSpeed ? 1 : 0.25);
    if (a.speed > LIMITS.rotateSpeed && input.pitch > 0.25) {
      a.onGround = false;
      a.vspeed = 2.4;
      events.push('liftoff');
    }
  }

  const fwdX = Math.sin(a.heading), fwdZ = -Math.cos(a.heading);
  const groundSpeed = a.speed * Math.cos(a.pitch * liftFactor);
  a.x += (fwdX * groundSpeed + wind.x * (a.onGround ? 0 : 1)) * dt;
  a.z += (fwdZ * groundSpeed + wind.z * (a.onGround ? 0 : 1)) * dt;
  if (!a.onGround) a.y += a.vspeed * dt;

  // --- ground contact -------------------------------------------------
  const groundNow = terrainHeight(a.x, a.z);
  if (!a.onGround && a.y <= groundNow + 2.2) {
    const verdict = gradeTouchdown(a, groundNow);
    if (verdict.crash) {
      a.crashed = true;
      a.crashReason = verdict.reason;
      a.y = groundNow + 1.2;
      events.push('crash');
    } else {
      a.onGround = true;
      a.y = groundNow + 2.2;
      events.push(verdict.onStrip ? 'touchdown-strip' : 'touchdown-rough');
      a.lastTouchdown = verdict;
    }
    a.vspeed = 0;
  }
  if (a.onGround && Math.abs(a.roll) > 0.5 && a.speed > 18) {
    a.crashed = true;
    a.crashReason = 'A wingtip dug in and she ground-looped.';
    events.push('crash');
  }
  return events;
}

// Judge a touchdown: sink rate, bank, gear, and whether it is the strip.
export function gradeTouchdown(a, groundY) {
  const onStrip = onRunway(a.x, a.z, 6) && Math.abs(groundY - RUNWAY.elev) < 4;
  const sink = -a.vspeed;
  if (!a.gearDown && onStrip) return { crash: true, reason: 'Belly landing — the gear was still up.', onStrip };
  if (sink > 7.5) return { crash: true, reason: 'She arrived far too fast vertically.', onStrip };
  if (Math.abs(a.roll) > 0.42) return { crash: true, reason: 'A wing dropped at the flare.', onStrip };
  if (!onStrip && sink > 3.2) return { crash: true, reason: 'Rough ground, hard arrival.', onStrip };
  if (!onStrip && a.speed > 52) return { crash: true, reason: 'Too fast for the rough stuff.', onStrip };
  let score = 1000;
  score -= Math.max(0, sink - 0.6) * 130;
  score -= Math.abs(a.roll) * 420;
  score -= Math.max(0, a.speed - 44) * 9;
  if (!onStrip) score -= 380;
  const centre = onStrip ? Math.abs(a.x - RUNWAY.cx) / RUNWAY.halfWid : 1;
  score -= centre * 160;
  score = Math.round(clamp(score, 60, 1000));
  const word = score >= 880 ? 'GREASED IT' : score >= 700 ? 'SMOOTH' :
               score >= 480 ? 'FIRM' : score >= 260 ? 'ROUGH' : 'SURVIVED IT';
  return { crash: false, onStrip, score, word, sink };
}

// Did the aircraft thread the gate this step? Segment vs ring plane.
export function ringCrossing(prev, now, ring) {
  const side = (p) => p.z - ring.z;
  const s0 = side(prev), s1 = side(now);
  if ((s0 > 0 && s1 > 0) || (s0 < 0 && s1 < 0) || s0 === s1) return null;
  const t = s0 / (s0 - s1);
  const cx = prev.x + (now.x - prev.x) * t;
  const cy = prev.y + (now.y - prev.y) * t;
  const dist = Math.hypot(cx - ring.x, cy - ring.y);
  if (dist > ring.r) return { hit: false, dist };
  const centred = 1 - dist / ring.r;
  return { hit: true, dist, bonus: Math.round(centred * centred * 500) };
}
