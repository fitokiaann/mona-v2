// ===== MONA 3D - Étape 1 : la ville, le personnage, la caméra =====
import * as THREE from "three";

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- Rendu ----------
const canvas = $("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color("#8fc7ee");
scene.fog = new THREE.Fog("#8fc7ee", 60, 230);

const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

// ---------- Lumières ----------
const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x4a6b3a, 0.8);
const sun = new THREE.DirectionalLight(0xfff2d6, 1.1);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const sc = sun.shadow.camera;
sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55; sc.near = 1; sc.far = 300;
sun.shadow.bias = -0.0005;
scene.add(hemi, sun, sun.target);

// ---------- Monde ----------
const ROADS = [-60, 0, 60];          // centres des routes (sur x et sur z)
const HALF_ROAD = 6;
const BLOCKS = [-90, -30, 30, 90];   // centres des quartiers
const WORLD = 125;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261212);

const boxes = [];        // obstacles : { minX, maxX, minZ, maxZ, h, map?, color? }
const windowMats = [];   // matériaux dont les fenêtres s'allument la nuit
const places = [];       // lieux importants

// Sol
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(260, 260),
  new THREE.MeshStandardMaterial({ color: "#5c9e4a", roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Routes
const roadMat = new THREE.MeshStandardMaterial({ color: "#4a4d52", roughness: 0.95 });
ROADS.forEach((c, i) => {
  const a = new THREE.Mesh(new THREE.PlaneGeometry(HALF_ROAD * 2, 260), roadMat);
  a.rotation.x = -Math.PI / 2;
  a.position.set(c, 0.02, 0);
  a.receiveShadow = true;
  scene.add(a);
  const b = new THREE.Mesh(new THREE.PlaneGeometry(260, HALF_ROAD * 2), roadMat);
  b.rotation.x = -Math.PI / 2;
  b.position.set(0, 0.03, c);
  b.receiveShadow = true;
  scene.add(b);
});

// Lignes blanches au milieu des routes
{
  const dashMat = new THREE.MeshBasicMaterial({ color: "#f2f2f2" });
  const dashesZ = [], dashesX = [];
  ROADS.forEach((c) => {
    for (let t = -120; t <= 120; t += 8) {
      if (ROADS.some((r) => Math.abs(t - r) < 9)) continue;
      dashesZ.push([c, t]);   // route le long de z
      dashesX.push([t, c]);   // route le long de x
    }
  });
  const mk = (geo, list) => {
    const m = new THREE.InstancedMesh(geo, dashMat, list.length);
    const d = new THREE.Object3D();
    list.forEach((p, i) => {
      d.position.set(p[0], 0.05, p[1]);
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
    });
    scene.add(m);
  };
  mk(new THREE.BoxGeometry(0.4, 0.02, 4), dashesZ);
  mk(new THREE.BoxGeometry(4, 0.02, 0.4), dashesX);
}

// ---------- Façades avec fenêtres ----------
const facadeCache = {};
function getFacade(color) {
  if (facadeCache[color]) return facadeCache[color];
  const wall = document.createElement("canvas");
  const glow = document.createElement("canvas");
  wall.width = wall.height = glow.width = glow.height = 128;
  const g = wall.getContext("2d");
  const e = glow.getContext("2d");
  g.fillStyle = color; g.fillRect(0, 0, 128, 128);
  e.fillStyle = "#000"; e.fillRect(0, 0, 128, 128);
  for (let cx = 0; cx < 2; cx++) {
    for (let cy = 0; cy < 2; cy++) {
      const x = 18 + cx * 56, y = 18 + cy * 56;
      g.fillStyle = "#26384f"; g.fillRect(x, y, 36, 36);
      g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(x, y, 36, 6);
      if (Math.random() < 0.55) { e.fillStyle = "#ffd98a"; e.fillRect(x, y, 36, 36); }
    }
  }
  const map = new THREE.CanvasTexture(wall);
  const emap = new THREE.CanvasTexture(glow);
  map.colorSpace = THREE.SRGBColorSpace;
  emap.colorSpace = THREE.SRGBColorSpace;
  facadeCache[color] = { map, emap };
  return facadeCache[color];
}

function sideMaterial(base, repX, repY) {
  const map = base.map.clone();
  const emap = base.emap.clone();
  [map, emap].forEach((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repX, repY);
    t.needsUpdate = true;
  });
  const mat = new THREE.MeshStandardMaterial({
    map, emissiveMap: emap, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85
  });
  windowMats.push(mat);
  return mat;
}

// ---------- Étiquettes ----------
function makeLabel(text) {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 128;
  const g = c.getContext("2d");
  g.fillStyle = "rgba(0,0,0,0.65)";
  g.beginPath();
  if (g.roundRect) g.roundRect(8, 8, 496, 112, 28); else g.rect(8, 8, 496, 112);
  g.fill();
  g.fillStyle = "#fff";
  g.font = "bold 56px sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(text, 256, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(14, 3.5, 1);
  return sp;
}

// ---------- Bâtiments ----------
function darker(hex) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(0.7);
  return c;
}

