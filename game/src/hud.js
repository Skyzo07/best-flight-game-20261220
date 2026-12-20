// Instruments and screens. Altitude, speed and heading are always on
// glass, big and lit; the cockpit gets a full six-pack of round gauges;
// the minimap keeps the river, gates and strip in one glance.

import { VIEW } from './render.js';
import { RUNWAY, riverCenterX, townCenter, clamp } from './world.js';
import { headingDeg, altitudeAgl } from './flight.js';

const INK = '#fff6e0';
const AMBER = '#ffc95e';
const PANEL = 'rgba(24,16,26,0.62)';
const FONT = 'system-ui, "Segoe UI", sans-serif';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,201,94,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function label(ctx, text, x, y, size, col = INK, align = 'center', weight = 'bold') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.fillStyle = col;
  ctx.fillText(text, x, y);
}

// Compass tape across the top, heading boxed in the middle.
export function drawCompass(ctx, plane) {
  const hdg = headingDeg(plane);
  const cx = VIEW.w / 2, y = 30, w = 460;
  panel(ctx, cx - w / 2, 12, w, 46, 10);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - w / 2 + 6, 14, w - 12, 42);
  ctx.clip();
  const pxPerDeg = 3.4;
  for (let d = -80; d <= 80; d += 5) {
    const deg = Math.round((hdg + d) / 5) * 5;
    const off = ((deg - hdg + 540) % 360) - 180;
    const x = cx + off * pxPerDeg;
    if (x < cx - w / 2 || x > cx + w / 2) continue;
    const norm = ((deg % 360) + 360) % 360;
    const card = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[norm];
    ctx.strokeStyle = 'rgba(255,246,224,0.75)';
    ctx.lineWidth = norm % 45 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x, 44);
    ctx.lineTo(x, norm % 45 === 0 ? 32 : 38);
    ctx.stroke();
    if (card) label(ctx, card, x, 28, 15, norm === 0 ? '#ff8a5e' : INK);
    else if (norm % 30 === 0) label(ctx, String(norm / 10), x, 28, 12, 'rgba(255,246,224,0.8)');
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(cx - 9, 58); ctx.lineTo(cx + 9, 58); ctx.lineTo(cx, 68);
  ctx.closePath();
  ctx.fillStyle = AMBER;
  ctx.fill();
  label(ctx, `${String(Math.round(hdg) % 360).padStart(3, '0')}°`, cx, 84, 21, AMBER);
}

// Vertical tape (speed left, altitude right) with a boxed readout.
function drawTape(ctx, x, value, step, fmt, title, dangerBelow = null) {
  const h = 300, cy = VIEW.h / 2 - 30;
  panel(ctx, x, cy - h / 2, 86, h, 10);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 3, cy - h / 2 + 26, 80, h - 52);
  ctx.clip();
  const pxPerUnit = 2.6;
  const base = Math.round(value / step) * step;
  for (let v = base - step * 7; v <= base + step * 7; v += step) {
    if (v < 0) continue;
    const y = cy + (value - v) * pxPerUnit * (step >= 50 ? 0.22 : 1);
    if (y < cy - h / 2 + 24 || y > cy + h / 2 - 24) continue;
    ctx.strokeStyle = dangerBelow !== null && v < dangerBelow ? '#ff6a5e' : 'rgba(255,246,224,0.7)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 58, y); ctx.lineTo(x + 76, y);
    ctx.stroke();
    label(ctx, fmt(v), x + 52, y + 5, 14, dangerBelow !== null && v < dangerBelow ? '#ff8a7a' : INK, 'right');
  }
  ctx.restore();
  label(ctx, title, x + 43, cy - h / 2 + 20, 12, AMBER);
  ctx.beginPath();
  ctx.roundRect(x + 8, cy - 21, 70, 42, 8);
  ctx.fillStyle = 'rgba(12,8,16,0.88)';
  ctx.fill();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2;
  ctx.stroke();
  label(ctx, fmt(Math.round(value)), x + 43, cy + 8, 24, '#ffffff');
}

