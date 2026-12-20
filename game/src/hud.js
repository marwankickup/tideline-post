// hud.js — lit flight instruments for Tideline Post: tapes, horizon, compass, gauges.
// One job: show altitude, speed, heading, fuel and hull so the pilot can fly by them.

import { knotsFromMetersPerSecond, feetFromMeters, headingDegrees, bearingToDegrees, clamp } from "./flight-model.js";
import { ISLANDS, BEACONS, WORLD } from "./terrain.js";
import { crosswindForSortie, stormFrontLineZ } from "./weather.js";

const LIT = "#bffbff";
const AMBER = "#ffd166";
const PANEL = "rgba(6,18,28,0.78)";
const EDGE = "rgba(120,220,255,0.55)";

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
}

export function drawSpeedTape(ctx, plane, x, y) {
  const knots = knotsFromMetersPerSecond(plane.speed);
  panel(ctx, x, y, 86, 230);
  ctx.fillStyle = LIT;
  ctx.font = "bold 13px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("SPEED kt", x + 43, y + 20);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 4, y + 28, 78, 168);
  ctx.clip();
  ctx.font = "13px system-ui, sans-serif";
  for (let k = Math.floor((knots - 45) / 10) * 10; k <= knots + 45; k += 10) {
    if (k < 0) continue;
    const ty = y + 112 - (k - knots) * 1.9;
    ctx.strokeStyle = k < 34 ? "#ff7b7b" : "rgba(191,251,255,0.6)";
    ctx.beginPath(); ctx.moveTo(x + 8, ty); ctx.lineTo(x + 26, ty); ctx.stroke();
    ctx.fillStyle = k < 34 ? "#ff9b9b" : LIT;
    ctx.textAlign = "left";
    ctx.fillText(String(k), x + 30, ty + 4);
  }
  ctx.restore();
  ctx.fillStyle = "#06222e";
  ctx.fillRect(x + 6, y + 96, 74, 32);
  ctx.strokeStyle = AMBER; ctx.strokeRect(x + 6, y + 96, 74, 32);
  ctx.fillStyle = AMBER;
  ctx.font = "bold 24px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(String(knots), x + 43, y + 120);
  ctx.font = "bold 11px system-ui, sans-serif";
  ctx.fillStyle = plane.stalled ? "#ff6b6b" : "rgba(191,251,255,0.75)";
  ctx.fillText(plane.stalled ? "STALL" : "STALL 33", x + 43, y + 218);
}

export function drawAltitudeTape(ctx, plane, x, y) {
  const feet = feetFromMeters(Math.max(0, plane.y));
  panel(ctx, x, y, 96, 230);
  ctx.fillStyle = LIT;
  ctx.font = "bold 13px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("ALTITUDE ft", x + 48, y + 20);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 4, y + 28, 88, 168);
  ctx.clip();
  ctx.font = "13px system-ui, sans-serif";
  for (let f = Math.floor((feet - 450) / 100) * 100; f <= feet + 450; f += 100) {
    if (f < 0) continue;
    const ty = y + 112 - (f - feet) * 0.19;
    ctx.strokeStyle = "rgba(191,251,255,0.6)";
    ctx.beginPath(); ctx.moveTo(x + 62, ty); ctx.lineTo(x + 84, ty); ctx.stroke();
    ctx.fillStyle = LIT;
    ctx.textAlign = "right";
    ctx.fillText(String(f), x + 58, ty + 4);
  }
  ctx.restore();
  ctx.fillStyle = "#06222e";
  ctx.fillRect(x + 6, y + 96, 84, 32);
  ctx.strokeStyle = AMBER; ctx.strokeRect(x + 6, y + 96, 84, 32);
  ctx.fillStyle = AMBER;
  ctx.font = "bold 22px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(String(feet), x + 48, y + 120);
  const vsFpm = Math.round(plane.verticalSpeed * 196.85);
  ctx.font = "bold 12px system-ui, sans-serif";
  ctx.fillStyle = vsFpm >= 0 ? "#9dffb0" : "#ffb3b3";
  ctx.fillText((vsFpm >= 0 ? "▲ " : "▼ ") + Math.abs(vsFpm) + " fpm", x + 48, y + 218);
}