function addBuilding(s) {
  const { cx, cz, w, d, h, color } = s;
  const base = getFacade(color);
  const matX = sideMaterial(base, d / 6, h / 6);
  const matZ = sideMaterial(base, w / 6, h / 6);
  const top = new THREE.MeshStandardMaterial({ color: darker(color), roughness: 1 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [matX, matX, top, top, matZ, matZ]);
  mesh.position.set(cx, h / 2, cz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);

  let roofH = 0;
  if (s.roof) {
    roofH = 5;
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(Math.max(w, d) / Math.SQRT2 * 1.08, roofH, 4),
      new THREE.MeshStandardMaterial({ color: s.roof, roughness: 0.8 })
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.set(cx, h + roofH / 2, cz);
    roof.castShadow = true;
    scene.add(roof);
  }

  boxes.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, h, building: true, color });

  if (s.label) {
    const lab = makeLabel(s.label);
    lab.position.set(cx, h + roofH + 3, cz);
    scene.add(lab);
  }

  if (s.door) {
    const dir = s.door === "-z" ? -1 : 1;
    const doorZ = cz + dir * (d / 2 + 0.06);
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(2, 3, 0.2),
      new THREE.MeshStandardMaterial({ color: "#3b2a1e", roughness: 0.7 })
    );
    door.position.set(cx, 1.5, doorZ);
    scene.add(door);
    const markerZ = cz + dir * (d / 2 + 2.2);
    const marker = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.1, 0.12, 24),
      new THREE.MeshBasicMaterial({ color: "#ffe066" })
    );
    marker.position.set(cx, 0.1, markerZ);
    scene.add(marker);
    places.push({ name: s.label || "", x: cx, z: markerZ, msg: s.msg || s.label });
    s.markerZ = markerZ;
  }
}

// ---------- Arbres ----------
const trunkMat = new THREE.MeshStandardMaterial({ color: "#6b4a2b", roughness: 1 });
function addTree(x, z) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 2.2, 8), trunkMat);
  trunk.position.y = 1.1;
  const green = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.30 + rng() * 0.05, 0.5, 0.28 + rng() * 0.08), roughness: 1 });
  const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.9, 4, 8), green);
  c1.position.y = 4.1;
  const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.4, 3, 8), green);
  c2.position.y = 5.8;
  [trunk, c1, c2].forEach((m) => { m.castShadow = true; g.add(m); });
  g.position.set(x, 0, z);
  scene.add(g);
  boxes.push({ minX: x - 0.5, maxX: x + 0.5, minZ: z - 0.5, maxZ: z + 0.5, h: 7 });
}

// ---------- Génération de la ville ----------
const PALETTE = ["#c9b79c", "#a8b5c4", "#d9a79a", "#9fb8a0", "#d8cfa6", "#b4a7c9", "#8e9aa8", "#c7c7c7"];

// Bâtiments spéciaux (clé : "bx,bz,qx,qz")
const SPECIALS = {
  "-30,30,-1,-1": { w: 16, d: 16, h: 8, color: "#e8d9c0", roof: "#b53a2e", door: "-z", label: "🏠 Chez moi", msg: "🏠 Ta maison — l'intérieur arrive à l'étape 2" },
  "30,-30,-1,1":  { w: 18, d: 18, h: 7, color: "#7fc4b8", door: "+z", label: "🛒 Magasin", msg: "🛒 Magasin — bientôt : acheter de la nourriture" },
  "30,-30,1,1":   { w: 18, d: 18, h: 36, color: "#6f8fb0", door: "+z", label: "💼 Travail", msg: "💼 Bureau — bientôt : travailler pour gagner de l'argent" }
};

let spawn = { x: 0, z: 0 };

