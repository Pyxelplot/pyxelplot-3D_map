// 3D view of the design saved by the planner. Plan x stays x, plan y becomes -z, height is y.
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const STORE = "pyxelplot:design:v6";
const WALL = 2.8, DOOR = 2.1, SILL = 0.9; // metres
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
const MAT = { wall: paint(0xf4f4f2), floor: paint(0xc9c9c6), wet: paint(0xb9cbd0), out: paint(0xb7c7ad), door: paint(0xd9d3c7), stair: paint(0xdededb), pillar: paint(0xe8e8e5),
  glass: new THREE.MeshStandardMaterial({ color: 0x9fc3d6, transparent: true, opacity: 0.35 }) };

let data, floor, group, labels, size = 10, showNames = true;

function box(w, h, d, x, y, z, mat, angle = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = angle;
  mesh.castShadow = mesh.receiveShadow = mat !== MAT.glass;
  group.add(mesh);
}

function label(text, x, z) {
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
  sprite.position.set(x, 0.5, z);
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
  const rooms = data.rooms.filter((r) => Number(r.floor || 1) === floor);

  for (const r of rooms) {
    const mat = r.type === "bathroom" ? MAT.wet : ["balcony", "garden"].includes(r.type) ? MAT.out : MAT.floor;
    const parts = r.rects?.length ? r.rects : [r];
    for (const p of parts) box(p.width * k, 0.12, p.height * k, (+p.x + p.width / 2) * k, -0.06, -(+p.y + p.height / 2) * k, mat);
    const [lx, ly] = r.label_point || [+r.x + r.width / 2, +r.y + r.height / 2];
    label(r.label || r.type.replace(/_/g, " "), lx * k, -ly * k);

    if (r.type === "staircase") { // simple rising steps along the longer side
      const w = r.width * k, d = r.height * k, along = d > w, n = 10, step = (along ? d : w) / n;
      for (let i = 0; i < n; i++) {
        const h = ((i + 1) / n) * WALL * 0.7;
        box(along ? w * 0.8 : step, h, along ? step : d * 0.8,
          along ? r.x * k + w / 2 : r.x * k + step * (i + 0.5), h / 2,
          along ? -(r.y * k + step * (i + 0.5)) : -(r.y * k + d / 2), MAT.stair);
      }
    }
  }

  const holes = openings(rooms, k);
  for (const w of data.walls || []) {
    if (Number(w.floor) === floor) wall({ x1: w.x1 * k, y1: w.y1 * k, x2: w.x2 * k, y2: w.y2 * k, t: w.thickness * k }, holes);
  }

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