export function drawFlightTapes(ctx, plane) {
  const knots = plane.speed * 1.944;
  drawTape(ctx, 26, knots, 20, (v) => String(v), 'KNOTS', 58);
  drawTape(ctx, VIEW.w - 112, plane.y * 3.281, 200, (v) => String(v), 'ALT FT');
  const agl = Math.max(0, altitudeAgl(plane));
  label(ctx, `AGL ${Math.round(agl * 3.281)} ft`, VIEW.w - 69, VIEW.h / 2 + 152, 14,
    agl < 45 && !plane.onGround ? '#ff8a7a' : 'rgba(255,246,224,0.85)');
  label(ctx, `VS ${plane.vspeed >= 0 ? '+' : ''}${Math.round(plane.vspeed * 197)} fpm`,
    VIEW.w - 69, VIEW.h / 2 + 176, 14, 'rgba(255,246,224,0.85)');
}

// Artificial horizon + flight-path marker at screen centre.
export function drawHorizon(ctx, plane) {
  const cx = VIEW.w / 2, cy = VIEW.h / 2 - 36;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll * 0.55);
  const pitchPx = plane.pitch * 210;
  ctx.strokeStyle = 'rgba(160,230,255,0.9)';
  ctx.lineWidth = 2.4;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 56, pitchPx);
    ctx.lineTo(side * 150, pitchPx);
    ctx.lineTo(side * 150, pitchPx + 12);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(160,230,255,0.45)';
  ctx.lineWidth = 1.6;
  for (const deg of [-20, -10, 10, 20]) {
    const y = pitchPx + deg * 3.4;
    ctx.beginPath();
    ctx.moveTo(-34, y); ctx.lineTo(34, y);
    ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol.
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(cx - 44, cy); ctx.lineTo(cx - 14, cy); ctx.lineTo(cx - 14, cy + 10);
  ctx.moveTo(cx + 44, cy); ctx.lineTo(cx + 14, cy); ctx.lineTo(cx + 14, cy + 10);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 3.4, 0, Math.PI * 2);
  ctx.fillStyle = AMBER;
  ctx.fill();
}

