// Software-3D renderer on a 2D canvas: a pinhole camera, painter-sorted
// polygons clipped at the near plane, and a golden-hour palette. The
// canyon walls carry strata bands, the river catches the sun, and the
// little aeroplane is drawn large in frame so she reads at a glance.

import {
  RUNWAY, riverCenterX, terrainHeight, townBlocks, townCenter,
  treesInCell, cloudField, onRunway, clamp,
} from './world.js';

export const VIEW = { w: 1280, h: 800, focal: 900 };
const SUN_DIR = norm3(-0.56, 0.17, -0.81); // low in the northwest, in frame heading home

function norm3(x, y, z) {
  const m = Math.hypot(x, y, z) || 1;
  return { x: x / m, y: y / m, z: z / m };
}

// Camera basis from heading / pitch / roll (roll damped so the horizon
// still tells the truth while the wings do the talking).
export function makeCamera(plane, mode, time) {
  const shake = plane.stallBuffet * 0.012;
  const h = plane.heading;
  const p = mode === 'cockpit' ? plane.pitch : plane.pitch * 0.72;
  const cr = plane.roll * (mode === 'cockpit' ? 0.92 : 0.55) +
    Math.sin(time * 47) * shake;
  const fwd = norm3(Math.sin(h) * Math.cos(p), Math.sin(p), -Math.cos(h) * Math.cos(p));
  const right0 = { x: Math.cos(h), y: 0, z: Math.sin(h) };
  const up0 = {
    x: right0.y * fwd.z - right0.z * fwd.y,
    y: right0.z * fwd.x - right0.x * fwd.z,
    z: right0.x * fwd.y - right0.y * fwd.x,
  };
  const cosR = Math.cos(cr), sinR = Math.sin(cr);
  const right = {
    x: right0.x * cosR - up0.x * sinR,
    y: right0.y * cosR - up0.y * sinR,
    z: right0.z * cosR - up0.z * sinR,
  };
  const up = {
    x: right0.x * sinR + up0.x * cosR,
    y: right0.y * sinR + up0.y * cosR,
    z: right0.z * sinR + up0.z * cosR,
  };
  let pos;
  if (mode === 'cockpit') {
    pos = { x: plane.x, y: plane.y + 1.6, z: plane.z };
  } else {
    const back = 34, lift = 10.5;
    pos = {
      x: plane.x - Math.sin(h) * back,
      y: plane.y + lift - Math.sin(plane.pitch) * back * 0.4,
      z: plane.z + Math.cos(h) * back,
    };
    const floor = terrainHeight(pos.x, pos.z) + 4;
    if (pos.y < floor) pos.y = floor;
  }
  return { pos, fwd, right, up, mode };
}

function toCam(cam, x, y, z) {
  const dx = x - cam.pos.x, dy = y - cam.pos.y, dz = z - cam.pos.z;
  return {
    x: dx * cam.right.x + dy * cam.right.y + dz * cam.right.z,
    y: dx * cam.up.x + dy * cam.up.y + dz * cam.up.z,
    z: dx * cam.fwd.x + dy * cam.fwd.y + dz * cam.fwd.z,
  };
}

function project(c) {
  return {
    x: VIEW.w / 2 + (c.x / c.z) * VIEW.focal,
    y: VIEW.h / 2 - (c.y / c.z) * VIEW.focal,
    z: c.z,
  };
}

export function projectWorld(cam, x, y, z) {
  const c = toCam(cam, x, y, z);
  if (c.z < 2) return null;
  return project(c);
}

// Sutherland–Hodgman against the near plane, in camera space, so terrain
// sliding past the lens never streaks across the sky.
function clipNear(points) {
  const NEAR = 2.2;
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const cur = points[i];
    const prev = points[(i + points.length - 1) % points.length];
    const curIn = cur.z >= NEAR, prevIn = prev.z >= NEAR;
    if (curIn !== prevIn) {
      const t = (NEAR - prev.z) / (cur.z - prev.z);
      out.push({
        x: prev.x + (cur.x - prev.x) * t,
        y: prev.y + (cur.y - prev.y) * t,
        z: NEAR,
      });
    }
    if (curIn) out.push(cur);
  }
  return out;
}

function fillPoly(ctx, cam, worldPts, style) {
  const camPts = worldPts.map((p) => toCam(cam, p[0], p[1], p[2]));
  const clipped = clipNear(camPts);
  if (clipped.length < 3) return false;
  ctx.beginPath();
  clipped.forEach((c, i) => {
    const s = project(c);
    if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
  });
  ctx.closePath();
  ctx.fillStyle = style;
  ctx.fill();
  return true;
}

