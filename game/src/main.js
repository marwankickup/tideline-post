// main.js — Tideline Post: a bush-plane mail and rescue career over a tidal archipelago.
// One job: run the game loop, draw the world, and move between mission map, flight and debrief.

import { ISLANDS, BEACONS, WORLD, TREE_FIELD, terrainHeightAt, terrainColorFor, terrainShadeFor, buildCloudField, isOnRunway } from "./terrain.js";
import { createPlaneState, updateFlightModel, applyStormDamage, clamp, wrapAngle } from "./flight-model.js";
import { SORTIES, REFIT_CATALOG, PAINT_UNLOCKS, startSortie, checkObjective, applyStormChoice, scoreSortie, createCareer, recordSortieResult, chooseRefit, currentObjective } from "./missions.js";
import { crosswindForSortie, applyCrosswindDrift, stormFrontAt, stormFrontLineZ, turbulenceAt, rainIntensityFor, skyPaletteFor, lightningFlashAt } from "./weather.js";
import { createChaseCamera, updateChaseCamera, cameraBasis, projectPoint, projectTargetRing, resizeCamera } from "./camera.js";
import { createAudioEngine, startAudioOnFirstInput, updateEngineHum, playRingChime, playLandingThud, playWarningBeep } from "./audio.js";
import { drawFlightHud, drawTargetMarker, formatElapsed } from "./hud.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");

const params = new URLSearchParams(location.search);
const SHOT = params.get("shot") || "";
const SEED = Number(params.get("seed") || 1);

const state = {
  screen: "missions",
  time: 0,
  career: createCareer(),
  selectedSortie: 1,
  run: null,
  plane: null,
  camera: createChaseCamera(),
  audio: createAudioEngine(),
  clouds: buildCloudField(SEED),
  stormIntensity: 0,
  rain: 0,
  stormPrompt: false,
  debrief: null,
  message: "",
  messageUntil: 0,
  lastLanding: null,
  warningBeepAt: 0,
  refitFocus: 0,
};

const PAINTS = [
  { body: "#f2e7c9", trim: "#c8433c", wing: "#e8d9b0" },
  { body: "#d94f45", trim: "#f2e7c9", wing: "#c8433c" },
  { body: "#2a9d8f", trim: "#f2e7c9", wing: "#21867a" },
  { body: "#8d99ae", trim: "#2b2d42", wing: "#7a8699" },
  { body: "#e9c46a", trim: "#9c6644", wing: "#ddb254" },
];

const keys = new Set();
const mouse = { x: 0, y: 0, active: false, seen: false };
const clicks = [];

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  resizeCamera(state.camera, canvas.width, canvas.height);
}
window.addEventListener("resize", resizeCanvas);
resizeCanvas();

window.addEventListener("keydown", (e) => {
  keys.add(e.code);
  startAudioOnFirstInput(state.audio);
  handleKeyPress(e.code);
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("mousemove", (e) => {
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.seen = true;
  mouse.active = Math.abs(e.clientX - canvas.width / 2) > 30 || Math.abs(e.clientY - canvas.height / 2) > 30;
});
window.addEventListener("mousedown", (e) => {
  startAudioOnFirstInput(state.audio);
  clicks.push({ x: e.clientX, y: e.clientY });
});

function handleKeyPress(code) {
  if (state.screen === "missions") {
    if (state.career.refitPending) {
      if (code === "Digit1" || code === "Digit2" || code === "Digit3") {
        const idx = Number(code.slice(-1)) - 1;
        state.career.refit = chooseRefit(state.career.refit, REFIT_CATALOG[idx].id);
        state.career.refitPending = false;
        showMessage("Refit fitted: " + REFIT_CATALOG[idx].name);
      }
      return;
    }
    if (code === "ArrowUp" || code === "KeyW") state.selectedSortie = Math.max(1, state.selectedSortie - 1);
    if (code === "ArrowDown" || code === "KeyS") state.selectedSortie = Math.min(state.career.unlockedSortie, state.selectedSortie + 1);
    if (code === "Enter" || code === "Space") beginSortie(state.selectedSortie);
  } else if (state.screen === "flight") {
    if (state.stormPrompt) {
      if (code === "Digit1") resolveStormChoice("push");
      if (code === "Digit2") resolveStormChoice("divert");
    }
    if (code === "KeyR") beginSortie(state.run.sortie.id);
    if (code === "Escape") { state.screen = "missions"; }
  } else if (state.screen === "debrief") {
    if (code === "Enter" || code === "Space") { state.screen = "missions"; state.debrief = null; }
    if (code === "KeyR") beginSortie(state.run.sortie.id);
  }
}

function showMessage(text) {
  state.message = text;
  state.messageUntil = state.time + 4;
  if (statusEl) statusEl.textContent = text;
}

export function beginSortie(sortieId) {
  const sortie = SORTIES.find((s) => s.id === sortieId) || SORTIES[0];
  const refit = { ...state.career.refit, heavy: Boolean(sortie.heavy) };
  state.run = startSortie(state.career, sortieId);
  state.plane = createPlaneState(refit);
  state.refit = refit;
  state.screen = "flight";
  state.stormPrompt = false;
  state.debrief = null;
  state.lastLanding = null;
  state.camera.x = state.plane.x; state.camera.z = state.plane.z - 30; state.camera.y = state.plane.y + 8;
  showMessage("Sortie " + sortie.id + ": " + sortie.name + " — throttle up (SHIFT), rotate at 42 kt (W / ↑)");
}

function resolveStormChoice(choice) {
  state.stormPrompt = false;
  applyStormChoice(state.run, choice);
  showMessage(choice === "push" ? "Pushing through the front. Hold her steady." : "Diverting east around the front. Watch your fuel.");
}

function readFlightInput() {
  let pitchInput = 0, rollInput = 0, throttleDelta = 0;
  if (keys.has("KeyW") || keys.has("ArrowUp")) pitchInput += 1;
  if (keys.has("KeyS") || keys.has("ArrowDown")) pitchInput -= 1;
  if (keys.has("KeyA") || keys.has("ArrowLeft")) rollInput -= 1;
  if (keys.has("KeyD") || keys.has("ArrowRight")) rollInput += 1;
  if (keys.has("ShiftLeft") || keys.has("ShiftRight")) throttleDelta += 1;
  if (keys.has("ControlLeft") || keys.has("ControlRight") || keys.has("KeyC")) throttleDelta -= 1;
  if (mouse.active && pitchInput === 0 && rollInput === 0) {
    rollInput = clamp((mouse.x - canvas.width / 2) / (canvas.width * 0.28), -1, 1);
    pitchInput = clamp((canvas.height / 2 - mouse.y) / (canvas.height * 0.28), -1, 1);
  }
  if (keys.has("Space")) throttleDelta -= 0.4;
  return { pitchInput, rollInput, throttleDelta };
}

function updateFlight(dt) {
  const plane = state.plane, run = state.run;
  run.elapsed += dt;
  const wind = crosswindForSortie(run.sortie);
  state.stormIntensity = stormFrontAt(plane.x, plane.z, run.sortie.storm);
  state.rain = rainIntensityFor(state.stormIntensity);
  const turb = turbulenceAt(plane, wind, state.stormIntensity, state.time);

  const input = readFlightInput();
  if (!plane.onGround) {
    input.rollInput = clamp(input.rollInput + turb.rollKick, -1.3, 1.3);
    input.pitchInput = clamp(input.pitchInput + turb.pitchKick, -1.3, 1.3);
  }
  const touchdown = updateFlightModel(plane, input, state.refit, dt);
  applyCrosswindDrift(plane, wind, dt, state.time);
  if (!plane.onGround) plane.y += turb.altitudeKick * dt;
  applyStormDamage(plane, state.stormIntensity, state.refit, dt);

  if (touchdown) {
    state.lastLanding = touchdown;
    playLandingThud(state.audio, touchdown.grade === "HARD" || touchdown.grade === "CRASH");
    if (touchdown.crash) {
      finishSortie(false, touchdown);
      return;
    }
    showMessage("Touchdown: " + touchdown.grade + (touchdown.damage ? " · hull -" + touchdown.damage : ""));
  }

  const result = checkObjective(run, plane, touchdown);
  if (result) {
    if (result.needsStormChoice) {
      state.stormPrompt = true;
      showMessage("Storm front ahead — press 1 to PUSH THROUGH or 2 to DIVERT");
    } else if (result.sortieComplete) {
      finishSortie(true, touchdown || state.lastLanding);
      return;
    } else if (result.advanced) {
      playRingChime(state.audio);
      showMessage(result.note + " ✓");
    }
  }

  if (plane.hull <= 0) { finishSortie(false, state.lastLanding); return; }
  if ((plane.stalled || plane.overspeeding || plane.fuel / plane.fuelCapacity < 0.15) && state.time > state.warningBeepAt) {
    playWarningBeep(state.audio);
    state.warningBeepAt = state.time + 1.6;
  }

  updateChaseCamera(state.camera, plane, dt, turb.shake);
  updateEngineHum(state.audio, plane);
}

function finishSortie(completed, landing) {
  const run = state.run, plane = state.plane;
  const grade = landing ? landing.grade : "HARD";
  const score = scoreSortie(run, plane, completed ? grade : "CRASH");
  if (completed) recordSortieResult(state.career, run, score, grade);
  state.debrief = {
    completed,
    grade: completed ? grade : "CRASH",
    landing: landing || { sinkRate: 0, headingError: 0, damage: 0, touchdownSpeed: 0 },
    score,
    hull: Math.round(plane.hull),
    fuel: Math.round(plane.fuel),
    elapsed: run.elapsed,
    events: [...run.events],
  };
  state.screen = "debrief";
  updateEngineHum(state.audio, { ...plane, engineOn: false, throttle: 0 });
}

// ---------------------------------------------------------------- rendering

function rgb(c) { return "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")"; }
function mixColor(a, b, t) { return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)); }

