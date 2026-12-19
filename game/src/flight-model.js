// flight-model.js — how the Tideline Post floatplane flies, stalls, burns fuel and lands.
// One job: turn throttle, pitch and roll into motion, damage and a landing grade.

import { terrainHeightAt, isOnRunway, nearestRunway, distanceToRunwayCenterline, WORLD } from "./terrain.js";

export const FLIGHT_LIMITS = {
  stallSpeed: 17,
  rotateSpeed: 21,
  overspeed: 68,
  maxSpeed: 82,
  cruiseSpeed: 42,
};

export function createPlaneState(refit) {
  return {
    x: 0, z: -120, y: WORLD.homeRunway.elevation + 1,
    heading: 0, pitch: 0, roll: 0,
    speed: 0, verticalSpeed: 0,
    throttle: 0,
    fuel: refit.fuelCapacity, fuelCapacity: refit.fuelCapacity,
    hull: 100,
    onGround: true,
    engineOn: true,
    stalled: false, overspeeding: false,
    propAngle: 0,
    distanceFlown: 0,
    timeAloft: 0,
  };
}

export function engineThrustFor(plane, refit) {
  if (!plane.engineOn || plane.fuel <= 0) return 0;
  return plane.throttle * 15.5 * refit.thrustFactor;
}

export function fuelBurnRateFor(plane, refit) {
  if (!plane.engineOn || plane.fuel <= 0) return 0;
  return Math.pow(plane.throttle, 1.4) * 0.62 * refit.burnFactor;
}

export function updateFlightModel(plane, input, refit, dt) {
  const limits = FLIGHT_LIMITS;
  plane.throttle = clamp(plane.throttle + input.throttleDelta * dt * 0.55, 0, 1);

  const targetRoll = clamp(input.rollInput, -1, 1) * 0.95;
  const targetPitch = clamp(input.pitchInput, -1, 1) * 0.42;
  const rollRate = plane.onGround ? 2.2 : 2.8;
  const pitchRate = plane.onGround ? 1.6 : 2.0;
  plane.roll += (targetRoll - plane.roll) * Math.min(1, rollRate * dt);
  plane.pitch += (targetPitch - plane.pitch) * Math.min(1, pitchRate * dt);

  const thrust = engineThrustFor(plane, refit);
  const drag = 0.0038 * plane.speed * plane.speed + 0.6;
  const climbCost = Math.sin(plane.pitch) * 9.8;
  const heavyFactor = refit.heavy ? 0.72 : 1;
  let accel = (thrust * heavyFactor - drag - climbCost) * 0.32;
  if (plane.onGround) accel = thrust * 0.52 - plane.speed * 0.05 - 0.3;
  plane.speed = clamp(plane.speed + accel * dt, 0, limits.maxSpeed);

  plane.fuel = Math.max(0, plane.fuel - fuelBurnRateFor(plane, refit) * dt);
  if (plane.fuel <= 0) plane.engineOn = false;

  plane.stalled = !plane.onGround && plane.speed < limits.stallSpeed;
  plane.overspeeding = plane.speed > limits.overspeed;

  const turnRate = plane.onGround
    ? clamp(input.rollInput, -1, 1) * 0.25 * Math.min(1, plane.speed / 12)
    : Math.tan(plane.roll) * 9.8 / Math.max(plane.speed, 12);
  plane.heading = wrapAngle(plane.heading + clamp(turnRate, -0.85, 0.85) * dt);

  const groundH = terrainHeightAt(plane.x, plane.z);
  if (plane.onGround) {
    plane.y = Math.max(groundH, 0.6) + 1;
    plane.verticalSpeed = 0;
    plane.pitch = Math.min(plane.pitch, 0.10);
    if (plane.speed > limits.rotateSpeed && input.pitchInput > 0.25) {
      plane.onGround = false;
      plane.verticalSpeed = 2.2;
    }
  } else {
    const liftFactor = clamp((plane.speed - limits.stallSpeed * 0.55) / 22, 0, 1.25);
    let vs = Math.sin(plane.pitch) * plane.speed * 0.62 * liftFactor - 1.15;
    vs -= (1 - liftFactor) * 7.5;
    if (plane.stalled) vs -= 6.5;
    if (!plane.engineOn) vs -= 1.6;
    plane.verticalSpeed += (vs - plane.verticalSpeed) * Math.min(1, 2.4 * dt);
    plane.y += plane.verticalSpeed * dt;
    plane.timeAloft += dt;
  }

  const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
  plane.x += fx * plane.speed * dt;
  plane.z += fz * plane.speed * dt;
  plane.distanceFlown += plane.speed * dt;
  plane.propAngle += (2 + plane.throttle * 46) * dt * (plane.engineOn ? 1 : 0.12);

  const newGroundH = terrainHeightAt(plane.x, plane.z);
  const surfaceY = Math.max(newGroundH, 0.4) + 1;
  let touchdown = null;
  if (!plane.onGround && plane.y <= surfaceY && plane.verticalSpeed <= 0.5) {
    touchdown = gradeLanding(plane, refit);
    plane.y = surfaceY;
    plane.onGround = true;
    plane.verticalSpeed = 0;
    if (touchdown.crash) plane.speed = 0;
  }
  if (!plane.onGround && plane.y < surfaceY) plane.y = surfaceY;

  return touchdown;
}