function strokePath(ctx, cam, worldPts, style, width) {
  ctx.beginPath();
  let started = false;
  for (const p of worldPts) {
    const c = toCam(cam, p[0], p[1], p[2]);
    if (c.z < 2.2) { started = false; continue; }
    const s = project(c);
    if (!started) { ctx.moveTo(s.x, s.y); started = true; }
    else ctx.lineTo(s.x, s.y);
  }
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.stroke();
}

// ------------------------------------------------------------------ sky
export function drawSky(ctx, cam, time, dusk = 0) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  g.addColorStop(0, dusk > 0.5 ? '#100c2e' : '#1d1a4e');
  g.addColorStop(0.30, '#43265e');
  g.addColorStop(0.50, '#8e3a5e');
  g.addColorStop(0.63, '#d95f3a');
  g.addColorStop(0.72, '#f79a4b');
  g.addColorStop(0.80, '#c96a44');
  g.addColorStop(1, '#7a4038');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);

  // Early stars up top, deterministic so they never twinkle-jump.
  ctx.fillStyle = 'rgba(255,244,214,0.8)';
  for (let i = 0; i < 130; i++) {
    const sx = ((i * 7919) % 1280);
    const sy = ((i * 104729) % 300);
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.7 + i * 1.7));
    ctx.globalAlpha = (1 - sy / 320) * 0.75 * tw;
    ctx.fillRect(sx, sy, i % 7 === 0 ? 2.4 : 1.4, i % 7 === 0 ? 2.4 : 1.4);
  }
  ctx.globalAlpha = 1;

  // The sun itself, with a fat warm halo, if it is in front of us.
  const sunPos = {
    x: cam.pos.x + SUN_DIR.x * 9000,
    y: cam.pos.y + SUN_DIR.y * 9000,
    z: cam.pos.z + SUN_DIR.z * 9000,
  };
  const sp = projectWorld(cam, sunPos.x, sunPos.y, sunPos.z);
  if (sp && sp.x > -500 && sp.x < VIEW.w + 500 && sp.y > -400 && sp.y < VIEW.h + 200) {
    const halo = ctx.createRadialGradient(sp.x, sp.y, 10, sp.x, sp.y, 430);
    halo.addColorStop(0, 'rgba(255,214,140,0.95)');
    halo.addColorStop(0.16, 'rgba(255,166,88,0.55)');
    halo.addColorStop(1, 'rgba(255,120,60,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sp.x - 440, sp.y - 440, 880, 880);
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 44, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe9b8';
    ctx.fill();
  }
}

// Far mesa silhouettes ringing the horizon, two depth layers.
export function drawFarMesas(ctx, cam, plane) {
  for (const layer of [{ r: 10500, base: 60, amp: 520, col: '#5d2c4e' },
                       { r: 7800, base: 20, amp: 380, col: '#74364a' }]) {
    const pts = [];
    for (let i = 0; i <= 72; i++) {
      const ang = (i / 72) * Math.PI * 2;
      const x = plane.x + Math.sin(ang) * layer.r;
      const z = plane.z - Math.cos(ang) * layer.r;
      const ridge = Math.abs(Math.sin(ang * 7 + layer.r)) * 0.6 +
        Math.abs(Math.sin(ang * 13 + 2)) * 0.4;
      const flatTop = Math.min(1, ridge * 1.7);
      pts.push([x, layer.base + flatTop * layer.amp, z]);
    }
    // Segment quads, never one ring polygon: clipping a ring that wraps
    // behind the camera would paint a sheet across the whole sky.
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      fillPoly(ctx, cam, [a, b, [b[0], -80, b[2]], [a[0], -80, a[2]]], layer.col);
    }
  }
}