function drawSky(palette, night) {
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, rgb(palette.top));
  grad.addColorStop(0.52, rgb(palette.mid));
  grad.addColorStop(0.68, rgb(palette.horizon));
  grad.addColorStop(1, rgb(palette.fog));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (night) {
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    for (let i = 0; i < 90; i++) {
      const sx = (i * 173 + 41) % canvas.width;
      const sy = (i * 97 + 13) % (canvas.height * 0.45);
      ctx.fillRect(sx, sy, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1);
    }
    ctx.fillStyle = "#e8eef7";
    ctx.beginPath(); ctx.arc(canvas.width * 0.82, 70, 22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = rgb(palette.top);
    ctx.beginPath(); ctx.arc(canvas.width * 0.82 + 10, 64, 19, 0, Math.PI * 2); ctx.fill();
  } else {
    const sunX = canvas.width * 0.78, sunY = 96;
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 150);
    glow.addColorStop(0, "rgba(255,244,190,0.95)");
    glow.addColorStop(0.25, "rgba(255,236,180,0.35)");
    glow.addColorStop(1, "rgba(255,236,180,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 150, sunY - 150, 300, 300);
    ctx.fillStyle = "#fff3c4";
    ctx.beginPath(); ctx.arc(sunX, sunY, 24, 0, Math.PI * 2); ctx.fill();
  }
}