BLOCKS.forEach((bx) => {
  BLOCKS.forEach((bz) => {
    // Le parc
    if (bx === 30 && bz === 30) {
      const pond = new THREE.Mesh(
        new THREE.CylinderGeometry(6, 6, 0.1, 32),
        new THREE.MeshStandardMaterial({ color: "#4aa3d8", roughness: 0.2, metalness: 0.1 })
      );
      pond.position.set(bx, 0.06, bz);
      scene.add(pond);
      boxes.push({ minX: bx - 5.5, maxX: bx + 5.5, minZ: bz - 5.5, maxZ: bz + 5.5, h: 0.5 });
      for (let i = 0; i < 16; i++) {
        let x, z, tries = 0;
        do {
          x = bx + (rng() - 0.5) * 42;
          z = bz + (rng() - 0.5) * 42;
          tries++;
        } while (Math.hypot(x - bx, z - bz) < 9 && tries < 20);
        addTree(x, z);
      }
      const lab = makeLabel("🌳 Parc");
      lab.position.set(bx, 6, bz);
      scene.add(lab);
      places.push({ name: "Parc", x: bx, z: bz + 9, msg: "🌳 Parc — bientôt : se détendre ici" });
      return;
    }

    [-1, 1].forEach((qx) => {
      [-1, 1].forEach((qz) => {
        const key = bx + "," + bz + "," + qx + "," + qz;
        const qcx = bx + qx * 12, qcz = bz + qz * 12;
        if (SPECIALS[key]) {
          const s = Object.assign({ cx: qcx, cz: qcz }, SPECIALS[key]);
          addBuilding(s);
          if (key === "-30,30,-1,-1") {
            spawn = { x: s.cx, z: s.markerZ + (s.door === "-z" ? -1.5 : 1.5) };
          }
          return;
        }
        if (rng() < 0.78) {
          const w = 12 + rng() * 8, d = 12 + rng() * 8;
          const h = 8 + rng() * 26;
          const jx = (rng() - 0.5) * (24 - w - 2), jz = (rng() - 0.5) * (24 - d - 2);
          addBuilding({ cx: qcx + jx, cz: qcz + jz, w, d, h, color: PALETTE[Math.floor(rng() * PALETTE.length)] });
        } else {
          const n = 3 + Math.floor(rng() * 3);
          for (let i = 0; i < n; i++) addTree(qcx + (rng() - 0.5) * 18, qcz + (rng() - 0.5) * 18);
        }
      });
    });
  });
});

// ---------- Personnage ----------
const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 });
const player = new THREE.Group();
const skinM = mat("#e0ac7e"), hairM = mat("#3b2314"), shirtM = mat("#e53e3e"), pantsM = mat("#2d3748");

const torso = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.8, 0.4), shirtM);
torso.position.y = 1.3;
const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 16), skinM);
head.position.y = 1.95;
const hair = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), hairM);
hair.position.y = 1.97;
hair.rotation.x = -0.25;
const eyeG = new THREE.SphereGeometry(0.04, 8, 8);
const eyeM = mat("#111");
const eyeL = new THREE.Mesh(eyeG, eyeM); eyeL.position.set(-0.1, 1.97, 0.26);
const eyeR = new THREE.Mesh(eyeG, eyeM); eyeR.position.set(0.1, 1.97, 0.26);

function limb(w, h, d, material, x, y) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, 0);
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.y = -h / 2;
  pivot.add(m);
  return pivot;
}
const legL = limb(0.3, 0.9, 0.32, pantsM, -0.17, 0.9);
const legR = limb(0.3, 0.9, 0.32, pantsM, 0.17, 0.9);
const armL = limb(0.22, 0.75, 0.22, shirtM, -0.47, 1.65);
const armR = limb(0.22, 0.75, 0.22, shirtM, 0.47, 1.65);
player.add(torso, head, hair, eyeL, eyeR, legL, legR, armL, armR);
player.traverse((o) => { if (o.isMesh) o.castShadow = true; });
scene.add(player);

const P = { x: spawn.x, z: spawn.z, heading: Math.PI, radius: 0.55, phase: 0 };
player.position.set(P.x, 0, P.z);
player.rotation.y = P.heading;

// ---------- Collisions ----------
function collides(x, z) {
  const r = P.radius;
  for (const b of boxes) {
    if (x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r) return true;
  }
  return false;
}
function insideBuilding(x, y, z) {
  for (const b of boxes) {
    if (y < b.h && x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) return true;
  }
  return false;
}

// ---------- Commandes ----------
const keys = {};
window.addEventListener("keydown", (e) => {
  keys[e.code] = true;
  if (e.code.startsWith("Arrow")) e.preventDefault();
});
window.addEventListener("keyup", (e) => { keys[e.code] = false; });
window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; });