// -------------------------------------------------------------- terrain
function terrainColour(h, slope, facing, dRiver, fog = 0, tint = 0.5) {
  // Strata bands climb the walls; scrub greens the wet ground.
  const band = 0.5 + 0.5 * Math.sin(h * 0.055 + Math.sin(h * 0.013) * 2.2);
  let r, g, b;
  if (h < 12 && dRiver < 210) { r = 88; g = 106; b = 54; }          // riverbank green
  else if (h < 60) { r = 214; g = 156; b = 94; }                    // sand bench
  else if (h < 190) { r = 186 - band * 34; g = 104 - band * 22; b = 62; }
  else if (h < 330) { r = 158 - band * 30; g = 82 - band * 16; b = 54; }
  else { r = 196; g = 138; b = 96; }                                // pale caprock
  if (slope > 0.85) { r *= 0.78; g *= 0.74; b *= 0.8; }             // cliff shadow
  const light = (0.60 + facing * 0.58) * (0.97 + tint * 0.06);
  r = Math.min(255, r * light * 1.07); g = Math.min(255, g * light); b = Math.min(255, b * light * 0.92);
  // Haze toward the sunset, baked in so each quad fills exactly once.
  r += (222 - r) * fog; g += (128 - g) * fog; b += (92 - b) * fog;
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

export function drawTerrain(ctx, cam, plane) {
  const STEP = 150, N = 54;
  const ox = Math.round(plane.x / STEP) * STEP - (N / 2) * STEP;
  const oz = Math.round(plane.z / STEP) * STEP - (N / 2) * STEP;
  const heights = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      heights[j * (N + 1) + i] = terrainHeight(ox + i * STEP, oz + j * STEP);
    }
  }
  const quads = [];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = ox + i * STEP, z = oz + j * STEP;
      const cx = x + STEP / 2, cz = z + STEP / 2;
      const dist = Math.hypot(cx - cam.pos.x, cz - cam.pos.z);
      if (dist > 5600) continue;
      const h00 = heights[j * (N + 1) + i], h10 = heights[j * (N + 1) + i + 1];
      const h01 = heights[(j + 1) * (N + 1) + i], h11 = heights[(j + 1) * (N + 1) + i + 1];
      const hc = (h00 + h10 + h01 + h11) / 4;
      // Face normal from the heightfield, lit by the low sun.
      const nx = (h00 + h01 - h10 - h11) / (2 * STEP);
      const nz = (h00 + h10 - h01 - h11) / (2 * STEP);
      const inv = 1 / Math.hypot(nx, 1, nz);
      const facing = clamp((nx * SUN_DIR.x + SUN_DIR.y + nz * SUN_DIR.z) * inv, 0, 1);
      const slope = Math.hypot(nx, nz);
      const dRiver = Math.abs(cx - riverCenterX(cz));
      // Distance haze toward the sunset colour.
      const fog = clamp((dist - 2100) / 3400, 0, 0.82);
      quads.push({
        dist,
        pts: [[x, h00, z], [x + STEP, h10, z], [x + STEP, h11, z + STEP], [x, h01, z + STEP]],
        col: terrainColour(hc, slope, facing, dRiver, fog, ((i * 31 + j * 57) % 13) / 13),
      });
    }
  }
  quads.sort((a, b) => b.dist - a.dist);
  for (const q of quads) fillPoly(ctx, cam, q.pts, q.col);
}

// The river: a shimmering ribbon following its centreline.
export function drawRiver(ctx, cam, plane, time) {
  const segs = [];
  const z0 = Math.floor((plane.z - 5200) / 220) * 220;
  for (let z = z0; z < plane.z + 5200; z += 220) {
    const dist = Math.abs(z + 110 - cam.pos.z);
    segs.push({ z, dist });
  }
  segs.sort((a, b) => b.dist - a.dist);
  for (const { z } of segs) {
    const x1 = riverCenterX(z), x2 = riverCenterX(z + 220);
    const w = 54;
    fillPoly(ctx, cam, [
      [x1 - w - 26, 0.9, z], [x1 + w + 26, 0.9, z],
      [x2 + w + 26, 0.9, z + 220], [x2 - w - 26, 0.9, z + 220],
    ], '#c9a06b');
    fillPoly(ctx, cam, [
      [x1 - w, 1.5, z], [x1 + w, 1.5, z],
      [x2 + w, 1.5, z + 220], [x2 - w, 1.5, z + 220],
    ], '#1f637f');
    // Sun glints skating on the surface.
    const glint = 0.10 + 0.22 * Math.abs(Math.sin(time * 1.6 + z * 0.011));
    fillPoly(ctx, cam, [
      [x1 - w * 0.34, 2.1, z + 30], [x1 - w * 0.02, 2.1, z + 30],
      [x2 - w * 0.02, 2.1, z + 190], [x2 - w * 0.34, 2.1, z + 190],
    ], `rgba(255,196,120,${glint.toFixed(3)})`);
  }
}