// Throttle quadrant, gear/flap lamps, G meter — bottom right.
export function drawQuadrant(ctx, plane, muted) {
  const x = VIEW.w - 196, y = VIEW.h - 196;
  panel(ctx, x, y, 170, 170, 12);
  label(ctx, 'THROTTLE', x + 85, y + 24, 12, AMBER);
  ctx.beginPath();
  ctx.roundRect(x + 22, y + 36, 126, 20, 6);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fill();
  const grad = ctx.createLinearGradient(x + 22, 0, x + 148, 0);
  grad.addColorStop(0, '#7ec850');
  grad.addColorStop(0.7, '#ffc95e');
  grad.addColorStop(1, '#ff6a3d');
  ctx.beginPath();
  ctx.roundRect(x + 22, y + 36, 126 * plane.throttle, 20, 6);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.font = `bold 15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(20,10,16,0.8)';
  ctx.strokeText(`${Math.round(plane.throttle * 100)}%`, x + 85, y + 52);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`${Math.round(plane.throttle * 100)}%`, x + 85, y + 52);
  const lamp = (lx, ly, text, on, col) => {
    ctx.beginPath();
    ctx.arc(lx, ly, 8, 0, Math.PI * 2);
    ctx.fillStyle = on ? col : 'rgba(255,255,255,0.16)';
    ctx.fill();
    label(ctx, text, lx + 15, ly + 5, 13, on ? INK : 'rgba(255,246,224,0.55)', 'left');
  };
  lamp(x + 30, y + 84, plane.gearDown ? 'GEAR DOWN' : 'GEAR UP', plane.gearDown, '#7ee787');
  lamp(x + 30, y + 112, plane.flaps ? `FLAPS ${plane.flaps}` : 'FLAPS UP', plane.flaps > 0, AMBER);
  lamp(x + 30, y + 140, muted ? 'SOUND OFF' : 'SOUND ON', !muted, '#8ad4ff');
  label(ctx, `${plane.gForce.toFixed(1)} G`, x + 140, y + 148, 15,
    plane.gForce > 3.4 ? '#ff8a7a' : INK);
}

// Minimap: river ribbon, gates, strip, town, and you.
export function drawMinimap(ctx, plane, rings, nextIndex) {
  const x = 26, y = VIEW.h - 252, w = 196, h = 226;
  panel(ctx, x, y, w, h, 12);
  label(ctx, 'EMBERLINE CANYON', x + 14, y + 20, 11.5, AMBER, 'left');
  const mapX = (wx) => x + w / 2 + wx * 0.0165;
  const mapY = (wz) => y + h / 2 + 14 + wz * 0.0165;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 5, y + 26, w - 10, h - 32, 8);
  ctx.clip();
  ctx.fillStyle = 'rgba(122,66,44,0.55)';
  ctx.fillRect(x, y, w, h);
  ctx.beginPath();
  for (let z = -5600; z <= 4600; z += 200) {
    const px = mapX(riverCenterX(z)), py = mapY(z);
    if (z === -5600) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = '#4db6d9';
  ctx.lineWidth = 5;
  ctx.stroke();
  const tc = townCenter();
  ctx.fillStyle = '#e8c98f';
  ctx.fillRect(mapX(tc.x) - 7, mapY(tc.z) - 6, 14, 12);
  label(ctx, 'TOWN', mapX(tc.x), mapY(tc.z) + 24, 9.5, 'rgba(255,246,224,0.85)');
  ctx.fillStyle = '#f2ead2';
  ctx.fillRect(mapX(RUNWAY.cx) - 3, mapY(RUNWAY.cz) - 12, 6, 24);
  label(ctx, 'STRIP', mapX(RUNWAY.cx), mapY(RUNWAY.cz) + 26, 9.5, 'rgba(255,246,224,0.85)');
  rings.forEach((r, i) => {
    ctx.beginPath();
    ctx.arc(mapX(r.x), mapY(r.z), i === nextIndex ? 7 : 5, 0, Math.PI * 2);
    ctx.strokeStyle = r.passed ? '#7ee787' : i === nextIndex ? '#ffd94d' : 'rgba(255,170,90,0.8)';
    ctx.lineWidth = i === nextIndex ? 3 : 2;
    ctx.stroke();
    label(ctx, String(i + 1), mapX(r.x), mapY(r.z) + 3.5, 9, INK);
  });
  // You: a little arrow on your heading.
  ctx.save();
  ctx.translate(mapX(plane.x), mapY(plane.z));
  ctx.rotate(plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#c6531f';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  label(ctx, 'N ↑', x + w - 24, y + 20, 12, INK);
}

// Score, clock, gate progress — top corners.
export function drawScoreboard(ctx, game) {
  panel(ctx, 26, 16, 232, 92, 12);
  label(ctx, 'SCORE', 46, 42, 12, AMBER, 'left');
  label(ctx, game.score.toLocaleString('en-US'), 46, 76, 32, '#ffffff', 'left');
  label(ctx, `LEVEL ${game.level} · ${game.difficultyName}`, 46, 98, 12.5, 'rgba(255,246,224,0.8)', 'left');

  panel(ctx, VIEW.w - 258, 16, 232, 92, 12);
  const remain = Math.max(0, game.timeLeft);
  const mm = Math.floor(remain / 60), ss = Math.floor(remain % 60);
  label(ctx, 'TIME', VIEW.w - 238, 42, 12, AMBER, 'left');
  label(ctx, `${mm}:${String(ss).padStart(2, '0')}`, VIEW.w - 238, 76, 32,
    remain < 30 ? '#ff8a7a' : '#ffffff', 'left');
  const done = game.rings.filter((r) => r.passed).length;
  label(ctx, `GATES ${done} / ${game.rings.length}`, VIEW.w - 238, 98, 13, 'rgba(255,246,224,0.85)', 'left');
  // Gate pips.
  game.rings.forEach((r, i) => {
    ctx.beginPath();
    ctx.arc(VIEW.w - 238 + i * 21 + 6, 122, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = r.passed ? '#7ee787' : i === game.nextRing ? '#ffd94d' : 'rgba(255,255,255,0.22)';
    ctx.fill();
  });
}

// Arrow + distance to the next objective, clamped to the screen edge.
export function drawTargetCue(ctx, plane, target, screenPt) {
  if (!target) return;
  const dist = Math.hypot(target.x - plane.x, target.y - plane.y, target.z - plane.z);
  const bearing = Math.atan2(target.x - plane.x, -(target.z - plane.z));
  let rel = bearing - plane.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const onScreen = screenPt && screenPt.x > 90 && screenPt.x < VIEW.w - 90 &&
    screenPt.y > 90 && screenPt.y < VIEW.h - 90;
  const cx = VIEW.w / 2, cy = VIEW.h / 2 - 36;
  if (onScreen) {
    ctx.strokeStyle = 'rgba(255,217,77,0.95)';
    ctx.lineWidth = 2.6;
    const r = 26;
    for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(screenPt.x + dx * r, screenPt.y + dy * r * 0.45);
      ctx.lineTo(screenPt.x + dx * r, screenPt.y + dy * r);
      ctx.lineTo(screenPt.x + dx * r * 0.45, screenPt.y + dy * r);
      ctx.stroke();
    }
    label(ctx, `${Math.round(dist)} m`, screenPt.x, screenPt.y + r + 20, 16, '#ffe98a');
  } else {
    const ang = rel - Math.PI / 2;
    const ex = cx + Math.cos(ang) * 300;
    const ey = cy + Math.sin(ang) * 225;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(ang + Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(0, -20); ctx.lineTo(14, 12); ctx.lineTo(0, 5); ctx.lineTo(-14, 12);
    ctx.closePath();
    ctx.fillStyle = '#ffd94d';
    ctx.fill();
    ctx.restore();
    label(ctx, `${Math.round(dist)} m`, ex, ey + 38, 16, '#ffe98a');
  }
}

export function drawMessage(ctx, text, sub, alpha) {
  if (!text || alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.font = `bold 44px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(30,12,20,0.75)';
  ctx.strokeText(text, VIEW.w / 2, 178);
  ctx.fillStyle = '#ffe98a';
  ctx.fillText(text, VIEW.w / 2, 178);
  if (sub) {
    ctx.font = `bold 20px ${FONT}`;
    ctx.lineWidth = 5;
    ctx.strokeText(sub, VIEW.w / 2, 210);
    ctx.fillStyle = INK;
    ctx.fillText(sub, VIEW.w / 2, 210);
  }
  ctx.restore();
}