export function drawCompassStrip(ctx, plane, cx, y, width) {
  const hdg = headingDegrees(plane.heading);
  panel(ctx, cx - width / 2, y, width, 54);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - width / 2 + 4, y + 4, width - 8, 46);
  ctx.clip();
  ctx.font = "bold 14px system-ui, sans-serif";
  ctx.textAlign = "center";
  const names = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" };
  for (let d = Math.floor((hdg - 70) / 5) * 5; d <= hdg + 70; d += 5) {
    const wrapped = ((d % 360) + 360) % 360;
    const sx = cx + (d - hdg) * 3.4;
    const major = wrapped % 45 === 0;
    ctx.strokeStyle = major ? AMBER : "rgba(191,251,255,0.55)";
    ctx.beginPath(); ctx.moveTo(sx, y + (major ? 26 : 32)); ctx.lineTo(sx, y + 40); ctx.stroke();
    if (major) {
      ctx.fillStyle = wrapped === 0 ? "#ff8f8f" : AMBER;
      ctx.fillText(names[wrapped], sx, y + 21);
    } else if (wrapped % 30 === 0) {
      ctx.fillStyle = LIT;
      ctx.font = "11px system-ui, sans-serif";
      ctx.fillText(String(wrapped / 10).padStart(2, "0"), sx, y + 21);
      ctx.font = "bold 14px system-ui, sans-serif";
    }
  }
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  ctx.moveTo(cx - 7, y + 44); ctx.lineTo(cx + 7, y + 44); ctx.lineTo(cx, y + 34); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#06222e";
  ctx.fillRect(cx - 52, y + 38, 104, 15);
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1;
  ctx.strokeRect(cx - 52, y + 38, 104, 15);
  ctx.fillStyle = AMBER;
  ctx.font = "bold 12px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("HDG " + String(hdg).padStart(3, "0") + "°", cx, y + 50);
}

export function drawArtificialHorizon(ctx, plane, cx, cy, radius) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  const pitchOffset = plane.pitch * radius * 1.5;
  ctx.fillStyle = "#2e6ea8";
  ctx.fillRect(-radius * 1.6, -radius * 1.6 + pitchOffset, radius * 3.2, radius * 1.6);
  ctx.fillStyle = "#7a5a33";
  ctx.fillRect(-radius * 1.6, pitchOffset, radius * 3.2, radius * 1.6);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-radius * 1.6, pitchOffset); ctx.lineTo(radius * 1.6, pitchOffset); ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  ctx.lineWidth = 1.2;
  for (const p of [-0.2, 0.2]) {
    const ly = pitchOffset - p * radius * 1.5;
    ctx.beginPath(); ctx.moveTo(-radius * 0.35, ly); ctx.lineTo(radius * 0.35, ly); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - radius * 0.55, cy); ctx.lineTo(cx - radius * 0.18, cy);
  ctx.moveTo(cx + radius * 0.18, cy); ctx.lineTo(cx + radius * 0.55, cy);
  ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.arc(cx, cy, 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = LIT;
  ctx.font = "bold 11px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("ATTITUDE", cx, cy + radius + 16);
}

export function drawFuelGauge(ctx, plane, x, y, w) {
  const pct = clamp(plane.fuel / plane.fuelCapacity, 0, 1);
  panel(ctx, x, y, w, 52);
  ctx.fillStyle = LIT;
  ctx.font = "bold 12px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("FUEL", x + 10, y + 18);
  ctx.fillStyle = pct < 0.18 ? "#ff6b6b" : AMBER;
  ctx.textAlign = "right";
  ctx.fillText(Math.round(pct * 100) + "%", x + w - 10, y + 18);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(x + 10, y + 26, w - 20, 14);
  ctx.fillStyle = pct < 0.18 ? "#ff5252" : pct < 0.35 ? "#ffb84d" : "#57d977";
  ctx.fillRect(x + 10, y + 26, (w - 20) * pct, 14);
  ctx.strokeStyle = "rgba(255,255,255,0.4)";
  ctx.strokeRect(x + 10, y + 26, w - 20, 14);
}

export function drawHullBar(ctx, plane, x, y, w) {
  const pct = clamp(plane.hull / 100, 0, 1);
  panel(ctx, x, y, w, 52);
  ctx.fillStyle = LIT;
  ctx.font = "bold 12px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("HULL", x + 10, y + 18);
  ctx.fillStyle = pct < 0.3 ? "#ff6b6b" : AMBER;
  ctx.textAlign = "right";
  ctx.fillText(Math.round(plane.hull) + "%", x + w - 10, y + 18);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(x + 10, y + 26, w - 20, 14);
  ctx.fillStyle = pct < 0.3 ? "#ff5252" : pct < 0.6 ? "#ffb84d" : "#4dc3ff";
  ctx.fillRect(x + 10, y + 26, (w - 20) * pct, 14);
  ctx.strokeStyle = "rgba(255,255,255,0.4)";
  ctx.strokeRect(x + 10, y + 26, w - 20, 14);
}