// --------------------------------------------------------------- runway
export function drawRunway(ctx, cam, time) {
  const { cx, cz, elev, halfLen, halfWid } = RUNWAY;
  const y = elev + 0.35;
  // Apron and strip.
  fillPoly(ctx, cam, [
    [cx - halfWid - 46, y - 0.2, cz - halfLen - 60], [cx + halfWid + 46, y - 0.2, cz - halfLen - 60],
    [cx + halfWid + 46, y - 0.2, cz + halfLen + 60], [cx - halfWid - 46, y - 0.2, cz + halfLen + 60],
  ], '#8a6a4c');
  fillPoly(ctx, cam, [
    [cx - halfWid, y, cz - halfLen], [cx + halfWid, y, cz - halfLen],
    [cx + halfWid, y, cz + halfLen], [cx - halfWid, y, cz + halfLen],
  ], '#33363d');
  // Edge lines, centreline dashes, threshold piano keys.
  for (const side of [-1, 1]) {
    strokePath(ctx, cam, [
      [cx + side * (halfWid - 2), y + 0.15, cz - halfLen + 6],
      [cx + side * (halfWid - 2), y + 0.15, cz + halfLen - 6],
    ], 'rgba(245,240,225,0.9)', 2);
  }
  for (let z = cz - halfLen + 70; z < cz + halfLen - 40; z += 92) {
    fillPoly(ctx, cam, [
      [cx - 1.6, y + 0.15, z], [cx + 1.6, y + 0.15, z],
      [cx + 1.6, y + 0.15, z + 42], [cx - 1.6, y + 0.15, z + 42],
    ], 'rgba(250,246,230,0.95)');
  }
  for (const end of [-1, 1]) {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const bx = cx + i * 6.4;
      fillPoly(ctx, cam, [
        [bx - 2, y + 0.15, cz + end * (halfLen - 58)], [bx + 2, y + 0.15, cz + end * (halfLen - 58)],
        [bx + 2, y + 0.15, cz + end * (halfLen - 14)], [bx - 2, y + 0.15, cz + end * (halfLen - 14)],
      ], 'rgba(250,246,230,0.95)');
    }
  }
  // Edge lights twinkling amber, PAPI pair glowing by the threshold.
  for (let z = cz - halfLen; z <= cz + halfLen; z += 124) {
    for (const side of [-1, 1]) {
      const s = projectWorld(cam, cx + side * (halfWid + 7), y + 1.2, z);
      if (!s || s.z > 4200) continue;
      const r = clamp(260 / s.z, 1.2, 5);
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,190,90,${0.65 + 0.35 * Math.sin(time * 3 + z)})`;
      ctx.fill();
    }
  }
  // Little terminal shed + windsock so the strip feels inhabited.
  drawBox(ctx, cam, cx + 92, elev, cz + 180, 54, 34, 15, '#b98a5e', '#8a5f3c');
  drawBox(ctx, cam, cx + 92, elev + 15, cz + 180, 58, 38, 3, '#7a4a34', '#5f3826');
  const sockBase = projectWorld(cam, cx - 64, elev + 13, cz + 300);
  const sockPole = projectWorld(cam, cx - 64, elev, cz + 300);
  if (sockBase && sockPole) {
    ctx.strokeStyle = '#e8e2d4';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(sockPole.x, sockPole.y); ctx.lineTo(sockBase.x, sockBase.y); ctx.stroke();
    const flap = Math.sin(time * 5) * 3;
    ctx.beginPath();
    ctx.moveTo(sockBase.x, sockBase.y);
    ctx.lineTo(sockBase.x + 26, sockBase.y + 3 + flap);
    ctx.lineTo(sockBase.x + 26, sockBase.y + 11 + flap);
    ctx.lineTo(sockBase.x, sockBase.y + 8);
    ctx.closePath();
    ctx.fillStyle = '#f2762e';
    ctx.fill();
  }
}

// Axis-aligned box with sun/shade faces and a roof.
export function drawBox(ctx, cam, x, baseY, z, w, d, h, wall, roof, litWindows = 0) {
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
  const y0 = baseY, y1 = baseY + h;
  const faces = [
    { pts: [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], col: shade(wall, 0.82) },
    { pts: [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], col: shade(wall, 0.62) },
    { pts: [[x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1]], col: shade(wall, 1.0) },
    { pts: [[x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1]], col: shade(wall, 1.14) },
    { pts: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], col: roof },
  ];
  const items = faces.map((f) => {
    const c = f.pts.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4, s[2] + p[2] / 4], [0, 0, 0]);
    return { ...f, dist: Math.hypot(c[0] - cam.pos.x, c[1] - cam.pos.y, c[2] - cam.pos.z) };
  }).sort((a, b) => b.dist - a.dist);
  for (const f of items) fillPoly(ctx, cam, f.pts, f.col);
  if (litWindows > 0) {
    const s = projectWorld(cam, x, y0 + h * 0.55, z);
    if (s && s.z < 2600) {
      ctx.fillStyle = 'rgba(255,205,110,0.9)';
      const cell = clamp(900 / s.z, 1.4, 6);
      for (let i = 0; i < 6; i++) {
        const wx = s.x + ((i * 37 + (x | 0)) % 5 - 2) * cell * 1.7;
        const wy = s.y + ((i * 53 + (z | 0)) % 4 - 1.5) * cell * 1.7;
        if ((i * 29 + (x | 0)) % 3 !== 0) ctx.fillRect(wx, wy, cell, cell * 1.3);
      }
    }
  }
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * f) | 0;
  const g = Math.min(255, ((n >> 8) & 255) * f) | 0;
  const b = Math.min(255, (n & 255) * f) | 0;
  return `rgb(${r},${g},${b})`;
}

// ----------------------------------------------------------------- town
let cachedBlocks = null;
export function drawTown(ctx, cam, plane) {
  const tc = townCenter();
  if (Math.hypot(plane.x - tc.x, plane.z - tc.z) > 6500) return;
  if (!cachedBlocks) cachedBlocks = townBlocks();
  const walls = ['#c9a06b', '#b98a5e', '#d8b183', '#a97a52', '#c48b63'];
  const roofs = ['#7a4a34', '#8a5638', '#6b4030', '#93502f'];
  const sorted = [...cachedBlocks].sort((a, b) =>
    Math.hypot(b.x - cam.pos.x, b.z - cam.pos.z) - Math.hypot(a.x - cam.pos.x, a.z - cam.pos.z));
  for (const b of sorted) {
    const base = terrainHeight(b.x, b.z);
    drawBox(ctx, cam, b.x, base - 1, b.z, b.w, b.d, b.h,
      walls[(b.tone * walls.length) | 0], roofs[(b.lit * roofs.length) | 0], b.lit);
  }
  // Water tower on stilts, blinking red at the top.
  const tx = tc.x + 60, tz = tc.z - 40, ty = terrainHeight(tx, tz);
  drawBox(ctx, cam, tx, ty + 44, tz, 30, 30, 22, '#9fb4bd', '#7d939e');
  for (const [lx, lz] of [[-11, -11], [11, -11], [11, 11], [-11, 11]]) {
    strokePath(ctx, cam, [[tx + lx, ty, tz + lz], [tx + lx * 0.8, ty + 44, tz + lz * 0.8]], '#5d4a38', 2.5);
  }
}

// ---------------------------------------------------------------- trees
export function drawTrees(ctx, cam, plane) {
  const cell = 400;
  const cx0 = Math.floor(plane.x / cell), cz0 = Math.floor(plane.z / cell);
  const trees = [];
  for (let j = -7; j <= 7; j++) {
    for (let i = -7; i <= 7; i++) {
      for (const t of treesInCell(cx0 + i, cz0 + j)) {
        const dist = Math.hypot(t.x - cam.pos.x, t.z - cam.pos.z);
        if (dist < 2600) trees.push({ ...t, dist });
      }
    }
  }
  trees.sort((a, b) => b.dist - a.dist);
  for (const t of trees) {
    const base = terrainHeight(t.x, t.z);
    const top = projectWorld(cam, t.x, base + 17 * t.s, t.z);
    const foot = projectWorld(cam, t.x, base, t.z);
    if (!top || !foot) continue;
    const wHalf = clamp((7.4 * t.s * VIEW.focal) / top.z, 1.5, 46);
    ctx.strokeStyle = '#5a4028';
    ctx.lineWidth = clamp(300 / top.z, 1, 5);
    ctx.beginPath();
    ctx.moveTo(foot.x, foot.y);
    ctx.lineTo(top.x, top.y + wHalf * 0.7);
    ctx.stroke();
    const greens = ['#4d6b34', '#5d7c3a', '#3f5c2e', '#6d8a42'];
    ctx.beginPath();
    ctx.ellipse(top.x, top.y, wHalf, wHalf * 0.82, 0, 0, Math.PI * 2);
    ctx.fillStyle = greens[(t.tone * greens.length) | 0];
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(top.x - wHalf * 0.3, top.y - wHalf * 0.28, wHalf * 0.55, wHalf * 0.42, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,180,100,0.28)';
    ctx.fill();
  }
}

// ---------------------------------------------------------------- rings
export function drawRings(ctx, cam, rings, nextIndex, time) {
  const sorted = rings
    .map((r) => ({ r, dist: Math.hypot(r.x - cam.pos.x, r.y - cam.pos.y, r.z - cam.pos.z) }))
    .sort((a, b) => b.dist - a.dist);
  for (const { r, dist } of sorted) {
    if (dist > 7000 || (r.passed && dist > 1700)) continue;
    const isNext = r.index === nextIndex;
    const pulse = isNext ? 1 + Math.sin(time * 4.2) * 0.035 : 1;
    const seg = 40;
    const pts = [];
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pts.push([r.x + Math.cos(a) * r.r * pulse, r.y + Math.sin(a) * r.r * pulse, r.z]);
    }
    const screenR = (r.r * VIEW.focal) / Math.max(dist, 1);
    const width = clamp(screenR * 0.075, 2, 17);
    const col = r.passed ? 'rgba(120,230,160,0.32)'
      : isNext ? '#ffd94d' : 'rgba(255,150,70,0.78)';
    if (isNext) strokePath(ctx, cam, pts, 'rgba(255,170,40,0.30)', width * 2.6);
    strokePath(ctx, cam, pts, col, width);
    // Chevrons on the next gate point the way through.
    if (isNext && dist < 2600) {
      for (const a of [Math.PI / 2, -Math.PI / 2, 0, Math.PI]) {
        const px = r.x + Math.cos(a) * r.r * 0.8;
        const py = r.y + Math.sin(a) * r.r * 0.8;
        const s = projectWorld(cam, px, py, r.z);
        if (!s) continue;
        const sz = clamp(screenR * 0.16, 5, 26);
        ctx.beginPath();
        ctx.moveTo(s.x - Math.cos(a) * sz, s.y + Math.sin(a) * sz);
        ctx.lineTo(s.x + Math.sin(a) * sz * 0.6, s.y + Math.cos(a) * sz * 0.6);
        ctx.lineTo(s.x - Math.sin(a) * sz * 0.6, s.y - Math.cos(a) * sz * 0.6);
        ctx.closePath();
        ctx.fillStyle = '#fff3c4';
        ctx.fill();
      }
    }
    // Gate number floating at the crown.
    const crown = projectWorld(cam, r.x, r.y + r.r * pulse + 12, r.z);
    if (crown && dist < 3400) {
      ctx.font = `bold ${clamp(screenR * 0.34, 11, 34)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = isNext ? '#ffe98a' : 'rgba(255,220,180,0.85)';
      ctx.strokeStyle = 'rgba(40,16,8,0.7)';
      ctx.lineWidth = 3;
      const label = String(r.index + 1);
      ctx.strokeText(label, crown.x, crown.y);
      ctx.fillText(label, crown.x, crown.y);
    }
  }
  // Beacon column of light over the next gate, visible across the canyon.
  const next = rings[nextIndex];
  if (next) {
    strokePath(ctx, cam, [
      [next.x, next.y - next.r, next.z],
      [next.x, next.y + 430, next.z],
    ], 'rgba(255,220,110,0.13)', 5);
  }
}