export function drawWarnings(ctx, plane, time) {
  const agl = altitudeAgl(plane);
  const msgs = [];
  if (plane.stallBuffet > 0.25) msgs.push(['STALL', '#ff5e4d']);
  else if (!plane.onGround && agl < 38 && plane.vspeed < -4) msgs.push(['PULL UP', '#ff5e4d']);
  else if (!plane.onGround && !plane.gearDown && agl < 90 && plane.speed < 55) msgs.push(['GEAR UP', AMBER]);
  msgs.forEach(([text, col], i) => {
    if (Math.sin(time * 9) < -0.35) return;
    const y = 248 + i * 44;
    panel(ctx, VIEW.w / 2 - 104, y - 32, 208, 42, 9);
    label(ctx, text, VIEW.w / 2, y, 26, col);
  });
}

// ------------------------------------------------------- cockpit gauges
function gauge(ctx, cx, cy, r, frac, title, value, redFrom = null) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#17121e';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,201,94,0.55)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  const a0 = Math.PI * 0.75, sweep = Math.PI * 1.5;
  for (let i = 0; i <= 10; i++) {
    const a = a0 + (i / 10) * sweep;
    const inner = i % 5 === 0 ? r * 0.78 : r * 0.86;
    ctx.strokeStyle = redFrom !== null && i / 10 >= redFrom ? '#ff6a5e' : 'rgba(255,246,224,0.85)';
    ctx.lineWidth = i % 5 === 0 ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * r * 0.94, cy + Math.sin(a) * r * 0.94);
    ctx.stroke();
  }
  const na = a0 + clamp(frac, 0, 1) * sweep;
  ctx.strokeStyle = '#ffd94d';
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(na) * r * 0.16, cy - Math.sin(na) * r * 0.16);
  ctx.lineTo(cx + Math.cos(na) * r * 0.82, cy + Math.sin(na) * r * 0.82);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.11, 0, Math.PI * 2);
  ctx.fillStyle = '#e8dcc0';
  ctx.fill();
  label(ctx, title, cx, cy + r * 0.52, Math.max(10, r * 0.24), AMBER);
  label(ctx, value, cx, cy + r * 0.78, Math.max(12, r * 0.32), '#ffffff');
}