export function drawThrottleBar(ctx, plane, x, y, w) {
  panel(ctx, x, y, w, 52);
  ctx.fillStyle = LIT;
  ctx.font = "bold 12px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("THROTTLE", x + 10, y + 18);
  ctx.fillStyle = AMBER;
  ctx.textAlign = "right";
  ctx.fillText(Math.round(plane.throttle * 100) + "%", x + w - 10, y + 18);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(x + 10, y + 26, w - 20, 14);
  ctx.fillStyle = "#ffd166";
  ctx.fillRect(x + 10, y + 26, (w - 20) * plane.throttle, 14);
  ctx.strokeStyle = "rgba(255,255,255,0.4)";
  ctx.strokeRect(x + 10, y + 26, w - 20, 14);
}

export function drawMissionBanner(ctx, run, plane, width) {
  const obj = run.objectives[run.objectiveIndex];
  panel(ctx, width / 2 - 330, 78, 660, 58);
  ctx.textAlign = "center";
  ctx.fillStyle = AMBER;
  ctx.font = "bold 17px system-ui, sans-serif";
  ctx.fillText("SORTIE " + run.sortie.id + " · " + run.sortie.name.toUpperCase(), width / 2, 100);
  ctx.fillStyle = "#ffffff";
  ctx.font = "15px system-ui, sans-serif";
  if (obj) {
    const dist = Math.round(Math.hypot(plane.x - obj.x, plane.z - obj.z));
    const brg = bearingToDegrees(plane.x, plane.z, obj.x, obj.z);
    ctx.fillText(obj.label + "  ·  " + dist + " m  ·  BRG " + String(brg).padStart(3, "0") + "°  ·  " + (run.objectiveIndex + 1) + "/" + run.objectives.length, width / 2, 124);
  } else {
    ctx.fillText("Sortie complete", width / 2, 124);
  }
}

export function drawWarnings(ctx, plane, stormIntensity, width, time) {
  const warnings = [];
  if (plane.stalled) warnings.push("STALL — NOSE DOWN, ADD POWER");
  if (plane.overspeeding) warnings.push("OVERSPEED — REDUCE THROTTLE");
  if (plane.fuel / plane.fuelCapacity < 0.18 && plane.fuel > 0) warnings.push("LOW FUEL");
  if (!plane.engineOn && plane.fuel <= 0) warnings.push("ENGINE OUT — GLIDE TO A LANDING");
  if (plane.hull < 30) warnings.push("HULL CRITICAL");
  if (stormIntensity > 0.35) warnings.push("STORM TURBULENCE");
  if (warnings.length === 0) return;
  const blink = Math.floor(time * 2.4) % 2 === 0;
  ctx.textAlign = "center";
  warnings.forEach((text, i) => {
    const y = 152 + i * 30;
    ctx.fillStyle = blink ? "rgba(140,10,10,0.88)" : "rgba(90,8,8,0.88)";
    ctx.beginPath();
    ctx.roundRect(width / 2 - 210, y - 19, 420, 26, 6);
    ctx.fill();
    ctx.strokeStyle = "#ff8f8f";
    ctx.stroke();
    ctx.fillStyle = "#ffe3e3";
    ctx.font = "bold 14px system-ui, sans-serif";
    ctx.fillText("⚠ " + text, width / 2, y);
  });
}

export function drawTargetMarker(ctx, sx, sy, distMeters, label) {
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(sx, sy - 16); ctx.lineTo(sx + 12, sy); ctx.lineTo(sx, sy + 16); ctx.lineTo(sx - 12, sy);
  ctx.closePath(); ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.font = "bold 13px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(label + " " + Math.round(distMeters) + "m", sx, sy - 24);
}