let yaw = Math.PI, pitch = 0.35;
const camDist = 7;
let dragging = false;

canvas.addEventListener("click", () => {
  if (canvas.requestPointerLock && !("ontouchstart" in window)) canvas.requestPointerLock();
});
canvas.addEventListener("mousedown", () => { dragging = true; });
window.addEventListener("mouseup", () => { dragging = false; });
window.addEventListener("mousemove", (e) => {
  if (document.pointerLockElement === canvas || dragging) {
    yaw -= e.movementX * 0.0035;
    pitch = clamp(pitch + e.movementY * 0.003, -0.1, 1.2);
  }
});

// Tactile : joystick à gauche, caméra à droite
let joyId = null, lookTouch = null;
let joyOrigin = { x: 0, y: 0 };
const joyVec = { x: 0, y: 0 };
const joyEl = $("joy"), knobEl = $("joyknob");

canvas.addEventListener("touchstart", (e) => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.clientX < window.innerWidth / 2 && joyId === null) {
      joyId = t.identifier;
      joyOrigin = { x: t.clientX, y: t.clientY };
      joyEl.style.left = t.clientX + "px";
      joyEl.style.top = t.clientY + "px";
      knobEl.style.transform = "translate(0px, 0px)";
      joyEl.classList.remove("hidden");
    } else if (lookTouch === null) {
      lookTouch = { id: t.identifier, x: t.clientX, y: t.clientY };
    }
  }
}, { passive: false });

canvas.addEventListener("touchmove", (e) => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.identifier === joyId) {
      let dx = t.clientX - joyOrigin.x, dy = t.clientY - joyOrigin.y;
      const len = Math.hypot(dx, dy);
      const max = 50;
      if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
      joyVec.x = dx / max; joyVec.y = dy / max;
      knobEl.style.transform = "translate(" + dx + "px," + dy + "px)";
    } else if (lookTouch && t.identifier === lookTouch.id) {
      yaw -= (t.clientX - lookTouch.x) * 0.006;
      pitch = clamp(pitch + (t.clientY - lookTouch.y) * 0.005, -0.1, 1.2);
      lookTouch.x = t.clientX; lookTouch.y = t.clientY;
    }
  }
}, { passive: false });

function endTouch(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === joyId) {
      joyId = null; joyVec.x = 0; joyVec.y = 0;
      joyEl.classList.add("hidden");
    } else if (lookTouch && t.identifier === lookTouch.id) {
      lookTouch = null;
    }
  }
}
canvas.addEventListener("touchend", endTouch);
canvas.addEventListener("touchcancel", endTouch);

// ---------- Jour / nuit ----------
let hours = 9;   // heure du jeu
let dayCount = 1;
const COL_DAY = new THREE.Color("#8fc7ee");
const COL_NIGHT = new THREE.Color("#0a0f2a");
const COL_DUSK = new THREE.Color("#f2a65a");
const skyTmp = new THREE.Color();

function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function updateSky() {
  const a = ((hours - 6) / 24) * Math.PI * 2;
  const elev = Math.sin(a);
  const dayF = smoothstep(-0.15, 0.3, elev);
  skyTmp.copy(COL_NIGHT).lerp(COL_DAY, dayF);
  const dusk = Math.max(0, 1 - Math.abs(elev - 0.05) / 0.3) * 0.5;
  skyTmp.lerp(COL_DUSK, dusk);
  scene.background.copy(skyTmp);
  scene.fog.color.copy(skyTmp);
  hemi.intensity = 0.22 + 0.6 * dayF;
  sun.intensity = 1.15 * dayF;
  const sx = Math.cos(a), sy = Math.max(Math.abs(elev), 0.15);
  sun.position.set(P.x + sx * 90, sy * 90, P.z + 35);
  sun.target.position.set(P.x, 0, P.z);
  const glow = 1 - dayF;
  windowMats.forEach((m) => { m.emissiveIntensity = glow * 1.0; });
}

function clockText() {
  const hh = Math.floor(hours) % 24;
  const mm = Math.floor((hours % 1) * 60);
  return "🕘 Jour " + dayCount + " — " + String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
}

// ---------- Mini-carte ----------
const mm = $("minimap").getContext("2d");
const MS = 160 / (WORLD * 2);
const mp = (v) => (v + WORLD) * MS;

