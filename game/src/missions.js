// missions.js — the eight Tideline Post sorties, their goals, pay and the refit bench.
// One job: say what each flight must do and what finishing it earns.

export const REFIT_CATALOG = [
  { id: "tank", name: "Long-Range Tank", blurb: "+45% fuel capacity. Long legs stop being a gamble.", apply: "fuelCapacity x1.45" },
  { id: "hull", name: "Reinforced Hull", blurb: "Landing and storm damage halved. Forgives hard arrivals.", apply: "damage x0.5" },
  { id: "prop", name: "High-Bite Propeller", blurb: "+18% thrust, 12% less fuel burn. Climbs out of trouble.", apply: "thrust x1.18, burn x0.88" },
];

export const PAINT_UNLOCKS = ["Harbour Cream", "Postbox Red", "Kestrel Teal", "Storm Grey", "Beacon Gold"];

export function baseRefit() {
  return { fuelCapacity: 100, thrustFactor: 1, burnFactor: 1, damageFactor: 1, heavy: false, chosen: [] };
}

export function chooseRefit(refit, refitId) {
  const next = { ...refit, chosen: [...refit.chosen, refitId] };
  if (refitId === "tank") next.fuelCapacity = Math.round(refit.fuelCapacity * 1.45);
  if (refitId === "hull") next.damageFactor = refit.damageFactor * 0.5;
  if (refitId === "prop") { next.thrustFactor = refit.thrustFactor * 1.18; next.burnFactor = refit.burnFactor * 0.88; }
  return next;
}

function ring(x, z, y, label) { return { kind: "ring", x, z, y, radius: 48, label }; }
function drop(x, z, label) { return { kind: "drop", x, z, y: 26, radius: 130, maxAltitude: 95, label }; }
function beacon(x, z, y, label) { return { kind: "beacon", x, z, y, radius: 150, label }; }
function landHome(label) { return { kind: "land", x: 0, z: 0, y: 8, radius: 190, label }; }
function landFar(label) { return { kind: "land", x: 2200, z: 2400, y: 7, radius: 170, label }; }
function waterLand(label) { return { kind: "waterland", x: 1560, z: -640, y: 2, radius: 210, label }; }
function refuelStop(label) { return { kind: "refuel", x: 1100, z: 1250, y: 22, radius: 170, label }; }

