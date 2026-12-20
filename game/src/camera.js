// camera.js — chase camera and perspective projection for Tideline Post.
// One job: turn world points into screen points from behind the aircraft.

import { clamp } from "./flight-model.js";

export function createChaseCamera() {
  return {
    x: 0, y: 20, z: -160,
    heading: 0, pitch: -0.13,
    focal: 600, cx: 640, cy: 360,
    shakeX: 0, shakeY: 0,
  };
}

export function updateChaseCamera(camera, plane, dt, shake) {
  const back = camera.followBack ?? 30;
  const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
  const targetX = plane.x - fx * back;
  const targetZ = plane.z - fz * back;
  const targetY = plane.y + (camera.followUp ?? 8.5) - plane.pitch * 10;
  const ease = Math.min(1, 5.5 * dt);
  camera.x += (targetX - camera.x) * ease;
  camera.z += (targetZ - camera.z) * ease;
  camera.y += (targetY - camera.y) * Math.min(1, 4.2 * dt);
  camera.heading = plane.heading;
  camera.pitch = -0.13 + plane.pitch * 0.35 - plane.roll * 0.04;
  const shakeAmp = (shake || 0) * 5 + (plane.stalled ? 3.4 : 0) + (plane.overspeeding ? 2.6 : 0);
  camera.shakeX = (Math.sin(performance.now() * 0.045) + Math.sin(performance.now() * 0.031)) * shakeAmp * 0.5;
  camera.shakeY = (Math.cos(performance.now() * 0.052) + Math.sin(performance.now() * 0.027)) * shakeAmp * 0.5;
}

export function cameraBasis(camera) {
  const h = camera.heading, p = camera.pitch;
  const f = { x: Math.sin(h) * Math.cos(p), y: Math.sin(p), z: Math.cos(h) * Math.cos(p) };
  const r = { x: Math.cos(h), y: 0, z: -Math.sin(h) };
  const u = {
    x: f.y * r.z - f.z * r.y,
    y: f.z * r.x - f.x * r.z,
    z: f.x * r.y - f.y * r.x,
  };
  return { f, r, u };
}

export function projectPoint(camera, basis, x, y, z) {
  const dx = x - camera.x, dy = y - camera.y, dz = z - camera.z;
  const depth = dx * basis.f.x + dy * basis.f.y + dz * basis.f.z;
  if (depth < 2.5) return null;
  const side = dx * basis.r.x + dy * basis.r.y + dz * basis.r.z;
  const up = dx * basis.u.x + dy * basis.u.y + dz * basis.u.z;
  return {
    x: camera.cx + camera.shakeX + (side / depth) * camera.focal,
    y: camera.cy + camera.shakeY - (up / depth) * camera.focal,
    depth,
    scale: camera.focal / depth,
  };
}

export function projectTargetRing(camera, basis, ring, time, active) {
  const points = [];
  const segments = 28;
  const pulse = active ? 1 + Math.sin(time * 3.2) * 0.035 : 1;
  const radius = ring.radius * pulse;
  const headingToRing = Math.atan2(ring.x - camera.x, ring.z - camera.z);
  const rx = Math.cos(headingToRing), rz = -Math.sin(headingToRing);
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const px = ring.x + rx * Math.cos(a) * radius;
    const pz = ring.z + rz * Math.cos(a) * radius;
    const py = ring.y + Math.sin(a) * radius;
    points.push(projectPoint(camera, basis, px, py, pz));
  }
  return points;
}

export function horizonScreenY(camera) {
  return camera.cy + camera.shakeY - Math.tan(camera.pitch) * camera.focal;
}

export function resizeCamera(camera, width, height) {
  camera.cx = width / 2;
  camera.cy = height / 2;
  camera.focal = (height / 2) / Math.tan((62 * Math.PI / 180) / 2);
}

export function screenClamp(value, width) {
  return clamp(value, -80, width + 80);
}
