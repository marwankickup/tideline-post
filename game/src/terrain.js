// terrain.js — the Tideline archipelago: islands, sea, runways, beacons, height field.
// One job: describe the world the pilot flies over and answer "how high is the ground here".

export const WORLD = {
  seaLevel: 0,
  homeRunway: { x: 0, z: 0, heading: 0, length: 320, width: 30, elevation: 7 },
  farRunway: { x: 2200, z: 2400, heading: 0.6, length: 260, width: 26, elevation: 6 },
  rescueBay: { x: 1560, z: -640, radius: 190 },
  refuelIslet: { x: 1100, z: 1250, radius: 150 },
};

export function buildArchipelago() {
  return [
    { name: "Port Sable", x: 0, z: 0, radius: 460, height: 44, seed: 11 },
    { name: "Kestrel Cay", x: 900, z: 1450, radius: 320, height: 52, seed: 23 },
    { name: "Mail Rock", x: -1250, z: 950, radius: 240, height: 36, seed: 37 },
    { name: "Rescue Bay Isle", x: 1650, z: -700, radius: 330, height: 40, seed: 41 },
    { name: "Storm Cape", x: -450, z: 2650, radius: 380, height: 62, seed: 53 },
    { name: "Beacon Shoal A", x: 620, z: 2050, radius: 150, height: 18, seed: 61 },
    { name: "Beacon Shoal B", x: 1250, z: 2250, radius: 140, height: 16, seed: 67 },
    { name: "Fuel Islet", x: 1100, z: 1250, radius: 170, height: 20, seed: 71 },
    { name: "Far Atoll", x: 2200, z: 2400, radius: 400, height: 38, seed: 83 },
    { name: "West Reef", x: -1900, z: -300, radius: 260, height: 26, seed: 89 },
    { name: "South Sand", x: -300, z: -1500, radius: 300, height: 22, seed: 97 },
    { name: "North Watch", x: 300, z: 3300, radius: 300, height: 48, seed: 103 },
  ];
}

export const ISLANDS = buildArchipelago();

export function buildBeacons() {
  return [
    { name: "Sable Light", x: 240, z: 300, height: 46 },
    { name: "Kestrel Light", x: 980, z: 1560, height: 52 },
    { name: "Mail Rock Light", x: -1180, z: 1010, height: 40 },
    { name: "Shoal A Light", x: 620, z: 2050, height: 30 },
    { name: "Shoal B Light", x: 1250, z: 2250, height: 28 },
    { name: "Far Atoll Light", x: 2060, z: 2260, height: 44 },
  ];
}

export const BEACONS = buildBeacons();