export function buildSortieList() {
  return [
    {
      id: 1, name: "Ring Run", pay: 120, night: false, storm: false,
      windEast: 1.2, windNorth: 0.4, gust: 0.15,
      brief: "Thread five mail rings over Port Sable, then land home.",
      objectives: [
        ring(0, 430, 115, "Ring 1 — harbour climb"),
        ring(420, 980, 150, "Ring 2 — east turn"),
        ring(-260, 1420, 170, "Ring 3 — north leg"),
        ring(-640, 880, 140, "Ring 4 — west return"),
        ring(-180, 380, 110, "Ring 5 — final gate"),
        landHome("Land at Port Sable"),
      ],
    },
    {
      id: 2, name: "Mail Drop", pay: 160, night: false, storm: false,
      windEast: -2.0, windNorth: 1.0, gust: 0.25,
      brief: "Drop mail sacks low over Mail Rock and Kestrel Cay. Stay under 95 m in the zones.",
      objectives: [
        drop(-1250, 950, "Drop zone — Mail Rock (fly low)"),
        drop(900, 1450, "Drop zone — Kestrel Cay (fly low)"),
        landHome("Land at Port Sable"),
      ],
    },
    {
      id: 3, name: "Rescue Pickup", pay: 210, night: false, storm: false,
      windEast: 1.6, windNorth: -1.2, gust: 0.3,
      brief: "Splash down in Rescue Bay, pick up the stranded crew, take off and bring them home.",
      objectives: [
        waterLand("Water landing — Rescue Bay"),
        { kind: "takeoff", x: 1560, z: -640, y: 40, radius: 400, label: "Take off with the crew aboard" },
        landHome("Land at Port Sable"),
      ],
    },
    {
      id: 4, name: "Storm Delivery", pay: 280, night: false, storm: true,
      windEast: 3.4, windNorth: 2.2, gust: 0.8,
      brief: "Medicine for Storm Cape. A front blocks the direct route: push through it, or divert long around the east. Both work — they pay differently.",
      objectives: [
        { kind: "stormchoice", x: -80, z: 1650, y: 170, radius: 260, label: "Reach the storm front decision point" },
        drop(-450, 2650, "Drop zone — Storm Cape (fly low)"),
        landHome("Land at Port Sable"),
      ],
      divertObjectives: [
        { kind: "stormchoice", x: -80, z: 1650, y: 170, radius: 260, label: "Reach the storm front decision point" },
        ring(1150, 1900, 190, "Divert gate — east corridor"),
        ring(600, 2650, 190, "Divert gate — north turn"),
        drop(-450, 2650, "Drop zone — Storm Cape (fly low)"),
        landHome("Land at Port Sable"),
      ],
    },
    {
      id: 5, name: "Night Beacon Run", pay: 240, night: true, storm: false,
      windEast: 1.0, windNorth: 0.6, gust: 0.2,
      brief: "Follow the lit beacons across the dark shoals. Runway and beacon lights are your road.",
      objectives: [
        beacon(620, 2050, 120, "Beacon — Shoal A light"),
        beacon(1250, 2250, 120, "Beacon — Shoal B light"),
        beacon(900, 1450, 130, "Beacon — Kestrel light"),
        landHome("Land at Port Sable (lit runway)"),
      ],
    },
    {
      id: 6, name: "Crosswind Circuit", pay: 230, night: false, storm: false,
      windEast: 7.5, windNorth: 0.5, gust: 0.65,
      brief: "A hard east crosswind all day. Fly the circuit rings, then crab into the landing.",
      objectives: [
        ring(520, 700, 130, "Circuit gate 1 — downwind"),
        ring(520, 1500, 140, "Circuit gate 2 — base leg"),
        ring(-420, 1500, 130, "Circuit gate 3 — turn final"),
        landHome("Crosswind landing — Port Sable"),
      ],
    },
    {
      id: 7, name: "Heavy Haul", pay: 260, night: false, storm: false, heavy: true,
      windEast: 2.0, windNorth: 1.0, gust: 0.3,
      brief: "Full mail load: the plane climbs slowly and stalls sooner. Deliver to Far Atoll.",
      objectives: [
        ring(700, 1100, 170, "Heavy gate 1 — gentle climb"),
        ring(1500, 1750, 200, "Heavy gate 2 — high cruise"),
        landFar("Land at Far Atoll"),
      ],
    },
    {
      id: 8, name: "Final Long Haul", pay: 340, night: false, storm: false,
      windEast: 2.4, windNorth: 1.4, gust: 0.4,
      brief: "Two legs: refuel at Fuel Islet, then the long run to Far Atoll and home. Fuel is the mission.",
      objectives: [
        refuelStop("Refuel stop — Fuel Islet (land or splash nearby)"),
        ring(1650, 1900, 210, "Long-haul gate — open sea"),
        landFar("Land at Far Atoll"),
        landHome("Final landing — Port Sable"),
      ],
    },
  ];
}

export const SORTIES = buildSortieList();

export function startSortie(career, sortieId) {
  const sortie = SORTIES.find((s) => s.id === sortieId) || SORTIES[0];
  return {
    sortie,
    objectiveIndex: 0,
    objectives: sortie.objectives.map((o) => ({ ...o, done: false })),
    stormChoice: null,
    elapsed: 0,
    events: [],
    finished: false,
    result: null,
  };
}

export function currentObjective(run) {
  return run.objectives[run.objectiveIndex] || null;
}