// --------------------------------------------------------------- clouds
let cachedClouds = null;
export function drawClouds(ctx, cam, plane, time) {
  if (!cachedClouds) cachedClouds = cloudField();
  const items = cachedClouds.map((c) => {
    const x = plane.x + wrapDelta(c.x + time * 7 - plane.x, 15000);
    const z = plane.z + wrapDelta(c.z - plane.z, 15000);
    return { ...c, x, z, dist: Math.hypot(x - cam.pos.x, z - cam.pos.z) };
  }).sort((a, b) => b.dist - a.dist);
  for (const c of items) {
    const s = projectWorld(cam, c.x, c.y, c.z);
    if (!s) continue;
    const wHalf = (c.w * VIEW.focal) / s.z;
    if (wHalf < 14 || wHalf > 1500) continue;
    for (let i = 0; i < c.puff; i++) {
      const px = s.x + (i - (c.puff - 1) / 2) * wHalf * 0.42;
      const py = s.y + Math.sin(i * 2.1 + c.tone * 9) * wHalf * 0.06;
      const pr = wHalf * (0.30 - Math.abs(i - (c.puff - 1) / 2) * 0.045);
      ctx.beginPath();
      ctx.ellipse(px, py + pr * 0.16, pr * 1.55, pr * 0.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(146,84,116,0.34)';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(px, py, pr * 1.5, pr * 0.52, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(232,146,140,0.34)';
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(px - pr * 0.2, py - pr * 0.26, pr * 1.08, pr * 0.4, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,214,182,0.42)';
      ctx.fill();
    }
  }
}

function wrapDelta(d, span) {
  return ((d % span) + span * 1.5) % span - span / 2;
}

// ------------------------------------------------------------- aircraft
// The heroine, drawn big from behind: cream fuselage, ember-orange wings,
// glass canopy catching the sun, prop a translucent disc.
export function drawAircraftChase(ctx, plane, input, time) {
  const cx = VIEW.w / 2;
  const cy = VIEW.h * 0.665 - plane.pitch * 130;
  const span = 660;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.42);

  const wing = (side) => {
    const tipX = side * span / 2;
    const droop = 2 + Math.abs(plane.roll) * 6;
    ctx.beginPath();
    ctx.moveTo(side * 36, -22);
    ctx.quadraticCurveTo(side * 190, -34, tipX - side * 26, droop - 34);
    ctx.quadraticCurveTo(tipX + side * 14, droop - 26, tipX - side * 2, droop + 2);
    ctx.quadraticCurveTo(side * 200, 30, side * 46, 34);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -34, 0, 44);
    g.addColorStop(0, '#f0833c');
    g.addColorStop(0.55, '#d95f26');
    g.addColorStop(1, '#a8431c');
    ctx.fillStyle = g;
    ctx.fill();
    // Cream tip band + aileron that answers the stick.
    ctx.beginPath();
    ctx.moveTo(side * (span / 2 - 82), droop - 30);
    ctx.lineTo(tipX - side * 24, droop - 32);
    ctx.lineTo(tipX - side * 6, droop - 2);
    ctx.lineTo(side * (span / 2 - 84), droop - 4);
    ctx.closePath();
    ctx.fillStyle = '#f6e7c8';
    ctx.fill();
    const deflect = clamp(input.roll * side, -1, 1) * 13;
    ctx.beginPath();
    ctx.moveTo(side * 150, 24);
    ctx.lineTo(side * 252, 16 + deflect * 0.4);
    ctx.lineTo(side * 252, 30 + deflect);
    ctx.lineTo(side * 150, 36);
    ctx.closePath();
    ctx.fillStyle = 'rgba(90,36,14,0.55)';
    ctx.fill();
  };
  wing(-1);
  wing(1);

  // Tailplane, swept and joined to the fuselage tail cone.
  ctx.beginPath();
  ctx.moveTo(-132, 84);
  ctx.quadraticCurveTo(-60, 72, 0, 74);
  ctx.quadraticCurveTo(60, 72, 132, 84);
  ctx.lineTo(112, 108);
  ctx.quadraticCurveTo(0, 96, -112, 108);
  ctx.closePath();
  ctx.fillStyle = '#c6531f';
  ctx.fill();

  // Fuselage: a tapered teardrop from tail to cowl.
  const body = ctx.createLinearGradient(-52, 0, 52, 0);
  body.addColorStop(0, '#d9c39a');
  body.addColorStop(0.42, '#f8ecd2');
  body.addColorStop(0.72, '#efdcb6');
  body.addColorStop(1, '#c8a878');
  ctx.beginPath();
  ctx.moveTo(0, 122);
  ctx.bezierCurveTo(-34, 92, -56, 26, -52, -36);
  ctx.bezierCurveTo(-49, -82, -28, -112, 0, -116);
  ctx.bezierCurveTo(28, -112, 49, -82, 52, -36);
  ctx.bezierCurveTo(56, 26, 34, 92, 0, 122);
  ctx.closePath();
  ctx.fillStyle = body;
  ctx.fill();
  // Ember cheatline sweeping along the flank.
  ctx.beginPath();
  ctx.moveTo(-47, -6);
  ctx.quadraticCurveTo(0, 16, 47, -6);
  ctx.lineTo(45, 12);
  ctx.quadraticCurveTo(0, 34, -45, 12);
  ctx.closePath();
  ctx.fillStyle = '#d95f26';
  ctx.fill();

  // Fin and rudder rising from the tail cone, ember with a cream band.
  ctx.beginPath();
  ctx.moveTo(-15, 116);
  ctx.quadraticCurveTo(-19, 52, -6, 18);
  ctx.quadraticCurveTo(0, 6, 7, 18);
  ctx.quadraticCurveTo(19, 54, 15, 116);
  ctx.quadraticCurveTo(0, 124, -15, 116);
  ctx.closePath();
  const finGrad = ctx.createLinearGradient(-18, 0, 18, 0);
  finGrad.addColorStop(0, '#c6531f');
  finGrad.addColorStop(0.5, '#f0833c');
  finGrad.addColorStop(1, '#a8431c');
  ctx.fillStyle = finGrad;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-14, 66); ctx.lineTo(14, 66); ctx.lineTo(15, 86); ctx.lineTo(-15, 86);
  ctx.closePath();
  ctx.fillStyle = '#f6e7c8';
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,36,14,0.6)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(9, 30 + input.yaw * 4);
  ctx.quadraticCurveTo(13, 72, 11, 112);
  ctx.stroke();

  // Canopy glass with a sunset streak.
  const glass = ctx.createLinearGradient(-30, -96, 30, -30);
  glass.addColorStop(0, '#ffe0ae');
  glass.addColorStop(0.35, '#7fb6c9');
  glass.addColorStop(1, '#2c4a63');
  ctx.beginPath();
  ctx.moveTo(0, -104);
  ctx.bezierCurveTo(-27, -100, -34, -66, -30, -36);
  ctx.quadraticCurveTo(0, -24, 30, -36);
  ctx.bezierCurveTo(34, -66, 27, -100, 0, -104);
  ctx.closePath();
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-11, -76, 8, 20, 0.35, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fill();

  // Prop disc + spinner ahead of the cowl.
  ctx.beginPath();
  ctx.ellipse(0, -126, 92, 30, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(40,26,20,0.20)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -126, 92, 30, 0, Math.PI * 1.08, Math.PI * 1.92);
  ctx.strokeStyle = 'rgba(255,230,190,0.5)';
  ctx.lineWidth = 3;
  ctx.stroke();
  const bladeA = plane.propAngle;
  ctx.strokeStyle = 'rgba(52,34,22,0.6)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(Math.cos(bladeA) * -84, -126 + Math.sin(bladeA) * -26);
  ctx.lineTo(Math.cos(bladeA) * 84, -126 + Math.sin(bladeA) * 26);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -126, 11, 0, Math.PI * 2);
  ctx.fillStyle = '#8a3c1a';
  ctx.fill();

  // Gear legs when down, tucked hint when up.
  if (plane.gearDown) {
    ctx.strokeStyle = '#4a3826';
    ctx.lineWidth = 7;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 30, 26);
      ctx.lineTo(side * 58, 76);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(side * 60, 86, 13, 17, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#26221e';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(side * 60, 86, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#cfc4a8';
      ctx.fill();
    }
  }

  // Navigation lights: red port, green starboard, white tail strobe.
  const blink = Math.sin(time * 6) > 0.55;
  const lamp = (x, y, col, on) => {
    if (!on) return;
    const g = ctx.createRadialGradient(x, y, 1, x, y, 17);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, 17, 0, Math.PI * 2); ctx.fill();
  };
  lamp(-span / 2 + 4, 8, 'rgba(255,70,60,0.95)', true);
  lamp(span / 2 - 4, 8, 'rgba(80,255,140,0.95)', true);
  lamp(0, 126, 'rgba(255,255,255,0.95)', blink);

  ctx.restore();
}

