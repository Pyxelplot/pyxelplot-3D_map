// 3D view of the design saved by the planner. Plan x stays x, plan y becomes -z, height is y.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const STORE = "pyxelplot:design:v6";
let WALL = 3; // floor height, read from the design
const DOOR = 2.1, SILL = 0.9; // metres
const $ = (id) => document.getElementById(id);
const theme = () => { try { document.documentElement.dataset.theme = localStorage.getItem("pyxelplot:theme") || "light"; } catch {} };
theme();

const view = $("view");
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
view.append(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 2000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.screenSpacePanning = true;
controls.maxPolarAngle = Math.PI / 2.05; // never go under the floor

scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 1.9));
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

const paint = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
const MAT = { wall: paint(0xf4f4f2), floor: paint(0xc9c9c6), wet: paint(0xb9cbd0), out: paint(0xb7c7ad), door: paint(0xd9d3c7), stair: paint(0xdededb), pillar: paint(0xe8e8e5), rail: paint(0x4a4a4f),
  glass: new THREE.MeshStandardMaterial({ color: 0x9fc3d6, transparent: true, opacity: 0.35 }) };

let data, floor, group, labels, size = 10, showNames = true;

function box(w, h, d, x, y, z, mat, angle = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = angle;
  mesh.castShadow = mesh.receiveShadow = mat !== MAT.glass;
  group.add(mesh);
}

function label(text, x, z, y = 0.5) {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 96;
  const g = c.getContext("2d");
  g.font = "600 44px system-ui";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 10; g.strokeStyle = "#fff"; g.strokeText(text, 256, 48, 500);
  g.fillStyle = "#222"; g.fillText(text, 256, 48, 500);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false }));
  sprite.scale.set(size * 0.16, size * 0.03, 1);
  sprite.position.set(x, y, z);
  labels.add(sprite);
}

// Doors and windows of one floor, each as two end points in metres.
function openings(rooms, k) {
  const list = [];
  for (const r of rooms) {
    for (const [items, kind] of [[r.doors, "door"], [r.windows, "window"]]) {
      for (const o of items || []) {
        let p;
        if (o.x1 != null && o.y2 != null) p = [o.x1, o.y1, o.x2, o.y2];
        else {
          const a = +o.offset || 0, b = a + (+o.width || 0.9 / k);
          const flat = o.wall === "north" || o.wall === "south";
          const fixed = o.wall === "north" ? +r.y + +r.height : o.wall === "east" ? +r.x + +r.width : flat ? +r.y : +r.x;
          p = flat ? [+r.x + a, fixed, +r.x + b, fixed] : [fixed, +r.y + a, fixed, +r.y + b];
        }
        const [x1, y1, x2, y2] = p.map((v) => v * k);
        list.push({ kind, x1, y1, x2, y2, nx: o.nx ?? 0, ny: o.ny ?? 1 });
      }
    }
  }
  return list;
}

// Build one wall in pieces, leaving gaps for the openings that lie on it.
function wall(w, holes) {
  const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
  if (!len) return;
  const ux = (w.x2 - w.x1) / len, uy = (w.y2 - w.y1) / len, angle = Math.atan2(uy, ux);
  const piece = (a, b, low, high, mat = MAT.wall, thick = w.t) => {
    if (b - a < 0.02) return;
    const mid = (a + b) / 2;
    box(b - a, high - low, thick, w.x1 + ux * mid, (low + high) / 2, -(w.y1 + uy * mid), mat, angle);
  };
  const cuts = [];
  for (const h of holes) {
    const off = (x, y) => Math.abs((x - w.x1) * uy - (y - w.y1) * ux);
    if (off(h.x1, h.y1) > w.t / 2 + 0.08 || off(h.x2, h.y2) > w.t / 2 + 0.08) continue;
    const t = [(h.x1 - w.x1) * ux + (h.y1 - w.y1) * uy, (h.x2 - w.x1) * ux + (h.y2 - w.y1) * uy];
    const a = Math.max(0, Math.min(...t)), b = Math.min(len, Math.max(...t));
    if (b - a > 0.1) cuts.push({ a, b, kind: h.kind });
  }
  cuts.sort((p, q) => p.a - q.a);
  let done = -w.t / 2; // overlap the corners
  for (const c of cuts) {
    if (c.b <= done) continue;
    const a = Math.max(c.a, done);
    piece(done, a, 0, WALL);
    piece(a, c.b, DOOR, WALL);
    if (c.kind === "window") {
      piece(a, c.b, 0, SILL);
      piece(a, c.b, SILL, DOOR, MAT.glass, 0.03);
    }
    done = c.b;
  }
  piece(done, len + w.t / 2, 0, WALL);
}