export function applyStormChoice(run, choice) {
  run.stormChoice = choice;
  if (choice === "divert" && run.sortie.divertObjectives) {
    run.objectives = run.sortie.divertObjectives.map((o) => ({ ...o, done: false }));
    run.objectiveIndex = 1;
    run.events.push("Diverted east around the front — longer, safer, burns more fuel.");
  } else {
    run.objectiveIndex = 1;
    run.events.push("Pushing through the front — fast, rough, hull at risk. Bonus if you make it.");
  }
}

export function checkObjective(run, plane, touchdown) {
  const obj = currentObjective(run);
  if (!obj || run.finished) return null;
  const dist = Math.hypot(plane.x - obj.x, plane.z - obj.z);
  const altDiff = Math.abs(plane.y - obj.y);
  let complete = false, note = "";

  if (obj.kind === "ring") {
    complete = dist < obj.radius && altDiff < 42 && !plane.onGround;
    note = "Ring threaded";
  } else if (obj.kind === "drop") {
    complete = dist < obj.radius && plane.y < obj.maxAltitude && !plane.onGround;
    note = "Mail sack away";
  } else if (obj.kind === "beacon") {
    complete = dist < obj.radius && !plane.onGround;
    note = "Beacon passed";
  } else if (obj.kind === "waterland") {
    complete = Boolean(touchdown && touchdown.onWater && dist < obj.radius + 80);
    note = "Crew aboard — now take off again";
  } else if (obj.kind === "takeoff") {
    complete = !plane.onGround && plane.y > 34;
    note = "Airborne with the crew";
  } else if (obj.kind === "refuel") {
    complete = Boolean(touchdown && dist < obj.radius + 120);
    if (complete) { plane.fuel = plane.fuelCapacity; plane.engineOn = true; note = "Refuelled at Fuel Islet"; }
  } else if (obj.kind === "stormchoice") {
    complete = dist < obj.radius && !plane.onGround;
    note = "Storm front ahead — choose your route";
  } else if (obj.kind === "land") {
    complete = Boolean(touchdown && touchdown.onRunway && dist < obj.radius + 160);
    note = "Touchdown";
  }

  if (!complete) return null;
  obj.done = true;
  run.events.push(note);
  if (obj.kind === "stormchoice") return { needsStormChoice: true, note };
  run.objectiveIndex++;
  if (run.objectiveIndex >= run.objectives.length) {
    run.finished = true;
    return { sortieComplete: true, note };
  }
  return { advanced: true, note };
}

export function scoreSortie(run, plane, landingGrade) {
  const base = run.sortie.pay;
  const gradeBonus = { SMOOTH: 60, FIRM: 30, HARD: 8, CRASH: 0 }[landingGrade] ?? 0;
  const hullBonus = Math.round(plane.hull * 0.5);
  const fuelBonus = Math.round(plane.fuel * 0.3);
  const stormBonus = run.stormChoice === "push" ? 70 : 0;
  const divertBonus = run.stormChoice === "divert" ? 25 : 0;
  const timeBonus = Math.max(0, Math.round(90 - run.elapsed * 0.35));
  const total = landingGrade === "CRASH" ? Math.round(base * 0.25) : base + gradeBonus + hullBonus + fuelBonus + stormBonus + divertBonus + timeBonus;
  return { base, gradeBonus, hullBonus, fuelBonus, stormBonus: stormBonus + divertBonus, timeBonus, total };
}

export function createCareer() {
  return {
    credits: 0,
    completed: {},
    unlockedSortie: 1,
    refit: baseRefit(),
    refitPending: false,
    paintIndex: 0,
    totalLandings: 0,
  };
}

export function recordSortieResult(career, run, score, landingGrade) {
  career.credits += score.total;
  career.totalLandings++;
  career.completed[run.sortie.id] = { score: score.total, grade: landingGrade };
  career.unlockedSortie = Math.max(career.unlockedSortie, Math.min(8, run.sortie.id + 1));
  career.refitPending = true;
  career.paintIndex = Math.min(PAINT_UNLOCKS.length - 1, Object.keys(career.completed).length);
}