// Cockpit framing: cowl, windshield posts, prop arc. Gauges live in hud.js.
export function drawCockpitFrame(ctx, plane) {
  // Engine cowl sweeping up from the bottom centre.
  const cowl = ctx.createLinearGradient(0, VIEW.h - 252, 0, VIEW.h);
  cowl.addColorStop(0, '#e86a2e');
  cowl.addColorStop(1, '#9c4218');
  ctx.beginPath();
  ctx.moveTo(VIEW.w / 2 - 268, VIEW.h);
  ctx.quadraticCurveTo(VIEW.w / 2 - 168, VIEW.h - 244, VIEW.w / 2, VIEW.h - 254);
  ctx.quadraticCurveTo(VIEW.w / 2 + 168, VIEW.h - 244, VIEW.w / 2 + 268, VIEW.h);
  ctx.closePath();
  ctx.fillStyle = cowl;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(VIEW.w / 2, VIEW.h - 260, 196, 56, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = 'rgba(40,26,20,0.16)';
  ctx.fill();
  const a = plane.propAngle;
  ctx.strokeStyle = 'rgba(52,34,22,0.55)';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(VIEW.w / 2 + Math.cos(a) * -188, VIEW.h - 260 + Math.sin(a) * -50);
  ctx.lineTo(VIEW.w / 2 + Math.cos(a) * 188, VIEW.h - 260 + Math.sin(a) * 50);
  ctx.stroke();
  // Windshield posts and header rail.
  ctx.fillStyle = '#2c2019';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(VIEW.w / 2 + side * 612, VIEW.h);
    ctx.lineTo(VIEW.w / 2 + side * 430, 96);
    ctx.lineTo(VIEW.w / 2 + side * 472, 88);
    ctx.lineTo(VIEW.w / 2 + side * 664, VIEW.h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillRect(VIEW.w / 2 - 430, 44, 860, 20);
  ctx.beginPath();
  ctx.ellipse(VIEW.w / 2, 46, 430, 20, 0, 0, Math.PI);
  ctx.fill();
  // Sun visor tint at the top of the glass.
  const tint = ctx.createLinearGradient(0, 90, 0, 250);
  tint.addColorStop(0, 'rgba(30,30,70,0.35)');
  tint.addColorStop(1, 'rgba(30,30,70,0)');
  ctx.fillStyle = tint;
  ctx.fillRect(VIEW.w / 2 - 424, 92, 848, 160);
}

// Speed streaks + dust puffs: cheap motion you can feel.
export function drawParticles(ctx, particles) {
  for (const p of particles) {
    if (p.kind === 'streak') {
      ctx.strokeStyle = `rgba(255,240,220,${(p.life * 0.5).toFixed(3)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + p.vx * 0.06, p.y + p.vy * 0.06);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${p.col},${(p.life * 0.4).toFixed(3)})`;
      ctx.fill();
    }
  }
}

export { onRunway };