// A box from a plan rectangle {x0, y0, x1, y1} and a height range.
function block(r, low, high, mat) {
  box(r.x1 - r.x0, high - low, r.y1 - r.y0, (r.x0 + r.x1) / 2, (low + high) / 2, -(r.y0 + r.y1) / 2, mat);
}

const bounds = (pts, k = 1) => {
  const xs = pts.map((p) => p[0] * k), ys = pts.map((p) => p[1] * k);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};

const overlaps = (a, b) => a.x0 < b.x1 - 0.01 && a.x1 > b.x0 + 0.01 && a.y0 < b.y1 - 0.01 && a.y1 > b.y0 + 0.01;

// What is left of rectangle a after cutting out rectangle b.
function minus(a, b) {
  if (!overlaps(a, b)) return [a];
  const y0 = Math.max(a.y0, b.y0), y1 = Math.min(a.y1, b.y1);
  return [{ ...a, y1: b.y0 }, { ...a, y0: b.y1 }, { x0: a.x0, x1: b.x0, y0, y1 }, { x0: b.x1, x1: a.x1, y0, y1 }]
    .filter((r) => r.x1 - r.x0 > 0.01 && r.y1 - r.y0 > 0.01);
}

// Shrink a stair footprint until the space in front of every door and window is clear.
function clearOf(area, holes) {
  let r = area;
  for (const h of holes) {
    const width = Math.hypot(h.x2 - h.x1, h.y2 - h.y1);
    const depth = h.kind === "door" ? Math.min(width, 0.95) : 0.2;
    const flat = Math.abs(h.y2 - h.y1) < Math.abs(h.x2 - h.x1);
    const zone = bounds([[h.x1, h.y1], [h.x2, h.y2]]);
    if (flat) { zone.y0 -= depth; zone.y1 += depth; } else { zone.x0 -= depth; zone.x1 += depth; }
    if (!overlaps(r, zone)) continue;
    const options = [{ ...r, x0: zone.x1 }, { ...r, x1: zone.x0 }, { ...r, y0: zone.y1 }, { ...r, y1: zone.y0 }]
      .filter((o) => o.x1 - o.x0 > 0.7 && o.y1 - o.y0 > 0.7);
    const size = (o) => (o.x1 - o.x0) * (o.y1 - o.y0);
    if (options.length) r = options.sort((a, b) => size(b) - size(a))[0];
  }
  return r;
}

// Distance walked along the climb arrow to the point nearest (x, y).
function along(path, x, y) {
  let done = 0, best = Infinity, at = 0;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1], dx = path[i][0] - ax, dy = path[i][1] - ay, len = Math.hypot(dx, dy) || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (len * len)));
    const off = Math.hypot(x - ax - t * dx, y - ay - t * dy);
    if (off < best) { best = off; at = done + t * len; }
    done += len;
  }
  return at;
}