// drawWindReadout — the sortie's real crosswind: direction it blows FROM, knots, gust swing.
export function drawWindReadout(ctx, run, x, y, w) {
  const wind = crosswindForSortie(run.sortie);
  const speedKt = Math.round(Math.hypot(wind.east, wind.north) * 1.944);
  const fromDeg = ((Math.round(Math.atan2(-wind.east, -wind.north) * 180 / Math.PI) % 360) + 360) % 360;
  panel(ctx, x, y, w, 52);
  ctx.fillStyle = LIT;
  ctx.font = "bold 12px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("WIND", x + 10, y + 19);
  ctx.fillStyle = AMBER;
  ctx.font = "bold 15px system-ui, sans-serif";
  ctx.fillText(String(fromDeg).padStart(3, "0") + "° " + speedKt + " kt", x + 62, y + 19);
  ctx.fillStyle = "rgba(191,251,255,0.8)";
  ctx.font = "11px system-ui, sans-serif";
  ctx.fillText(wind.gust > 0.02 ? "GUST ±" + Math.round(wind.gust * 100) + "%" : "STEADY", x + 10, y + 38);
  // drift arrow: where the wind pushes the aircraft, north up
  const norm = Math.max(0.001, Math.hypot(wind.east, wind.north));
  const ax = x + w - 26, ay = y + 26;
  const dx = (wind.east / norm) * 13, dy = (-wind.north / norm) * 13;
  ctx.strokeStyle = "rgba(191,251,255,0.4)";
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(ax, ay, 15, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "rgba(191,251,255,0.8)";
  ctx.font = "bold 8px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("N", ax, ay - 17);
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(ax - dx, ay - dy); ctx.lineTo(ax + dx, ay + dy); ctx.stroke();
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.arc(ax + dx, ay + dy, 2.6, 0, Math.PI * 2); ctx.fill();
}

// drawObjectivePips — one pip per objective: cleared, active, still to fly.
export function drawObjectivePips(ctx, run, x, y, w) {
  panel(ctx, x, y, w, 40);
  ctx.fillStyle = LIT;
  ctx.font = "bold 11px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("OBJECTIVES", x + 10, y + 16);
  ctx.fillStyle = AMBER;
  ctx.textAlign = "right";
  ctx.fillText(run.objectiveIndex + "/" + run.objectives.length + " cleared", x + w - 10, y + 16);
  const gap = Math.min(26, (w - 24) / Math.max(1, run.objectives.length));
  run.objectives.forEach((obj, i) => {
    const px = x + 16 + i * gap, py = y + 29;
    if (i < run.objectiveIndex) {
      ctx.fillStyle = "#57d977";
      ctx.beginPath(); ctx.arc(px, py, 5.5, 0, Math.PI * 2); ctx.fill();
    } else if (i === run.objectiveIndex) {
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(px, py, 6, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = AMBER;
      ctx.beginPath(); ctx.arc(px, py, 2.2, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.strokeStyle = "rgba(191,251,255,0.45)";
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.stroke();
    }
  });
}

// drawMinimap — top-down archipelago centred on the aircraft: islands, runways, beacons,
// the active objective and the next one, and the aircraft arrow with north up.
export function drawMinimap(ctx, state, x, y, size) {
  const plane = state.plane, run = state.run;
  const range = 3400; // metres across the map
  const scale = size / range;
  const mapX = (wx) => x + size / 2 + (wx - plane.x) * scale;
  const mapY = (wz) => y + size / 2 - (wz - plane.z) * scale;
  panel(ctx, x, y, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 2, size - 4, size - 4, 7);
  ctx.clip();
  ctx.fillStyle = "#0d2f47";
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = "rgba(140,220,255,0.14)";
  ctx.lineWidth = 1;
  for (let g = -1500; g <= 1500; g += 500) {
    ctx.beginPath(); ctx.moveTo(mapX(plane.x + g), y); ctx.lineTo(mapX(plane.x + g), y + size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, mapY(plane.z + g)); ctx.lineTo(x + size, mapY(plane.z + g)); ctx.stroke();
  }
  for (const island of ISLANDS) {
    const r = island.radius * scale;
    if (mapX(island.x) < x - r || mapX(island.x) > x + size + r || mapY(island.z) < y - r || mapY(island.z) > y + size + r) continue;
    ctx.fillStyle = "#e3d29b";
    ctx.beginPath(); ctx.ellipse(mapX(island.x), mapY(island.z), r, r * 0.78, 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#4c8a4f";
    ctx.beginPath(); ctx.ellipse(mapX(island.x) - r * 0.08, mapY(island.z) + r * 0.05, r * 0.8, r * 0.58, 0.3, 0, Math.PI * 2); ctx.fill();
  }
  if (run.sortie.storm) {
    ctx.strokeStyle = "rgba(255,120,120,0.8)";
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    for (let wx = plane.x - range / 2; wx <= plane.x + range / 2; wx += 160) {
      const sx = mapX(wx), sy = mapY(stormFrontLineZ(wx));
      if (wx === plane.x - range / 2) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const runway of [WORLD.homeRunway, WORLD.farRunway]) {
    const s = Math.sin(runway.heading), c = Math.cos(runway.heading);
    const hl = runway.length / 2;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(mapX(runway.x - s * hl), mapY(runway.z - c * hl));
    ctx.lineTo(mapX(runway.x + s * hl), mapY(runway.z + c * hl));
    ctx.stroke();
  }
  for (const beacon of BEACONS) {
    ctx.fillStyle = "#ffe9a3";
    ctx.beginPath(); ctx.arc(mapX(beacon.x), mapY(beacon.z), 2.2, 0, Math.PI * 2); ctx.fill();
  }
  const active = run.objectives[run.objectiveIndex];
  if (active) {
    ctx.strokeStyle = "rgba(255,209,102,0.75)";
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(mapX(plane.x), mapY(plane.z)); ctx.lineTo(mapX(active.x), mapY(active.z)); ctx.stroke();
    ctx.setLineDash([]);
  }
  run.objectives.forEach((obj, i) => {
    if (i < run.objectiveIndex) return;
    const ox = mapX(obj.x), oy = mapY(obj.z);
    if (i === run.objectiveIndex) {
      const pulse = 5 + Math.sin(state.time * 3.2) * 1.2;
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(ox, oy - pulse - 3); ctx.lineTo(ox + pulse + 3, oy); ctx.lineTo(ox, oy + pulse + 3); ctx.lineTo(ox - pulse - 3, oy);
      ctx.closePath(); ctx.stroke();
      ctx.fillStyle = AMBER;
      ctx.beginPath(); ctx.arc(ox, oy, 2, 0, Math.PI * 2); ctx.fill();
    } else if (i === run.objectiveIndex + 1) {
      ctx.fillStyle = "#7ce7ff";
      ctx.beginPath(); ctx.arc(ox, oy, 3.4, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = "rgba(191,251,255,0.4)";
      ctx.beginPath(); ctx.arc(ox, oy, 2.2, 0, Math.PI * 2); ctx.fill();
    }
  });
  // aircraft arrow, rotated to heading (north up)
  const px = mapX(plane.x), py = mapY(plane.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(plane.heading);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#06222e";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3.4); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.fillStyle = LIT;
  ctx.font = "bold 10px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("ARCHIPELAGO", x + 8, y + 14);
  ctx.textAlign = "right";
  ctx.fillText("3.4 km", x + size - 8, y + 14);
  ctx.fillStyle = "#ff8f8f";
  ctx.font = "bold 12px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("N", x + size / 2, y + 15);
  ctx.beginPath();
  ctx.moveTo(x + size / 2, y + 18); ctx.lineTo(x + size / 2 - 3.4, y + 24); ctx.lineTo(x + size / 2 + 3.4, y + 24);
  ctx.closePath(); ctx.fill();
}

export function drawFlightHud(ctx, state, width, height) {
  const plane = state.plane;
  drawCompassStrip(ctx, plane, width / 2, 10, 460);
  drawMissionBanner(ctx, state.run, plane, width);
  drawWindReadout(ctx, state.run, 14, 10, 214);
  drawObjectivePips(ctx, state.run, 14, 70, 214);
  drawMinimap(ctx, state, width - 190, 10, 176);
  drawSpeedTape(ctx, plane, 14, height / 2 - 130);
  drawAltitudeTape(ctx, plane, width - 110, height / 2 - 130);
  drawArtificialHorizon(ctx, plane, width / 2, height - 118, 52);
  drawFuelGauge(ctx, plane, 14, height - 122, 190);
  drawHullBar(ctx, plane, 14, height - 64, 190);
  drawThrottleBar(ctx, plane, width - 204, height - 64, 190);
  drawWarnings(ctx, plane, state.stormIntensity, width, state.time);
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.font = "12px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText("SHIFT/CTRL throttle · WASD/arrows fly · mouse steer · R restart", width - 14, height - 76);
  ctx.textAlign = "left";
  ctx.fillText("Credits " + state.career.credits + " · " + formatElapsed(state.run.elapsed), 14, height - 136);
}

export function formatElapsed(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return m + ":" + String(s).padStart(2, "0");
}
