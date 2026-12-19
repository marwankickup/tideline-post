// weather.js — wind, the storm front, rain and turbulence for Tideline Post.
// One job: decide what the air does to the aircraft on each sortie.

export function stormFrontLineZ(x) {
  return 1950 + Math.sin(x * 0.0011) * 220 + Math.sin(x * 0.00037) * 140;
}

export function stormFrontAt(x, z, stormActive) {
  if (!stormActive) return 0;
  const line = stormFrontLineZ(x);
  const dist = Math.abs(z - line);
  if (dist > 520) return 0;
  const core = 1 - dist / 520;
  return Math.min(1, core * 1.6);
}

export function crosswindForSortie(sortie) {
  return {
    east: sortie.windEast ?? 0,
    north: sortie.windNorth ?? 0,
    gust: sortie.gust ?? 0,
  };
}

export function applyCrosswindDrift(plane, wind, dt, time) {
  const gustFactor = 1 + wind.gust * Math.sin(time * 1.7 + plane.x * 0.002);
  plane.x += wind.east * gustFactor * dt * 0.55;
  plane.z += wind.north * gustFactor * dt * 0.55;
  return gustFactor;
}

export function turbulenceAt(plane, wind, stormIntensity, time) {
  const base = wind.gust * 0.35;
  const stormShake = stormIntensity * 1.4;
  const n = Math.sin(time * 7.3) * 0.5 + Math.sin(time * 11.1 + 2) * 0.3 + Math.sin(time * 3.7) * 0.2;
  return {
    rollKick: n * (base + stormShake) * 0.14,
    pitchKick: Math.sin(time * 5.9 + 1) * (base + stormShake) * 0.09,
    altitudeKick: Math.sin(time * 4.3) * stormIntensity * 2.4,
    shake: Math.min(1, base + stormShake),
  };
}

export function rainIntensityFor(stormIntensity) {
  return Math.max(0, Math.min(1, stormIntensity * 1.25));
}

export function skyPaletteFor(sortie, stormIntensity) {
  if (sortie.night) {
    return {
      top: [6, 10, 30], mid: [14, 24, 56], horizon: [38, 52, 84],
      fog: [22, 34, 60], sunGlow: [120, 140, 190], cloud: [30, 40, 66],
    };
  }
  const dark = stormIntensity * 0.55;
  const mix = (a, b) => Math.round(a + (b - a) * dark);
  return {
    top: [mix(64, 40), mix(122, 52), mix(190, 66)],
    mid: [mix(120, 62), mix(172, 76), mix(222, 92)],
    horizon: [mix(196, 96), mix(222, 108), mix(236, 120)],
    fog: [mix(178, 88), mix(206, 100), mix(226, 112)],
    sunGlow: [255, 236, 180],
    cloud: [mix(248, 96), mix(250, 102), mix(252, 112)],
  };
}

export function lightningFlashAt(time, stormIntensity) {
  if (stormIntensity < 0.45) return 0;
  const cycle = Math.floor(time * 0.55);
  const phase = time * 0.55 - cycle;
  const seedHit = Math.sin(cycle * 127.1) * 43758.5453;
  const hit = (seedHit - Math.floor(seedHit)) > 0.55;
  if (!hit) return 0;
  if (phase < 0.05) return 0.75;
  if (phase < 0.09) return 0.2;
  if (phase < 0.14) return 0.55;
  return 0;
}
