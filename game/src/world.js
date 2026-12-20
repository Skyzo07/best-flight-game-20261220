// Emberline Canyon: the place itself. A river cuts a winding gorge through
// rust-red mesas; a small town clings to the east bank, and a single strip
// of asphalt waits on the southern bench. Everything here is a pure
// function of position, so the world is identical on every visit and the
// flight model can ask "how high is the ground?" without rendering.

export const RUNWAY = {
  cx: 1500, cz: 3400, elev: 42, halfLen: 620, halfWid: 26, headingDeg: 360,
};

export const TOWN = { z: -700, bank: 470 };

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Deterministic value noise: hash a lattice corner, blend smoothly.
function lattice(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

export function valueNoise(x, z, scale) {
  const gx = x / scale, gz = z / scale;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = lattice(ix, iz), b = lattice(ix + 1, iz);
  const c = lattice(ix, iz + 1), d = lattice(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

// The river's centreline: two lazy sine bends, north is -z.
export function riverCenterX(z) {
  return 720 * Math.sin(z * 0.00042) + 310 * Math.sin(z * 0.00107 + 1.7);
}

export function townCenter() {
  return { x: riverCenterX(TOWN.z) + TOWN.bank, z: TOWN.z };
}

// Ground elevation in metres. Valley floor near the water, walls that
// climb to a broken mesa plateau, flattened pads for strip and town.
export function terrainHeight(x, z) {
  const dRiver = Math.abs(x - riverCenterX(z));
  const wall = 1 - Math.exp(-Math.pow(dRiver / 1050, 2));
  let h = wall * 300;
  h += (valueNoise(x, z, 1500) - 0.5) * 190 * wall;
  h += (valueNoise(x + 9000, z - 4000, 460) - 0.5) * 84 * (0.25 + wall);
  h += (valueNoise(x - 3000, z + 7000, 150) - 0.5) * 16;
  h += smooth(260, 60, dRiver) * -6; // a shallow bed under the water
  // Southern bench the strip sits on, and the town pad: ease to flat.
  const dStrip = Math.hypot(x - RUNWAY.cx, (z - RUNWAY.cz) * 0.55);
  h = h * smooth(520, 1250, dStrip) + RUNWAY.elev * (1 - smooth(520, 1250, dStrip));
  const tc = townCenter();
  const dTown = Math.hypot(x - tc.x, z - tc.z);
  const townElev = 26;
  h = h * smooth(330, 780, dTown) + townElev * (1 - smooth(330, 780, dTown));
  return h;
}

export function groundSlope(x, z) {
  const e = 14;
  const dx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const dz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

// Is this point on the asphalt (with a little shoulder to spare)?
export function onRunway(x, z, pad = 0) {
  return Math.abs(x - RUNWAY.cx) <= RUNWAY.halfWid + pad &&
         Math.abs(z - RUNWAY.cz) <= RUNWAY.halfLen + pad;
}

// The circuit: ten gates threaded up the gorge, over the town, around the
// far bend, then home. Altitudes step up as the walls close in.
export function ringCourse(level = 1) {
  const shrink = Math.max(0.62, 1 - (level - 1) * 0.09);
  const gates = [
    { z: 2150, off: -260, alt: 170, r: 62 },
    { z: 1250, off: 120, alt: 150, r: 58 },
    { z: 350, off: -90, alt: 205, r: 55 },
    { z: -700, off: 430, alt: 185, r: 54 },
    { z: -1650, off: -60, alt: 260, r: 52 },
    { z: -2550, off: 180, alt: 300, r: 50 },
    { z: -3450, off: -240, alt: 345, r: 48 },
    { z: -4350, off: 60, alt: 390, r: 47 },
    { z: -3350, off: 720, alt: 470, r: 50 },
    { z: -600, off: 1050, alt: 430, r: 56 },
  ];
  return gates.map((g, i) => ({
    index: i,
    x: riverCenterX(g.z) + g.off,
    y: g.alt,
    z: g.z,
    r: g.r * shrink,
    passed: false,
  }));
}

// Town buildings: a seeded scatter of flat-roofed blocks on the pad,
// taller near the water tower at the middle.
export function townBlocks() {
  const tc = townCenter();
  const blocks = [];
  let seed = 1234567;
  const rnd = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    return ((seed >>> 9) & 0xffff) / 0xffff;
  };
  for (let i = 0; i < 74; i++) {
    const ang = rnd() * Math.PI * 2;
    const dist = 40 + Math.pow(rnd(), 0.7) * 300;
    const x = tc.x + Math.cos(ang) * dist;
    const z = tc.z + Math.sin(ang) * dist * 0.8;
    if (Math.abs(x - tc.x) < 26) continue; // keep the main street clear
    const tall = Math.max(0, 1 - dist / 330);
    blocks.push({
      x, z,
      w: 18 + rnd() * 30,
      d: 18 + rnd() * 30,
      h: 10 + rnd() * 16 + tall * tall * 46,
      tone: rnd(),
      lit: rnd(),
    });
  }
  return blocks;
}

// Cottonwood trees hugging the banks, plus scrub dots on the benches.
// Generated once per 400 m cell so they stream with the camera.
export function treesInCell(cx, cz) {
  const trees = [];
  let seed = (cx * 73856093) ^ (cz * 19349663) ^ 0x5eed;
  const rnd = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    return ((seed >>> 9) & 0xffff) / 0xffff;
  };
  for (let i = 0; i < 26; i++) {
    const x = cx * 400 + rnd() * 400;
    const z = cz * 400 + rnd() * 400;
    const dRiver = Math.abs(x - riverCenterX(z));
    const nearWater = dRiver > 85 && dRiver < 330;
    const onBench = dRiver >= 330 && rnd() < 0.07;
    if (!nearWater && !onBench) continue;
    if (onRunway(x, z, 90)) continue;
    trees.push({ x, z, s: (nearWater ? 1 : 0.55) * (0.75 + rnd() * 0.7), tone: rnd() });
  }
  return trees;
}

// Clouds: a fixed constellation of billboards drifting slowly east.
export function cloudField() {
  const clouds = [];
  let seed = 987654;
  const rnd = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    return ((seed >>> 9) & 0xffff) / 0xffff;
  };
  for (let i = 0; i < 34; i++) {
    clouds.push({
      x: (rnd() - 0.5) * 15000,
      y: 980 + rnd() * 560,
      z: (rnd() - 0.5) * 15000,
      w: 340 + rnd() * 640,
      puff: 3 + Math.floor(rnd() * 4),
      tone: rnd(),
    });
  }
  return clouds;
}

export { clamp, smooth };