function drawTerrainGrid(basis, palette, night) {
  const plane = state.plane;
  const rows = 30, cols = 26;
  const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
  const rx = Math.cos(plane.heading), rz = -Math.sin(plane.heading);
  const halfFovTan = (canvas.width / 2) / state.camera.focal;
  const grid = [];
  for (let i = 0; i <= rows; i++) {
    const t = 14 + Math.pow(i / rows, 1.9) * 2700;
    const row = [];
    for (let j = 0; j <= cols; j++) {
      const lat = ((j / cols) - 0.5) * 2 * t * halfFovTan * 1.25;
      const wx = plane.x + fx * t + rx * lat;
      const wz = plane.z + fz * t + rz * lat;
      const wy = terrainHeightAt(wx, wz);
      row.push({ p: projectPoint(state.camera, basis, wx, wy, wz), h: wy, wx, wz, t });
    }
    grid.push(row);
  }
  // two shaded triangles per quad: slope light makes the relief read at a glance
  const shadeFor = (p, q, r) => {
    const hAvg = (p.h + q.h + r.h) / 3;
    const span = Math.max(6, Math.hypot(p.wx - r.wx, p.wz - r.wz));
    const slope = Math.max(Math.abs(p.h - r.h), Math.abs(q.h - r.h)) / span;
    let color = terrainColorFor(hAvg, p.wx, p.wz, night, state.time);
    const shade = terrainShadeFor(hAvg, slope);
    color = color.map((v) => Math.max(0, Math.min(255, Math.round(v * shade))));
    const fogT = clamp(p.t / 2600, 0, 0.88);
    return rgb(mixColor(color, palette.fog, fogT));
  };
  for (let i = rows - 1; i >= 0; i--) {
    for (let j = 0; j < cols; j++) {
      const a = grid[i][j], b = grid[i][j + 1], c = grid[i + 1][j + 1], d = grid[i + 1][j];
      if (!a.p || !b.p || !c.p || !d.p) continue;
      ctx.lineWidth = 1.6;
      ctx.fillStyle = shadeFor(a, b, c);
      ctx.strokeStyle = ctx.fillStyle;
      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y); ctx.lineTo(c.p.x, c.p.y);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = shadeFor(a, c, d);
      ctx.strokeStyle = ctx.fillStyle;
      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(c.p.x, c.p.y); ctx.lineTo(d.p.x, d.p.y);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
}

// drawTreeField — billboard pines and broadleaf canopies near the aircraft, fogged with distance.
function drawTreeField(basis, palette, night) {
  const plane = state.plane;
  const near = [];
  for (const tree of TREE_FIELD) {
    const dx = tree.x - plane.x, dz = tree.z - plane.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > 1500 * 1500) continue;
    near.push({ tree, d2 });
  }
  near.sort((a, b) => b.d2 - a.d2);
  const drawCount = Math.min(near.length, 240);
  for (let i = 0; i < drawCount; i++) {
    const { tree } = near[i];
    const base = projectPoint(state.camera, basis, tree.x, tree.y, tree.z);
    const top = projectPoint(state.camera, basis, tree.x, tree.y + tree.size, tree.z);
    if (!base || !top) continue;
    const hPx = base.y - top.y;
    if (hPx < 3 || hPx > 220) continue;
    const wPx = hPx * 0.52;
    const fogT = clamp(base.depth / 2600, 0, 0.88);
    const trunk = mixColor(night ? [40, 32, 24] : [96, 66, 40], palette.fog, fogT);
    const canopy = mixColor(night ? [16, 34, 24] : (tree.tone > 0.5 ? [46, 110, 52] : [62, 132, 62]), palette.fog, fogT);
    const canopyLight = mixColor(night ? [22, 44, 30] : [86, 156, 78], palette.fog, fogT);
    ctx.strokeStyle = rgb(trunk);
    ctx.lineWidth = Math.max(1, wPx * 0.09);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(base.x, base.y - hPx * 0.34); ctx.stroke();
    if (tree.tone > 0.72) {
      ctx.fillStyle = rgb(canopy);
      ctx.beginPath(); ctx.ellipse(base.x, base.y - hPx * 0.62, wPx * 0.55, hPx * 0.36, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = rgb(canopyLight);
      ctx.beginPath(); ctx.ellipse(base.x - wPx * 0.14, base.y - hPx * 0.72, wPx * 0.32, hPx * 0.2, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = rgb(canopy);
      ctx.beginPath();
      ctx.moveTo(base.x, top.y);
      ctx.lineTo(base.x + wPx * 0.5, base.y - hPx * 0.3);
      ctx.lineTo(base.x - wPx * 0.5, base.y - hPx * 0.3);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = rgb(canopyLight);
      ctx.beginPath();
      ctx.moveTo(base.x, top.y + hPx * 0.16);
      ctx.lineTo(base.x + wPx * 0.34, base.y - hPx * 0.34);
      ctx.lineTo(base.x - wPx * 0.34, base.y - hPx * 0.34);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawRunway(basis, runway, night) {
  const s = Math.sin(runway.heading), c = Math.cos(runway.heading);
  const corner = (along, across) => projectPoint(state.camera, basis,
    runway.x + s * along + c * across, runway.elevation + 0.4, runway.z + c * along - s * across);
  const hl = runway.length / 2, hw = runway.width / 2;
  const p1 = corner(-hl, -hw), p2 = corner(-hl, hw), p3 = corner(hl, hw), p4 = corner(hl, -hw);
  if (!p1 || !p2 || !p3 || !p4) return;
  ctx.fillStyle = night ? "#232830" : "#3c4148";
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = Math.max(1, p1.scale * 0.8);
  ctx.beginPath();
  for (let along = -hl + 18; along < hl; along += 30) {
    const a = corner(along, 0), b = corner(along + 14, 0);
    if (a && b) { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
  }
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const a = corner(-hl + 6, side * (hw * 0.25 + i * hw * 0.18));
      const b = corner(-hl + 26, side * (hw * 0.25 + i * hw * 0.18));
      if (a && b) {
        ctx.lineWidth = Math.max(1.5, a.scale * 1.6);
        ctx.strokeStyle = "#ffffff";
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
  }
  const lightColor = night ? "#ffe9a3" : "#fff7cc";
  for (let along = -hl; along <= hl; along += 32) {
    for (const side of [-1, 1]) {
      const p = corner(along, side * (hw + 3));
      if (!p) continue;
      const r = clamp(p.scale * 1.1, 1.2, 5);
      if (night) {
        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4);
        glow.addColorStop(0, "rgba(255,233,163,0.8)");
        glow.addColorStop(1, "rgba(255,233,163,0)");
        ctx.fillStyle = glow;
        ctx.beginPath(); ctx.arc(p.x, p.y, r * 4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = lightColor;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  const papiBase = corner(-hl + 30, hw + 14);
  if (papiBase) {
    const planeAlt = state.plane.y - runway.elevation;
    const dist = Math.max(1, Math.hypot(state.plane.x - runway.x, state.plane.z - runway.z));
    const glide = planeAlt / dist;
    for (let i = 0; i < 4; i++) {
      const p = corner(-hl + 30, hw + 8 + i * 5);
      if (!p) continue;
      ctx.fillStyle = glide > 0.055 + i * 0.008 ? "#ffffff" : "#ff4d4d";
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 1.4, 1.5, 5), 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawRings(basis) {
  const run = state.run;
  run.objectives.forEach((obj, idx) => {
    if (obj.kind !== "ring" && obj.kind !== "beacon") return;
    if (idx < run.objectiveIndex) return;
    const active = idx === run.objectiveIndex;
    const ringObj = obj.kind === "beacon" ? { ...obj, radius: 40 } : obj;
    const pts = projectTargetRing(state.camera, basis, ringObj, state.time, active);
    if (pts.some((p) => !p)) return;
    ctx.strokeStyle = active ? "#ffd166" : "rgba(160,220,255,0.5)";
    ctx.lineWidth = active ? 7 : 3;
    ctx.shadowColor = active ? "#ffd166" : "transparent";
    ctx.shadowBlur = active ? 18 : 0;
    ctx.beginPath();
    pts.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
    ctx.stroke();
    ctx.shadowBlur = 0;
    if (active) {
      ctx.fillStyle = "rgba(255,209,102,0.10)";
      ctx.beginPath();
      pts.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
      ctx.closePath(); ctx.fill();
    }
  });
}

function drawDropZones(basis) {
  const run = state.run;
  run.objectives.forEach((obj, idx) => {
    if (obj.kind !== "drop" && obj.kind !== "waterland" && obj.kind !== "refuel") return;
    if (idx < run.objectiveIndex) return;
    const active = idx === run.objectiveIndex;
    const groundY = Math.max(terrainHeightAt(obj.x, obj.z), 0.5) + 0.6;
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      pts.push(projectPoint(state.camera, basis, obj.x + Math.cos(a) * obj.radius, groundY, obj.z + Math.sin(a) * obj.radius));
    }
    if (pts.some((p) => !p)) return;
    ctx.strokeStyle = active ? "#7CFC98" : "rgba(124,252,152,0.4)";
    ctx.lineWidth = active ? 4 : 2;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    pts.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
    ctx.stroke();
    ctx.setLineDash([]);
  });
}

function drawBeacons(basis, night) {
  for (const beacon of BEACONS) {
    const baseY = Math.max(terrainHeightAt(beacon.x, beacon.z), 0);
    const base = projectPoint(state.camera, basis, beacon.x, baseY, beacon.z);
    const top = projectPoint(state.camera, basis, beacon.x, baseY + beacon.height, beacon.z);
    if (!base || !top) continue;
    const w = clamp(top.scale * 3.2, 2, 16);
    ctx.fillStyle = night ? "#39415a" : "#e8e2d4";
    ctx.fillRect(top.x - w / 2, top.y, w, base.y - top.y);
    ctx.fillStyle = "#c8433c";
    ctx.fillRect(top.x - w / 2, top.y + (base.y - top.y) * 0.3, w, Math.max(2, (base.y - top.y) * 0.16));
    ctx.fillStyle = "#2b2d42";
    ctx.fillRect(top.x - w * 0.7, top.y - w * 0.5, w * 1.4, w * 0.5);
    const beamAngle = state.time * 0.7 + beacon.x * 0.01;
    const beamLen = clamp(top.scale * 130, 20, 260);
    const bx = top.x + Math.cos(beamAngle) * beamLen;
    const by = top.y + Math.sin(beamAngle) * beamLen * 0.16;
    const grad = ctx.createLinearGradient(top.x, top.y, bx, by);
    grad.addColorStop(0, night ? "rgba(255,240,170,0.55)" : "rgba(255,240,170,0.22)");
    grad.addColorStop(1, "rgba(255,240,170,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y - 3); ctx.lineTo(bx, by - beamLen * 0.06); ctx.lineTo(bx, by + beamLen * 0.06); ctx.lineTo(top.x, top.y + 3);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#fff3a6";
    ctx.beginPath(); ctx.arc(top.x, top.y, clamp(w * 0.4, 1.5, 5), 0, Math.PI * 2); ctx.fill();
  }
}

function drawClouds(basis, palette) {
  const sorted = [...state.clouds].sort((a, b) =>
    Math.hypot(b.x - state.plane.x, b.z - state.plane.z) - Math.hypot(a.x - state.plane.x, a.z - state.plane.z));
  for (const cloud of sorted) {
    const p = projectPoint(state.camera, basis, cloud.x, cloud.y, cloud.z);
    if (!p) continue;
    const w = cloud.size * p.scale * 0.55;
    if (w < 8 || w > 900) continue;
    ctx.fillStyle = "rgba(" + palette.cloud[0] + "," + palette.cloud[1] + "," + palette.cloud[2] + ",0.82)";
    for (let i = 0; i < 4; i++) {
      const ox = (i - 1.5) * w * 0.34;
      const oy = Math.sin(i * 2.1 + cloud.x) * w * 0.05;
      ctx.beginPath();
      ctx.ellipse(p.x + ox, p.y + oy, w * 0.34 * cloud.puff, w * 0.13 * cloud.puff, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawStormWall(basis) {
  if (!state.run.sortie.storm) return;
  ctx.save();
  for (let x = -1600; x <= 1600; x += 160) {
    const z = stormFrontLineZ(x);
    const bottom = projectPoint(state.camera, basis, x, 0, z);
    const top = projectPoint(state.camera, basis, x, 330, z);
    const bottom2 = projectPoint(state.camera, basis, x + 160, 0, stormFrontLineZ(x + 160));
    const top2 = projectPoint(state.camera, basis, x + 160, 330, stormFrontLineZ(x + 160));
    if (!bottom || !top || !bottom2 || !top2) continue;
    const grad = ctx.createLinearGradient(0, top.y, 0, bottom.y);
    grad.addColorStop(0, "rgba(16,19,28,0.97)");
    grad.addColorStop(0.6, "rgba(30,36,50,0.94)");
    grad.addColorStop(1, "rgba(58,68,88,0.72)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(bottom.x, bottom.y); ctx.lineTo(top.x, top.y); ctx.lineTo(top2.x, top2.y); ctx.lineTo(bottom2.x, bottom2.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(12,15,22,0.95)";
    const shelfW = Math.abs(top2.x - top.x) * 0.62;
    ctx.beginPath();
    ctx.ellipse((top.x + top2.x) / 2, top.y, Math.max(shelfW, 6), Math.max(shelfW * 0.22, 3), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(150,170,200,0.35)";
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(top2.x, top2.y); ctx.stroke();
  }
  ctx.restore();
}

function drawRain() {
  if (state.rain <= 0.02) return;
  ctx.strokeStyle = "rgba(190,220,255," + (0.25 + state.rain * 0.4) + ")";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  const count = Math.floor(state.rain * 160);
  for (let i = 0; i < count; i++) {
    const seed = i * 131.7;
    const x = ((seed * 37 + state.time * 900) % (canvas.width + 120)) - 60;
    const y = ((seed * 91 + state.time * 1400) % (canvas.height + 60)) - 30;
    ctx.moveTo(x, y);
    ctx.lineTo(x - 7, y + 22);
  }
  ctx.stroke();
}

function drawPlaneShadow(basis) {
  const plane = state.plane;
  const groundY = Math.max(terrainHeightAt(plane.x, plane.z), 0.4);
  const p = projectPoint(state.camera, basis, plane.x, groundY + 0.3, plane.z);
  if (!p) return;
  const alt = Math.max(0, plane.y - groundY);
  const size = clamp(p.scale * 5.5 * (1 - Math.min(alt / 320, 0.55)), 3, 34);
  ctx.fillStyle = "rgba(0,0,0," + clamp(0.34 - alt / 600, 0.06, 0.34) + ")";
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, size * 1.5, size * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawAircraft() {
  const plane = state.plane;
  const paint = PAINTS[state.career.paintIndex] || PAINTS[0];
  const cx = canvas.width / 2 + state.camera.shakeX * 0.4;
  const cy = canvas.height * (SHOT === "cover" ? 0.62 : 0.60) + state.camera.shakeY * 0.4;
  const S = (Math.min(canvas.width, canvas.height) / 620) * (SHOT === "cover" ? 1.24 : 1);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll * 0.62);
  ctx.transform(1, plane.pitch * 0.16, 0, 1, 0, 0);
  ctx.scale(S, S);

  ctx.fillStyle = paint.wing;
  ctx.strokeStyle = "rgba(30,30,40,0.55)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-118, -16); ctx.lineTo(-30, -30); ctx.lineTo(30, -30); ctx.lineTo(118, -16);
  ctx.lineTo(104, -2); ctx.lineTo(-104, -2); ctx.closePath(); ctx.fill(); ctx.stroke();

  // wing panel lines and aileron hinges
  ctx.strokeStyle = "rgba(30,30,40,0.3)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (const sx of [-88, -60, 60, 88]) { ctx.moveTo(sx, -24); ctx.lineTo(sx * 0.92, -4); }
  ctx.moveTo(-102, -7); ctx.lineTo(-34, -7); ctx.moveTo(34, -7); ctx.lineTo(102, -7);
  ctx.stroke();

  // wing struts: lower fuselage to wing underside, both sides
  ctx.strokeStyle = "rgba(30,30,40,0.75)";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-10, 14); ctx.lineTo(-64, -8); ctx.moveTo(-16, 20); ctx.lineTo(-40, -6);
  ctx.moveTo(10, 14); ctx.lineTo(64, -8); ctx.moveTo(16, 20); ctx.lineTo(40, -6);
  ctx.stroke();

  ctx.strokeStyle = "rgba(30,30,40,0.7)";
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-34, 18); ctx.lineTo(-52, 52); ctx.moveTo(34, 18); ctx.lineTo(52, 52); ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-52, 52); ctx.lineTo(52, 52); ctx.stroke(); // float spreader bar

  ctx.fillStyle = paint.trim;
  ctx.beginPath();
  ctx.moveTo(-56, 44); ctx.lineTo(56, 44); ctx.lineTo(64, 58); ctx.lineTo(-64, 58); ctx.closePath(); ctx.fill();

  ctx.fillStyle = paint.body;
  ctx.strokeStyle = "rgba(30,30,40,0.6)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, -62);
  ctx.bezierCurveTo(20, -58, 26, -30, 24, 2);
  ctx.bezierCurveTo(22, 30, 12, 52, 0, 58);
  ctx.bezierCurveTo(-12, 52, -22, 30, -24, 2);
  ctx.bezierCurveTo(-26, -30, -20, -58, 0, -62);
  ctx.closePath(); ctx.fill(); ctx.stroke();

  ctx.fillStyle = paint.trim;
  ctx.fillRect(-24, -8, 48, 10);

  ctx.fillStyle = "#9fd8ef";
  ctx.strokeStyle = "rgba(30,30,40,0.7)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, -34, 13, 17, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath(); ctx.ellipse(-4, -40, 5, 8, -0.4, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = paint.wing;
  ctx.beginPath();
  ctx.moveTo(-38, 44); ctx.lineTo(38, 44); ctx.lineTo(30, 56); ctx.lineTo(-30, 56); ctx.closePath(); ctx.fill(); ctx.stroke();
  // elevator hinge line and trim tab
  ctx.strokeStyle = "rgba(30,30,40,0.4)";
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(-33, 51); ctx.lineTo(33, 51); ctx.stroke();
  ctx.fillStyle = paint.trim;
  ctx.fillRect(14, 51, 9, 4);
  ctx.fillStyle = paint.trim;
  ctx.beginPath();
  ctx.moveTo(0, 30); ctx.lineTo(7, 58); ctx.lineTo(-7, 58); ctx.closePath(); ctx.fill();
  // rudder hinge line
  ctx.strokeStyle = "rgba(30,30,40,0.45)";
  ctx.beginPath(); ctx.moveTo(0, 36); ctx.lineTo(0, 56); ctx.stroke();

  ctx.fillStyle = "#d8d8dc";
  ctx.strokeStyle = "rgba(30,30,40,0.6)";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 46, 56);
    ctx.lineTo(side * 66, 56);
    ctx.lineTo(side * 60, 74);
    ctx.lineTo(side * 44, 74);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  // exhaust stacks either side of the cowling
  ctx.fillStyle = "#4a4238";
  ctx.fillRect(-19, -56, 5, 9);
  ctx.fillRect(14, -56, 5, 9);

  ctx.save();
  ctx.translate(0, -64);
  const pa = plane.propAngle;
  // spinning prop blur disc: soft disc plus two rotating arc streaks
  const disc = ctx.createRadialGradient(0, 0, 2, 0, 0, 46);
  disc.addColorStop(0, "rgba(220,228,238,0.10)");
  disc.addColorStop(0.75, "rgba(220,228,238,0.22)");
  disc.addColorStop(1, "rgba(220,228,238,0.30)");
  ctx.fillStyle = disc;
  ctx.beginPath(); ctx.ellipse(0, 0, 46, 9.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(52,58,68,0.55)";
  ctx.lineWidth = 5;
  for (const off of [0, Math.PI]) {
    ctx.beginPath();
    ctx.ellipse(0, 0, 40, 8, 0, pa + off, pa + off + 1.15);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(40,44,52,0.85)";
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(Math.cos(pa) * -42, Math.sin(pa) * -7);
  ctx.lineTo(Math.cos(pa) * 42, Math.sin(pa) * 7);
  ctx.stroke();
  ctx.fillStyle = "#3a3f47";
  ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#565d68";
  ctx.beginPath(); ctx.arc(-1.5, -1.5, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  const blink = Math.floor(state.time * 1.6) % 2 === 0;
  // navigation light glow: red port, green starboard, white tail strobe
  const glowAt = (gx, gy, color) => {
    const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, 17);
    glow.addColorStop(0, color);
    glow.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(gx, gy, 17, 0, Math.PI * 2); ctx.fill();
  };
  if (blink) { glowAt(-112, -12, "rgba(255,77,77,0.55)"); glowAt(112, -12, "rgba(81,255,122,0.5)"); }
  ctx.fillStyle = blink ? "#ff4d4d" : "#7a2222";
  ctx.beginPath(); ctx.arc(-112, -12, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = blink ? "#51ff7a" : "#1f6b33";
  ctx.beginPath(); ctx.arc(112, -12, 5, 0, Math.PI * 2); ctx.fill();
  const strobe = Math.floor(state.time * 2.2) % 2 === 0;
  if (strobe) glowAt(0, 58, "rgba(255,255,255,0.6)");
  ctx.fillStyle = strobe ? "#ffffff" : "#666";
  ctx.beginPath(); ctx.arc(0, 58, 4, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = "rgba(20,26,34,0.9)";
  ctx.font = "bold 11px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("TP-07", 0, 22);
  ctx.restore();
}

function drawStormPrompt() {
  const w = canvas.width, h = canvas.height;
  ctx.fillStyle = "rgba(4,10,18,0.55)";
  ctx.fillRect(0, 0, w, h);
  const bw = 680, bh = 190, bx = w / 2 - bw / 2, by = 192;
  ctx.fillStyle = "rgba(10,20,34,0.96)";
  ctx.strokeStyle = "#ffd166";
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 14); ctx.fill(); ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffd166";
  ctx.font = "bold 26px system-ui, sans-serif";
  ctx.fillText("⛈ STORM FRONT AHEAD", w / 2, by + 42);
  ctx.fillStyle = "#ffffff";
  ctx.font = "16px system-ui, sans-serif";
  ctx.fillText("Medicine for Storm Cape is aboard. The front blocks the direct route.", w / 2, by + 72);
  ctx.fillText("Fuel " + Math.round(state.plane.fuel / state.plane.fuelCapacity * 100) + "%  ·  Hull " + Math.round(state.plane.hull) + "%", w / 2, by + 98);
  ctx.fillStyle = "#ff9b9b";
  ctx.font = "bold 19px system-ui, sans-serif";
  ctx.fillText("[1] PUSH THROUGH — fast, rough, +70 cr bonus", w / 2, by + 134);
  ctx.fillStyle = "#9dffb0";
  ctx.fillText("[2] DIVERT EAST — longer, safer, burns more fuel", w / 2, by + 164);
}

function renderFlight() {
  const night = state.run.sortie.night;
  const palette = skyPaletteFor(state.run.sortie, state.stormIntensity);
  const basis = cameraBasis(state.camera);
  drawSky(palette, night);
  drawTerrainGrid(basis, palette, night);
  drawRunway(basis, WORLD.homeRunway, night);
  drawRunway(basis, WORLD.farRunway, night);
  drawTreeField(basis, palette, night);
  drawDropZones(basis);
  drawRings(basis);
  drawBeacons(basis, night);
  drawStormWall(basis);
  drawClouds(basis, palette);
  drawPlaneShadow(basis);
  drawAircraft();
  drawRain();
  const flash = lightningFlashAt(state.time, state.stormIntensity);
  if (flash > 0) { ctx.fillStyle = "rgba(220,230,255," + flash * 0.35 + ")"; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  const obj = currentObjective(state.run);
  if (obj) {
    const p = projectPoint(state.camera, basis, obj.x, obj.y, obj.z);
    if (p) drawTargetMarker(ctx, p.x, p.y, Math.hypot(state.plane.x - obj.x, state.plane.z - obj.z), obj.kind === "land" ? "RUNWAY" : obj.kind.toUpperCase());
  }
  drawFlightHud(ctx, state, canvas.width, canvas.height);
  if (state.stormPrompt) drawStormPrompt();
  if (state.message && state.time < state.messageUntil) {
    ctx.fillStyle = "rgba(6,18,28,0.85)";
    const tw = ctx.measureText(state.message).width;
    ctx.beginPath(); ctx.roundRect(canvas.width / 2 - Math.max(300, tw / 2 + 30), canvas.height - 212, Math.max(600, tw + 60), 34, 8); ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(state.message, canvas.width / 2, canvas.height - 190);
  }
}

// ---------------------------------------------------------------- mission map screen

function drawArchipelagoMap(x, y, w, h) {
  ctx.fillStyle = "#10344d";
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = "rgba(140,220,255,0.5)"; ctx.stroke();
  const mapX = (wx) => x + ((wx + 2800) / 5800) * w;
  const mapY = (wz) => y + h - ((wz + 2100) / 5900) * h;
  for (const island of ISLANDS) {
    const r = (island.radius / 5800) * w;
    ctx.fillStyle = "#e3d29b";
    ctx.beginPath(); ctx.ellipse(mapX(island.x), mapY(island.z), r, r * 0.78, 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#4c8a4f";
    ctx.beginPath(); ctx.ellipse(mapX(island.x) - r * 0.08, mapY(island.z) + r * 0.05, r * 0.8, r * 0.58, 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#3d7340";
    ctx.beginPath(); ctx.ellipse(mapX(island.x) + r * 0.18, mapY(island.z) - r * 0.12, r * 0.42, r * 0.3, 0.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(mapX(0), mapY(-160)); ctx.lineTo(mapX(0), mapY(160)); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(mapX(2200), mapY(2400) + 12); ctx.lineTo(mapX(2200), mapY(2400) - 12); ctx.stroke();
  for (const beacon of BEACONS) {
    ctx.fillStyle = "#ffe9a3";
    ctx.beginPath(); ctx.arc(mapX(beacon.x), mapY(beacon.z), 3.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.strokeStyle = "rgba(255,209,102,0.75)";
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(mapX(0), mapY(0));
  ctx.lineTo(mapX(1100), mapY(1250));
  ctx.lineTo(mapX(2200), mapY(2400));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 12px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("PORT SABLE", mapX(0) + 8, mapY(0));
  ctx.fillText("FAR ATOLL", mapX(2200) + 8, mapY(2400));
  ctx.fillText("RESCUE BAY", mapX(1560) + 6, mapY(-640));
  ctx.fillText("STORM CAPE", mapX(-450) + 6, mapY(2650));
  ctx.fillStyle = "#ff9b9b";
  ctx.font = "bold 11px system-ui, sans-serif";
  ctx.fillText("STORM FRONT (sortie 4)", x + 12, mapY(1950) - 6);
  ctx.strokeStyle = "rgba(255,120,120,0.7)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let wx = -1600; wx <= 1600; wx += 160) {
    const sx = mapX(wx), sy = mapY(stormFrontLineZ(wx));
    if (wx === -1600) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
  }
  ctx.stroke();
}

function renderMissions() {
  const w = canvas.width, h = canvas.height;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "#0d2438");
  grad.addColorStop(1, "#123650");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.textAlign = "left";
  ctx.fillStyle = "#ffd166";
  ctx.font = "bold 44px system-ui, sans-serif";
  ctx.fillText("TIDELINE POST", 36, 58);
  ctx.fillStyle = "#bffbff";
  ctx.font = "17px system-ui, sans-serif";
  ctx.fillText("Bush-plane mail & rescue over a tidal archipelago · Credits " + state.career.credits + " · Paint: " + PAINT_UNLOCKS[state.career.paintIndex], 36, 86);

  drawArchipelagoMap(w * 0.52, 104, w * 0.45, h * 0.52);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 19px system-ui, sans-serif";
  ctx.fillText("SORTIES — ↑↓ choose, ENTER fly", 36, 124);
  SORTIES.forEach((sortie, i) => {
    const y = 140 + i * 52;
    const locked = sortie.id > state.career.unlockedSortie;
    const done = state.career.completed[sortie.id];
    const selected = state.selectedSortie === sortie.id;
    ctx.fillStyle = selected ? "rgba(255,209,102,0.22)" : "rgba(255,255,255,0.05)";
    ctx.strokeStyle = selected ? "#ffd166" : "rgba(255,255,255,0.18)";
    ctx.beginPath(); ctx.roundRect(32, y, w * 0.46, 44, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = locked ? "#7d8a99" : "#ffffff";
    ctx.font = "bold 16px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(sortie.id + ". " + sortie.name + (sortie.night ? " 🌙" : "") + (sortie.storm ? " ⛈" : ""), 46, y + 20);
    ctx.font = "13px system-ui, sans-serif";
    ctx.fillStyle = locked ? "#66727f" : "#bffbff";
    ctx.fillText(locked ? "Locked — finish the previous sortie" : "Pay " + sortie.pay + " cr" + (done ? " · Done: " + done.grade + " · " + done.score + " cr" : ""), 46, y + 38);
  });

  const selected = SORTIES[state.selectedSortie - 1];
  const briefY = h - 150;
  ctx.fillStyle = "rgba(6,18,28,0.85)";
  ctx.strokeStyle = "rgba(140,220,255,0.5)";
  ctx.beginPath(); ctx.roundRect(32, briefY, w * 0.46, 108, 10); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#ffd166";
  ctx.font = "bold 16px system-ui, sans-serif";
  ctx.fillText(selected.name + " — brief", 46, briefY + 26);
  ctx.fillStyle = "#ffffff";
  ctx.font = "14px system-ui, sans-serif";
  wrapText(selected.brief, 46, briefY + 50, w * 0.46 - 28, 19);
  ctx.fillStyle = "#9dffb0";
  ctx.font = "bold 14px system-ui, sans-serif";
  ctx.font = "bold 12.5px system-ui, sans-serif";
  ctx.fillText("SHIFT/CTRL throttle · WASD/arrows fly · mouse steer · R restart", 46, briefY + 96);

  const refitY = h * 0.52 + 122;
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 18px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(state.career.refitPending ? "REFIT BENCH — press 1, 2 or 3 to fit one upgrade" : "REFIT BENCH — fitted: " + (state.career.refit.chosen.length ? state.career.refit.chosen.join(", ") : "stock aircraft"), w * 0.52, refitY);
  REFIT_CATALOG.forEach((refit, i) => {
    const cardW = (w * 0.45 - 24) / 3;
    const cx = w * 0.52 + i * (cardW + 12);
    const fitted = state.career.refit.chosen.includes(refit.id);
    ctx.fillStyle = state.career.refitPending ? "rgba(255,209,102,0.16)" : "rgba(255,255,255,0.05)";
    ctx.strokeStyle = state.career.refitPending ? "#ffd166" : "rgba(255,255,255,0.2)";
    ctx.beginPath(); ctx.roundRect(cx, refitY + 14, cardW, 118, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#ffd166";
    ctx.font = "bold 15px system-ui, sans-serif";
    ctx.fillText("[" + (i + 1) + "] " + refit.name, cx + 10, refitY + 38);
    ctx.fillStyle = "#ffffff";
    ctx.font = "12.5px system-ui, sans-serif";
    wrapText(refit.blurb, cx + 10, refitY + 60, cardW - 20, 16);
    ctx.fillStyle = fitted ? "#9dffb0" : "#bffbff";
    ctx.font = "bold 12px system-ui, sans-serif";
    ctx.fillText(fitted ? "FITTED" : refit.apply, cx + 10, refitY + 122);
  });

  if (state.message && state.time < state.messageUntil) {
    ctx.fillStyle = "#9dffb0";
    ctx.font = "bold 16px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(state.message, w / 2, h - 18);
  }
  handleMissionClicks();
}

function handleMissionClicks() {
  while (clicks.length) {
    const click = clicks.shift();
    const w = canvas.width;
    SORTIES.forEach((sortie, i) => {
      const y = 140 + i * 52;
      if (click.x >= 32 && click.x <= 32 + w * 0.46 && click.y >= y && click.y <= y + 44 && sortie.id <= state.career.unlockedSortie) {
        if (state.selectedSortie === sortie.id && !state.career.refitPending) beginSortie(sortie.id);
        else state.selectedSortie = sortie.id;
      }
    });
    if (state.career.refitPending) {
      const refitY = canvas.height * 0.52 + 122;
      REFIT_CATALOG.forEach((refit, i) => {
        const cardW = (w * 0.45 - 24) / 3;
        const cx = w * 0.52 + i * (cardW + 12);
        if (click.x >= cx && click.x <= cx + cardW && click.y >= refitY + 14 && click.y <= refitY + 132) {
          state.career.refit = chooseRefit(state.career.refit, refit.id);
          state.career.refitPending = false;
          showMessage("Refit fitted: " + refit.name);
        }
      });
    }
  }
}

function wrapText(text, x, y, maxWidth, lineHeight) {
  const words = text.split(" ");
  let line = "", ly = y;
  for (const word of words) {
    const test = line ? line + " " + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, ly);
      line = word; ly += lineHeight;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, ly);
}

function renderDebrief() {
  renderFlightBackdropOnly();
  const w = canvas.width, h = canvas.height;
  const d = state.debrief;
  ctx.fillStyle = "rgba(4,10,18,0.62)";
  ctx.fillRect(0, 0, w, h);
  const bw = 640, bh = 470, bx = w / 2 - bw / 2, by = h / 2 - bh / 2;
  ctx.fillStyle = "rgba(10,22,36,0.97)";
  ctx.strokeStyle = d.completed ? "#9dffb0" : "#ff8f8f";
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 16); ctx.fill(); ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = d.completed ? "#9dffb0" : "#ff9b9b";
  ctx.font = "bold 30px system-ui, sans-serif";
  ctx.fillText(d.completed ? "SORTIE COMPLETE" : "SORTIE LOST", w / 2, by + 48);
  ctx.fillStyle = "#ffd166";
  ctx.font = "bold 24px system-ui, sans-serif";
  ctx.fillText("Landing grade: " + d.grade, w / 2, by + 86);
  ctx.fillStyle = "#ffffff";
  ctx.font = "16px system-ui, sans-serif";
  ctx.fillText("Sink rate " + d.landing.sinkRate.toFixed(1) + " m/s · Touchdown " + Math.round(d.landing.touchdownSpeed * 1.944) + " kt · Hull damage " + d.landing.damage, w / 2, by + 118);
  ctx.fillText("Hull " + d.hull + "% · Fuel left " + d.fuel + " · Time " + formatElapsed(d.elapsed), w / 2, by + 144);
  ctx.textAlign = "left";
  ctx.font = "16px system-ui, sans-serif";
  const rows = [
    ["Base pay", d.score.base],
    ["Landing grade bonus", d.score.gradeBonus],
    ["Hull kept bonus", d.score.hullBonus],
    ["Fuel saved bonus", d.score.fuelBonus],
    ["Storm route bonus", d.score.stormBonus],
    ["Time bonus", d.score.timeBonus],
  ];
  rows.forEach(([label, value], i) => {
    ctx.fillStyle = "#bffbff";
    ctx.fillText(label, bx + 70, by + 186 + i * 28);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "right";
    ctx.fillText(value + " cr", bx + bw - 70, by + 186 + i * 28);
    ctx.textAlign = "left";
  });
  ctx.strokeStyle = "rgba(255,255,255,0.3)";
  ctx.beginPath(); ctx.moveTo(bx + 70, by + 356); ctx.lineTo(bx + bw - 70, by + 356); ctx.stroke();
  ctx.fillStyle = "#ffd166";
  ctx.font = "bold 22px system-ui, sans-serif";
  ctx.fillText("TOTAL", bx + 70, by + 386);
  ctx.textAlign = "right";
  ctx.fillText(d.score.total + " cr", bx + bw - 70, by + 386);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "15px system-ui, sans-serif";
  ctx.fillText(d.completed ? "ENTER — mission map & refit bench · R — fly it again" : "ENTER — mission map · R — try again", w / 2, by + 428);
}

function renderFlightBackdropOnly() {
  if (!state.run || !state.plane) { renderMissions(); return; }
  const night = state.run.sortie.night;
  const palette = skyPaletteFor(state.run.sortie, state.stormIntensity);
  const basis = cameraBasis(state.camera);
  drawSky(palette, night);
  drawTerrainGrid(basis, palette, night);
  drawRunway(basis, WORLD.homeRunway, night);
  drawTreeField(basis, palette, night);
  drawBeacons(basis, night);
  drawAircraft();
}

// ---------------------------------------------------------------- screenshot staging

function stageShot(name) {
  if (name === "missions") {
    state.career.completed[1] = { score: 265, grade: "SMOOTH" };
    state.career.completed[2] = { score: 240, grade: "FIRM" };
    state.career.unlockedSortie = 4;
    state.career.credits = 505;
    state.career.refitPending = true;
    state.selectedSortie = 3;
    state.screen = "missions";
    return;
  }
  if (name === "cover") {
    // mid-action moment: two rings cleared, banking onto Ring 3 with Port Sable beyond
    beginSortie(1);
    state.run.objectiveIndex = 2;
    state.run.objectives[0].done = true;
    state.run.objectives[1].done = true;
    state.run.events.push("Ring threaded", "Ring threaded");
    const p = state.plane;
    p.x = -480; p.z = 1620; p.y = 169; p.heading = 2.45; p.speed = 41; p.throttle = 0.74;
    p.pitch = 0.04; p.roll = -0.35; p.onGround = false; p.fuel = 71; p.hull = 94;
    p.verticalSpeed = 1.6; p.propAngle = 0.7;
    state.run.elapsed = 74;
    state.message = "Ring 2 cleared — east turn ✓";
    state.messageUntil = 9999;
    // hold the bank through the real mouse-steer input so the turn stays live in frame
    mouse.x = canvas.width / 2 - 132;
    mouse.y = canvas.height / 2 - 12;
    mouse.seen = true;
    mouse.active = true;
    snapCameraCover();
    return;
  }
  if (name === "storm") {
    beginSortie(4);
    const p = state.plane;
    p.x = -90; p.z = 1500; p.y = 168; p.heading = 0.05; p.speed = 36; p.throttle = 0.78;
    p.pitch = 0.02; p.roll = 0.16; p.onGround = false; p.fuel = 34; p.hull = 62;
    state.run.objectiveIndex = 0;
    state.run.elapsed = 96;
    state.stormPrompt = true;
    state.stormIntensity = 0.55;
    snapCamera();
    return;
  }
  if (name === "landing") {
    beginSortie(1);
    const p = state.plane;
    state.run.objectiveIndex = 5;
    p.x = 4; p.z = -295; p.y = 37; p.heading = 0.01; p.speed = 28; p.throttle = 0.34;
    p.pitch = -0.07; p.roll = 0.03; p.onGround = false; p.fuel = 41; p.hull = 88;
    p.verticalSpeed = -2.1;
    state.run.elapsed = 164;
    state.message = "Final approach — Port Sable, wind calm";
    state.messageUntil = 9999;
    snapCamera();
    return;
  }
}

function snapCamera() {
  const p = state.plane;
  state.camera.x = p.x - Math.sin(p.heading) * 30;
  state.camera.z = p.z - Math.cos(p.heading) * 30;
  state.camera.y = p.y + 8.5;
  state.camera.heading = p.heading;
  state.camera.pitch = -0.13 + p.pitch * 0.35;
}

// snapCameraCover — closer, lower chase framing for the cover shot only.
function snapCameraCover() {
  const p = state.plane;
  state.camera.followBack = 21;
  state.camera.followUp = 5.2;
  state.camera.x = p.x - Math.sin(p.heading) * 21;
  state.camera.z = p.z - Math.cos(p.heading) * 21;
  state.camera.y = p.y + 5.2;
  state.camera.heading = p.heading;
  state.camera.pitch = -0.10 + p.pitch * 0.35;
}

if (SHOT) stageShot(SHOT);

// ---------------------------------------------------------------- main loop

let lastTime = performance.now();
function gameLoop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  state.time += dt;
  if (state.screen === "flight") {
    if (!state.stormPrompt) updateFlight(dt);
    else {
      state.stormIntensity = Math.max(state.stormIntensity, 0.5);
      state.rain = rainIntensityFor(state.stormIntensity);
      state.plane.propAngle += 30 * dt;
      updateChaseCamera(state.camera, state.plane, dt, 0.5);
    }
    renderFlight();
  } else if (state.screen === "debrief") {
    renderDebrief();
  } else {
    renderMissions();
  }
  requestAnimationFrame(gameLoop);
}
requestAnimationFrame(gameLoop);

window.__tideline = state;
window.__tidelineBegin = beginSortie;