// Every stair that climbs from one floor, as a footprint and steps in walking order.
function stairsOn(level, k) {
  const rooms = data.rooms.filter((r) => Number(r.floor || 1) === level);
  const upper = data.rooms.filter((r) => Number(r.floor || 1) === level + 1);
  const holes = [...openings(rooms, k), ...openings(upper, k).filter((o) => o.kind === "door")];
  const climbing = rooms.filter((r) => r.type === "staircase" && r.stair_draw && !String(r.stair_role).endsWith("arrival"));
  const groups = {};
  for (const r of climbing) (groups[r.stair_leg ? `${r.stair_role}-${r.stair_location}` : r.id] ||= []).push(r);

  return Object.values(groups).map((legs) => {
    legs.sort((a, b) => (a.stair_leg || 0) - (b.stair_leg || 0));
    const steps = [], areas = [];
    for (const r of legs) {
      const { treads, landings, arrow } = r.stair_draw;
      const mid = (l) => [(l[0][0] + l[1][0]) / 2, (l[0][1] + l[1][1]) / 2];
      const gaps = treads.slice(1).map((l, i) => Math.hypot(mid(l)[0] - mid(treads[i])[0], mid(l)[1] - mid(treads[i])[1]));
      const usual = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
      const pieces = landings.map((pts) => ({ pts, landing: true }));
      gaps.forEach((g, i) => { if (g < usual * 1.5) pieces.push({ pts: [...treads[i], ...treads[i + 1]] }); });
      for (const p of pieces) {
        const b = bounds(p.pts);
        p.at = along(arrow, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
      }
      pieces.sort((a, b) => a.at - b.at);
      const area = bounds(pieces.flatMap((p) => p.pts), k), clear = clearOf(area, holes);
      const sx = (clear.x1 - clear.x0) / (area.x1 - area.x0), sy = (clear.y1 - clear.y0) / (area.y1 - area.y0);
      for (const p of pieces) {
        const b = bounds(p.pts, k);
        steps.push({ landing: p.landing, x0: clear.x0 + (b.x0 - area.x0) * sx, x1: clear.x0 + (b.x1 - area.x0) * sx,
          y0: clear.y0 + (b.y0 - area.y0) * sy, y1: clear.y0 + (b.y1 - area.y0) * sy });
      }
      areas.push(clear);
    }
    // A final landing is the upper floor level; a final tread is one riser below it.
    const rise = WALL / (steps.length + (steps.at(-1).landing ? 0 : 1));
    steps.forEach((s, i) => { s.top = (i + 1) * rise; });
    return { steps, areas, rise, role: legs[0].stair_role };
  });
}

// Open treads, so light and windows stay visible behind them.
function drawStair(stair, base) {
  for (const s of stair.steps) block(s, base + s.top - stair.rise - 0.04, base + s.top, MAT.stair);
}

// Railing on each balcony edge that has no wall.
function railing(part, walls) {
  for (const flat of [true, false]) {
    const [u, v] = flat ? ["x", "y"] : ["y", "x"];
    for (const edge of [part[`${v}0`], part[`${v}1`]]) {
      let open = [[part[`${u}0`], part[`${u}1`]]];
      for (const w of walls) {
        if (Math.abs(w[`${v}1`] - edge) > w.t / 2 + 0.08 || Math.abs(w[`${v}2`] - edge) > w.t / 2 + 0.08) continue;
        const [a, b] = [w[`${u}1`], w[`${u}2`]].sort((p, q) => p - q);
        open = open.flatMap(([s, e]) => [[s, Math.min(e, a)], [Math.max(s, b), e]]).filter(([s, e]) => e - s > 0.1);
      }
      for (const [s, e] of open) {
        const inset = edge + (edge === part[`${v}0`] ? 0.04 : -0.04);
        const bar = (from, to, low, high, t) => block(flat ? { x0: from, x1: to, y0: inset - t, y1: inset + t }
          : { x0: inset - t, x1: inset + t, y0: from, y1: to }, low, high, MAT.rail);
        bar(s, e, 0.98, 1.05, 0.035);
        const n = Math.ceil((e - s) / 0.13);
        for (let i = 0; i <= n; i++) {
          const at = s + ((e - s) * i) / n;
          bar(at - 0.012, at + 0.012, 0, 0.98, 0.012);
        }
      }
    }
  }
}

function build() {
  if (group) {
    group.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); });
    scene.remove(group);
  }
  group = new THREE.Group();
  labels = new THREE.Group();
  labels.visible = showNames;
  group.add(labels);

  const k = (data.summary?.unit || data.input?.unit) === "ft" ? 0.3048 : 1;
  WALL = (Number(data.summary?.wall_height || data.input?.wall_height) || 3 / k) * k;
  const rooms = data.rooms.filter((r) => Number(r.floor || 1) === floor);
  const below = stairsOn(floor - 1, k), here = stairsOn(floor, k);
  const walls = (data.walls || []).filter((w) => Number(w.floor) === floor)
    .map((w) => ({ x1: w.x1 * k, y1: w.y1 * k, x2: w.x2 * k, y2: w.y2 * k, t: w.thickness * k }));

  for (const r of rooms) {
    const mat = r.type === "bathroom" ? MAT.wet : ["balcony", "garden"].includes(r.type) ? MAT.out : MAT.floor;
    for (const p of r.rects?.length ? r.rects : [r]) {
      const part = { x0: p.x * k, y0: p.y * k, x1: (+p.x + +p.width) * k, y1: (+p.y + +p.height) * k };
      // Leave the floor open where a stair comes up from below.
      let slabs = [part];
      for (const stair of below) for (const hole of stair.areas) slabs = slabs.flatMap((s) => minus(s, hole));
      for (const s of slabs) block(s, -0.12, 0, mat);
      if (r.type === "balcony") railing(part, walls);
    }
    const [lx, ly] = r.label_point || [+r.x + r.width / 2, +r.y + r.height / 2];
    label(r.label || r.type.replace(/_/g, " "), lx * k, -ly * k);
  }
  for (const stair of below) drawStair(stair, -WALL);
  for (const stair of here) {
    drawStair(stair, 0);
    const end = stair.steps.at(-1);
    if (stair.role === "terrace") label("Up to terrace", (end.x0 + end.x1) / 2, -(end.y0 + end.y1) / 2, WALL + 0.3);
  }

  const holes = openings(rooms, k);
  for (const w of walls) wall(w, holes);

  // Open door leaves. Very wide openings stay empty.
  for (const h of holes) {
    const width = Math.hypot(h.x2 - h.x1, h.y2 - h.y1);
    if (h.kind !== "door" || width > 1.5) continue;
    box(width, DOOR, 0.04, h.x1 + (h.nx * width) / 2, DOOR / 2, -(h.y1 + (h.ny * width) / 2), MAT.door, Math.atan2(h.ny, h.nx));
  }

  for (const p of data.pillars || []) {
    if (!(p.floors || [1]).map(Number).includes(floor)) continue;
    const side = +p.size || 0.3 / k;
    box((+p.width || side) * k, WALL, (+p.height || side) * k, p.x * k, WALL / 2, -p.y * k, MAT.pillar);
  }
  scene.add(group);
}