function drawMinimap() {
  mm.fillStyle = "#4f8f40";
  mm.fillRect(0, 0, 160, 160);
  mm.fillStyle = "#555a60";
  ROADS.forEach((c) => {
    mm.fillRect(mp(c - HALF_ROAD), 0, HALF_ROAD * 2 * MS, 160);
    mm.fillRect(0, mp(c - HALF_ROAD), 160, HALF_ROAD * 2 * MS);
  });
  boxes.forEach((b) => {
    if (!b.building) return;
    mm.fillStyle = b.color;
    mm.fillRect(mp(b.minX), mp(b.minZ), (b.maxX - b.minX) * MS, (b.maxZ - b.minZ) * MS);
  });
  mm.save();
  mm.translate(mp(P.x), mp(P.z));
  mm.rotate(Math.PI - P.heading);
  mm.fillStyle = "#ff3b3b";
  mm.strokeStyle = "#fff";
  mm.lineWidth = 1.5;
  mm.beginPath();
  mm.moveTo(0, -7); mm.lineTo(5, 5); mm.lineTo(-5, 5); mm.closePath();
  mm.fill(); mm.stroke();
  mm.restore();
}

// ---------- Boucle principale ----------
function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

const clock = new THREE.Clock();
const promptEl = $("prompt");
const timeEl = $("hud-time");

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);

  // Temps : 1 seconde réelle = 2 minutes de jeu
  hours += (dt * 2) / 60;
  if (hours >= 24) { hours -= 24; dayCount++; }

  // Direction demandée
  let ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  let iz = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  let running = !!(keys.ShiftLeft || keys.ShiftRight);
  if (joyId !== null) {
    ix = joyVec.x; iz = -joyVec.y;
    running = Math.hypot(joyVec.x, joyVec.y) > 0.9;
  }
  const mag = Math.hypot(ix, iz);
  const moving = mag > 0.1;

  const fx = Math.sin(yaw), fz = Math.cos(yaw);   // direction de la caméra
  const rx = -Math.cos(yaw), rz = Math.sin(yaw);  // droite de la caméra

  if (moving) {
    if (mag > 1) { ix /= mag; iz /= mag; }
    const dx = fx * iz + rx * ix, dz = fz * iz + rz * ix;
    const speed = running ? 8 : 4.5;
    const nx = P.x + dx * speed * dt;
    if (!collides(nx, P.z)) P.x = nx;
    const nz = P.z + dz * speed * dt;
    if (!collides(P.x, nz)) P.z = nz;
    P.x = clamp(P.x, -WORLD + 3, WORLD - 3);
    P.z = clamp(P.z, -WORLD + 3, WORLD - 3);

    const target = Math.atan2(dx, dz);
    P.heading += angleDiff(P.heading, target) * Math.min(1, dt * 12);
    P.phase += dt * (running ? 13 : 9);
  }

  // Animation de marche
  const swing = moving ? (running ? 1.0 : 0.7) : 0;
  const s = Math.sin(P.phase) * swing;
  legL.rotation.x = s;
  legR.rotation.x = -s;
  armL.rotation.x = -s * 0.9;
  armR.rotation.x = s * 0.9;
  if (!moving) {
    legL.rotation.x *= 0.8; legR.rotation.x *= 0.8;
    armL.rotation.x *= 0.8; armR.rotation.x *= 0.8;
  }
  player.position.set(P.x, moving ? Math.abs(Math.sin(P.phase)) * 0.05 : 0, P.z);
  player.rotation.y = P.heading;

  // Caméra derrière le personnage
  const tx = P.x, ty = 1.7, tz = P.z;
  let d = camDist;
  let cx, cy, cz;
  do {
    cx = tx - fx * Math.cos(pitch) * d;
    cy = ty + Math.sin(pitch) * d;
    cz = tz - fz * Math.cos(pitch) * d;
    d -= 0.5;
  } while (d > 1.5 && insideBuilding(cx, cy, cz));
  camera.position.set(cx, Math.max(cy, 0.6), cz);
  camera.lookAt(tx, ty + 0.2, tz);

  // Lieux proches
  let near = null;
  for (const pl of places) {
    if (Math.hypot(pl.x - P.x, pl.z - P.z) < 4.5) { near = pl; break; }
  }
  if (near) { promptEl.textContent = near.msg; promptEl.classList.remove("hidden"); }
  else promptEl.classList.add("hidden");

  timeEl.textContent = clockText();
  updateSky();
  drawMinimap();
  renderer.render(scene, camera);
}

$("loading").classList.add("hidden");
frame();