function hashNoise(ix, iz, seed) {
  let h = (ix * 374761393 + iz * 668265263 + seed * 1274126177) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

export function valueNoise(x, z, seed) {
  const scale = 0.006;
  const gx = x * scale, gz = z * scale;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hashNoise(ix, iz, seed), b = hashNoise(ix + 1, iz, seed);
  const c = hashNoise(ix, iz + 1, seed), d = hashNoise(ix + 1, iz + 1, seed);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

export function islandHeightAt(island, x, z) {
  const dx = x - island.x, dz = z - island.z;
  const d2 = dx * dx + dz * dz;
  const r = island.radius;
  if (d2 > r * r * 4) return -6;
  const fall = Math.exp(-d2 / (r * r * 0.55));
  const ridge = 0.55 + 0.7 * valueNoise(x, z, island.seed);
  const hill = island.height * fall * ridge;
  const shelf = -4 + 9 * Math.exp(-d2 / (r * r * 1.8));
  return Math.max(hill - 3.5, shelf);
}

function runwayFlatten(x, z, runway) {
  const dx = x - runway.x, dz = z - runway.z;
  const s = Math.sin(runway.heading), c = Math.cos(runway.heading);
  const along = dx * s + dz * c;
  const across = dx * c - dz * s;
  const halfL = runway.length / 2 + 60, halfW = runway.width / 2 + 55;
  if (Math.abs(along) > halfL || Math.abs(across) > halfW) return null;
  const t = Math.max(Math.abs(along) / halfL, Math.abs(across) / halfW);
  const blend = Math.min(1, Math.max(0, (t - 0.45) / 0.55));
  return { elevation: runway.elevation, blend: blend * blend };
}

export function terrainHeightAt(x, z) {
  let h = -5;
  for (const island of ISLANDS) {
    const ih = islandHeightAt(island, x, z);
    if (ih > h) h = ih;
  }
  for (const runway of [WORLD.homeRunway, WORLD.farRunway]) {
    const flat = runwayFlatten(x, z, runway);
    if (flat) h = flat.elevation + (h - flat.elevation) * flat.blend;
  }
  const bayDx = x - WORLD.rescueBay.x, bayDz = z - WORLD.rescueBay.z;
  const bayD = Math.sqrt(bayDx * bayDx + bayDz * bayDz);
  if (bayD < WORLD.rescueBay.radius) h = Math.min(h, -1.5 + (bayD / WORLD.rescueBay.radius) * 2);
  return h;
}

export function isOverWater(x, z) {
  return terrainHeightAt(x, z) <= 0.4;
}

export function nearestRunway(x, z) {
  let best = null, bestD = Infinity;
  for (const runway of [WORLD.homeRunway, WORLD.farRunway]) {
    const d = Math.hypot(x - runway.x, z - runway.z);
    if (d < bestD) { bestD = d; best = runway; }
  }
  return best;
}

export function distanceToRunwayCenterline(x, z, runway) {
  const dx = x - runway.x, dz = z - runway.z;
  const s = Math.sin(runway.heading), c = Math.cos(runway.heading);
  return { along: dx * s + dz * c, across: dx * c - dz * s };
}

export function isOnRunway(x, z, runway) {
  const { along, across } = distanceToRunwayCenterline(x, z, runway);
  return Math.abs(along) <= runway.length / 2 && Math.abs(across) <= runway.width / 2;
}

export function terrainColorFor(height, x, z, night, time = 0) {
  if (height <= 0.4) {
    if (height > -0.85) return night ? [58, 74, 88] : [216, 238, 240]; // shoreline foam
    if (height > -2.6) return night ? [20, 44, 66] : [86, 168, 178]; // shallow shelf
    const sparkle = valueNoise(x * 3, z * 3, 7);
    const wave = Math.sin(x * 0.045 + z * 0.031 + time * 1.35); // gentle wave bands
    if (night) return sparkle > 0.72 ? [16, 34, 58] : [9, 22, 42];
    if (wave > 0.9) return [74, 150, 182];
    return sparkle > 0.74 ? [46, 128, 160] : [30, 102, 138];
  }
  if (height < 1.1) return night ? [48, 44, 34] : [198, 180, 126]; // wet sand
  if (height < 2.2) return night ? [52, 48, 36] : [214, 196, 140];
  if (height < 9) {
    if (night) return [24, 44, 30];
    return valueNoise(x, z, 19) > 0.6 ? [116, 166, 84] : [96, 152, 74]; // patchy grass
  }
  if (height < 22) return night ? [20, 38, 28] : [66, 124, 62];
  if (height < 38) return night ? [30, 34, 30] : [92, 104, 72];
  return night ? [44, 46, 52] : [128, 124, 112];
}

// terrainShadeFor — per-vertex light factor from height and slope, so hills read as relief.
export function terrainShadeFor(height, slopeRatio) {
  const slopeShade = 1.1 - Math.min(0.42, slopeRatio * 0.9);
  const heightLift = Math.min(0.06, Math.max(0, height) * 0.0012);
  return Math.max(0.66, Math.min(1.14, slopeShade + heightLift));
}

// buildTreeField — deterministic billboard trees on gentle lowland, clear of both runways.
export function buildTreeField() {
  const trees = [];
  for (const island of ISLANDS) {
    const step = 27;
    const span = island.radius * 1.35;
    let placed = 0;
    for (let gx = -span; gx <= span && placed < 170; gx += step) {
      for (let gz = -span; gz <= span && placed < 170; gz += step) {
        const jx = (hashNoise(Math.round(gx), Math.round(gz), island.seed + 31) - 0.5) * 18;
        const jz = (hashNoise(Math.round(gz), Math.round(gx), island.seed + 47) - 0.5) * 18;
        const x = island.x + gx + jx, z = island.z + gz + jz;
        const h = terrainHeightAt(x, z);
        if (h < 2.8 || h > 27) continue;
        if (valueNoise(x, z, island.seed + 5) < 0.4) continue; // clumped groves
        if (hashNoise(Math.round(x * 0.37), Math.round(z * 0.37), island.seed + 91) < 0.34) continue;
        const slope = Math.abs(terrainHeightAt(x + 9, z) - h) + Math.abs(terrainHeightAt(x, z + 9) - h);
        if (slope > 7.5) continue;
        let nearRunway = false;
        for (const runway of [WORLD.homeRunway, WORLD.farRunway]) {
          const { along, across } = distanceToRunwayCenterline(x, z, runway);
          if (Math.abs(along) < runway.length / 2 + 46 && Math.abs(across) < runway.width / 2 + 46) nearRunway = true;
        }
        if (nearRunway) continue;
        const size = 7 + hashNoise(Math.round(x), Math.round(z), island.seed + 113) * 6.5;
        trees.push({ x, z, y: h, size, tone: hashNoise(Math.round(z * 0.53), Math.round(x * 0.53), island.seed + 131) });
        placed++;
      }
    }
  }
  return trees;
}

export const TREE_FIELD = buildTreeField();

export function buildCloudField(seed) {
  const clouds = [];
  let s = seed * 7919 + 13;
  const rand = () => { s = (Math.imul(s, 1103515245) + 12345) | 0; return ((s >>> 0) % 10000) / 10000; };
  for (let i = 0; i < 46; i++) {
    clouds.push({
      x: -2600 + rand() * 5600,
      z: -1800 + rand() * 5600,
      y: 230 + rand() * 130,
      size: 120 + rand() * 220,
      puff: 0.5 + rand() * 0.5,
    });
  }
  return clouds;
}