// Point the camera at the middle of the current floor.
function frame(top = false) {
  const bounds = new THREE.Box3();
  group.children.forEach((o) => o !== labels && bounds.expandByObject(o));
  const c = bounds.getCenter(new THREE.Vector3()), s = bounds.getSize(new THREE.Vector3());
  size = Math.max(s.x, s.z, 4);
  const far = (size * 1.7) / Math.min(1, camera.aspect);
  controls.target.set(c.x, 0, c.z);
  camera.position.copy(controls.target).addScaledVector(new THREE.Vector3(top ? 0 : -0.55, top ? 1 : 0.7, top ? 0.001 : 0.65).normalize(), far);
  controls.minDistance = 2;
  controls.maxDistance = far * 3;
  sun.position.set(c.x + size, size * 1.6, c.z + size * 0.6);
  sun.target.position.set(c.x, 0, c.z);
  Object.assign(sun.shadow.camera, { left: -size, right: size, top: size, bottom: -size, far: size * 5 });
  sun.shadow.camera.updateProjectionMatrix();
}

function buttons() {
  const floors = [...new Set(data.rooms.map((r) => Number(r.floor || 1)))].sort((a, b) => a - b);
  if (!floors.includes(floor)) floor = floors[0];
  $("floors").innerHTML = floors.map((f) => `<button data-floor="${f}" class="${f === floor ? "active" : ""}">${f === 1 ? "Ground" : `Floor ${f}`}</button>`).join(" ");
}

async function load() {
  try {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE)); } catch {}
    data = saved?.rooms ? saved : await (await fetch("/map-genre/output.json")).json();
    if (!saved?.rooms) $("hint").textContent = "Showing a sample. Generate a plan in the planner to see yours.";
    buttons();
    build(); frame(); build(); // second build sizes the names to this plot
  } catch (err) {
    $("hint").textContent = `Could not load the design: ${err.message}`;
  }
}

new ResizeObserver(() => {
  renderer.setSize(view.clientWidth, view.clientHeight);
  camera.aspect = view.clientWidth / view.clientHeight;
  camera.updateProjectionMatrix();
}).observe(view);
camera.aspect = view.clientWidth / view.clientHeight;

$("floors").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  floor = Number(b.dataset.floor);
  buttons(); build();
};
$("top").onclick = () => frame(true);
$("reset").onclick = () => frame();
$("names").onclick = () => {
  showNames = labels.visible = !showNames;
  $("names").textContent = showNames ? "Hide names" : "Show names";
};
addEventListener("storage", (e) => { theme(); if (e.key === STORE) load(); });

await load();
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