function attitudeBall(ctx, cx, cy, r, plane) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  const pitchPx = plane.pitch * r * 1.5;
  ctx.fillStyle = '#3f7fae';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-r * 1.6, pitchPx - 1.6, r * 3.2, 3.2);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,201,94,0.55)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.strokeStyle = '#ffd94d';
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.18, cy);
  ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.18, cy);
  ctx.stroke();
  label(ctx, 'ATTITUDE', cx, cy + r * 0.72, Math.max(10, r * 0.24), AMBER);
}

export function drawCockpitPanel(ctx, plane, input) {
  const y = VIEW.h - 208;
  const grad = ctx.createLinearGradient(0, y, 0, VIEW.h);
  grad.addColorStop(0, '#3a2c33');
  grad.addColorStop(1, '#1d151d');
  ctx.beginPath();
  ctx.moveTo(90, VIEW.h);
  ctx.lineTo(150, y + 26);
  ctx.quadraticCurveTo(VIEW.w / 2, y - 34, VIEW.w - 150, y + 26);
  ctx.lineTo(VIEW.w - 90, VIEW.h);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,201,94,0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const gy = y + 92, r = 57;
  gauge(ctx, 330, gy, r, plane.speed * 1.944 / 240, 'KNOTS', String(Math.round(plane.speed * 1.944)), 0.86);
  attitudeBall(ctx, 478, gy, r, plane);
  gauge(ctx, 626, gy, r, (plane.y * 3.281) / 6000, 'ALT FT', String(Math.round(plane.y * 3.281)));
  gauge(ctx, 774, gy, r, headingDeg(plane) / 360, 'HEADING', `${String(Math.round(headingDeg(plane)) % 360).padStart(3, '0')}°`);
  gauge(ctx, 922, gy, r, 0.5 + clamp(plane.vspeed * 197, -2000, 2000) / 4000, 'VS FPM',
    String(Math.round(plane.vspeed * 197)));
  // Backlit placard + gear/flap lamps on the panel.
  panel(ctx, 548, y + 152, 184, 32, 8);
  label(ctx, 'EMBERLINE · N-EMBER', VIEW.w / 2, y + 173, 13.5, AMBER);
  const lamp = (lx, text, on, col) => {
    ctx.beginPath();
    ctx.arc(lx, y + 175, 8, 0, Math.PI * 2);
    ctx.fillStyle = on ? col : 'rgba(255,255,255,0.15)';
    ctx.fill();
    label(ctx, text, lx + 14, y + 180, 13, on ? INK : 'rgba(255,246,224,0.55)', 'left');
  };
  lamp(300, plane.gearDown ? 'GEAR' : 'GEAR UP', plane.gearDown, '#7ee787');
  lamp(880, plane.flaps ? `FLAP ${plane.flaps}` : 'FLAP', plane.flaps > 0, AMBER);
  // Yoke that moves with your hands.
  ctx.save();
  ctx.translate(VIEW.w / 2 + input.roll * 40, VIEW.h - 14 + input.pitch * 12);
  ctx.rotate(input.roll * 0.5);
  ctx.strokeStyle = '#120d12';
  ctx.lineWidth = 17;
  ctx.beginPath();
  ctx.moveTo(-72, -26);
  ctx.quadraticCurveTo(-78, 16, -28, 22);
  ctx.lineTo(28, 22);
  ctx.quadraticCurveTo(78, 16, 72, -26);
  ctx.stroke();
  ctx.strokeStyle = '#4a3542';
  ctx.lineWidth = 10;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 28, 17, 0, Math.PI * 2);
  ctx.fillStyle = '#c6531f';
  ctx.fill();
  ctx.restore();
}