export function gradeLanding(plane, refit) {
  const sink = -plane.verticalSpeed;
  const runway = nearestRunway(plane.x, plane.z);
  const onRunway = isOnRunway(plane.x, plane.z, runway);
  const { across } = distanceToRunwayCenterline(plane.x, plane.z, runway);
  const groundH = terrainHeightAt(plane.x, plane.z);
  const onWater = groundH <= 0.4;
  const bayDist = Math.hypot(plane.x - WORLD.rescueBay.x, plane.z - WORLD.rescueBay.z);
  const inBay = onWater && bayDist < WORLD.rescueBay.radius + 60;

  let headingError = Math.abs(wrapAngle(plane.heading - runway.heading));
  headingError = Math.min(headingError, Math.abs(Math.PI - headingError));

  let grade, damage = 0, crash = false;
  if (onRunway) {
    if (sink < 1.6 && headingError < 0.22 && plane.speed < 46) grade = "SMOOTH";
    else if (sink < 3.4 && headingError < 0.45) grade = "FIRM";
    else if (sink < 6.0) grade = "HARD";
    else { grade = "CRASH"; crash = true; }
    if (grade === "FIRM") damage = 4;
    if (grade === "HARD") damage = 14;
    if (crash) damage = 55;
    if (Math.abs(across) > runway.width * 0.38) damage += 5;
  } else if (onWater) {
    if (sink < 2.2 && plane.speed < 44) grade = inBay ? "SMOOTH" : "FIRM";
    else if (sink < 4.2) grade = "HARD";
    else { grade = "CRASH"; crash = true; }
    if (grade === "FIRM") damage = 3;
    if (grade === "HARD") damage = 12;
    if (crash) damage = 50;
  } else {
    if (sink < 2.0 && plane.speed < 30) { grade = "HARD"; damage = 18; }
    else { grade = "CRASH"; crash = true; damage = 60; }
  }
  damage = Math.round(damage * refit.damageFactor);
  plane.hull = Math.max(0, plane.hull - damage);
  if (plane.hull <= 0) crash = true;
  return { grade, damage, crash, sinkRate: sink, headingError, onRunway, onWater, inBay, touchdownSpeed: plane.speed };
}

export function applyStormDamage(plane, stormIntensity, refit, dt) {
  if (stormIntensity < 0.72) return 0;
  const dmg = (stormIntensity - 0.72) * 9 * refit.damageFactor * dt;
  plane.hull = Math.max(0, plane.hull - dmg);
  return dmg;
}

export function knotsFromMetersPerSecond(speed) {
  return Math.round(speed * 1.944);
}

export function feetFromMeters(meters) {
  return Math.round(meters * 3.281);
}

export function headingDegrees(heading) {
  let deg = Math.round((heading * 180 / Math.PI) % 360);
  if (deg < 0) deg += 360;
  return deg;
}

export function bearingToDegrees(fromX, fromZ, toX, toZ) {
  const deg = Math.atan2(toX - fromX, toZ - fromZ) * 180 / Math.PI;
  return ((Math.round(deg) % 360) + 360) % 360;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