// -------------------------------------------------------------- screens
export function drawMenu(ctx, game, time) {
  ctx.fillStyle = 'rgba(18,10,24,0.42)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const cx = VIEW.w / 2;
  label(ctx, 'EMBERLINE', cx, 168, 92, '#ffe9b8');
  label(ctx, 'C I R C U I T', cx, 224, 44, '#ffb35e');
  label(ctx, 'Thread ten gates up the canyon at golden hour, then bring her home to the strip.',
    cx, 272, 20, INK, 'center', 'normal');
  panel(ctx, cx - 390, 306, 780, 252, 16);
  const lines = [
    ['Mouse or ← → ↑ ↓', 'steer (bank & pitch)'],
    ['W / S or Shift / Ctrl', 'throttle up / down'],
    ['A / D', 'rudder      G gear      F flaps      B brake'],
    ['C camera · P pause · M sound · R restart', ''],
  ];
  lines.forEach(([keys, what], i) => {
    label(ctx, keys, cx - 356, 352 + i * 40, 20, AMBER, 'left');
    label(ctx, what, cx + 96, 352 + i * 40, 20, INK, 'left', 'normal');
  });
  label(ctx, 'Choose your evening:', cx, 528, 19, INK, 'center', 'normal');
  const names = ['1 · CALM DUSK', '2 · CANYON BREEZE', '3 · EMBER STORM'];
  names.forEach((n, i) => {
    const bx = cx - 360 + i * 248;
    ctx.beginPath();
    ctx.roundRect(bx, 546, 224, 54, 12);
    ctx.fillStyle = game.difficulty === i + 1 ? 'rgba(255,150,60,0.9)' : 'rgba(24,16,26,0.72)';
    ctx.fill();
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 2;
    ctx.stroke();
    label(ctx, n, bx + 112, 580, 18, game.difficulty === i + 1 ? '#2a1408' : INK);
  });
  const pulse = 0.72 + 0.28 * Math.sin(time * 3.4);
  ctx.save();
  ctx.globalAlpha = pulse;
  label(ctx, 'Press ENTER or click to roll', cx, 662, 27, '#ffe98a');
  ctx.restore();
  label(ctx, 'Take off north, follow the gold gate, land back on the strip. Mind the stall.',
    cx, 702, 17, 'rgba(255,246,224,0.85)', 'center', 'normal');
}

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(18,10,24,0.55)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  label(ctx, 'PAUSED', VIEW.w / 2, 360, 64, '#ffe9b8');
  label(ctx, 'P or Esc to fly on · R to restart the circuit', VIEW.w / 2, 414, 21, INK, 'center', 'normal');
}

export function drawEndScreen(ctx, game) {
  ctx.fillStyle = 'rgba(18,10,24,0.52)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const cx = VIEW.w / 2;
  label(ctx, game.endTitle, cx, 238, 66, game.won ? '#ffe98a' : '#ff9a7a');
  label(ctx, game.endReason, cx, 288, 21, INK, 'center', 'normal');
  panel(ctx, cx - 300, 326, 600, 252, 16);
  const rows = [
    ['Gates threaded', `${game.rings.filter((r) => r.passed).length} / ${game.rings.length}`],
    ['Gate points', game.gatePoints.toLocaleString('en-US')],
    ['Time bonus', game.timeBonus.toLocaleString('en-US')],
    ['Landing', game.landingWord ? `${game.landingWord} · ${game.landingScore}` : '—'],
    ['Level reached', String(game.level)],
  ];
  rows.forEach(([k, v], i) => {
    label(ctx, k, cx - 262, 374 + i * 40, 20, 'rgba(255,246,224,0.85)', 'left', 'normal');
    label(ctx, v, cx + 262, 374 + i * 40, 20, INK, 'right');
  });
  label(ctx, `SCORE  ${game.score.toLocaleString('en-US')}`, cx, 646, 40, '#ffffff');
  label(ctx, game.won ? 'ENTER — next level, tighter gates, stronger wind' : 'ENTER or R — fly it again',
    cx, 700, 21, AMBER, 'center', 'normal');
}
