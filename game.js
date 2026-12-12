// ===== MONA 3D - Étape 1b : personnages articulés, gestes, tenues, passants =====
import * as THREE from "three";

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const SAVE_KEY = "mona3d-look-v1";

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

const boxes = [];        // obstacles : { minX, maxX, minZ, maxZ, h }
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
ROADS.forEach((c) => {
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
      dashesZ.push([c, t]);
      dashesX.push([t, c]);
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
      if (rng() < 0.55) { e.fillStyle = "#ffd98a"; e.fillRect(x, y, 36, 36); }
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

const SPECIALS = {
  "-30,30,-1,-1": { w: 16, d: 16, h: 8, color: "#e8d9c0", roof: "#b53a2e", door: "-z", label: "🏠 Chez moi", msg: "🏠 Ta maison — l'intérieur arrive à l'étape 2" },
  "30,-30,-1,1":  { w: 18, d: 18, h: 7, color: "#7fc4b8", door: "+z", label: "🛒 Magasin", msg: "🛒 Magasin — bientôt : acheter de la nourriture et des vêtements" },
  "30,-30,1,1":   { w: 18, d: 18, h: 36, color: "#6f8fb0", door: "+z", label: "💼 Travail", msg: "💼 Bureau — bientôt : travailler pour gagner de l'argent" }
};

let spawn = { x: 0, z: 0 };

BLOCKS.forEach((bx) => {
  BLOCKS.forEach((bz) => {
    // Le parc (l'étang est peu profond : on peut le traverser)
    if (bx === 30 && bz === 30) {
      const pond = new THREE.Mesh(
        new THREE.CylinderGeometry(6, 6, 0.1, 32),
        new THREE.MeshStandardMaterial({ color: "#4aa3d8", roughness: 0.2, metalness: 0.1 })
      );
      pond.position.set(bx, 0.06, bz);
      scene.add(pond);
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

// =====================================================================
// PERSONNAGES
// =====================================================================
const HIP_Y = 0.92;           // hauteur du bassin (avant mise à l'échelle)
const CHAR_SCALE = 0.93;      // ≈ 1,80 m

const SKIN_TONES = ["#f6d2b0", "#e8b98a", "#d19a6a", "#a86f45", "#7a4a2c", "#4e2e1b"];
const HAIR_COLORS = ["#111111", "#3b2314", "#7a4a24", "#c8a050", "#d9d3c3", "#b0332a", "#3a5bd9"];
const HAIR_STYLES = ["Court", "Long", "Rasé", "Queue", "Afro", "Chauve"];
const ACCESSORIES = ["Aucun", "Casquette", "Lunettes", "Bonnet", "Bandeau"];

const OUTFITS = [
  { name: "Décontracté", top: "#d94343", bottom: "#34508f", shoes: "#f2f2f2", sleeves: "short" },
  { name: "Sport",       top: "#2fa36b", bottom: "#1f2430", shoes: "#e5e5e5", sleeves: "short", shorts: true },
  { name: "Streetwear",  top: "#7c8594", bottom: "#1d1f24", shoes: "#f2f2f2", sleeves: "long", hood: true },
  { name: "Costume",     top: "#1c1f2a", bottom: "#1c1f2a", shoes: "#101010", sleeves: "long", tie: true },
  { name: "Été",         top: "#f08a3c", bottom: "#d8c9a0", shoes: "#b88a5a", sleeves: "short", shorts: true },
  { name: "Hiver",       top: "#27365a", bottom: "#4b4f57", shoes: "#5a3b25", sleeves: "long", coat: true },
  { name: "Cuir",        top: "#141414", bottom: "#222733", shoes: "#0d0d0d", sleeves: "long" },
  { name: "Chemise",     top: "#f0f0f0", bottom: "#3f5f8a", shoes: "#6b4a2b", sleeves: "long" }
];

// Géométries partagées (économise la mémoire)
const geoCache = {};
function geo(kind, ...args) {
  const k = kind + ":" + args.join("_");
  if (!geoCache[k]) geoCache[k] = new THREE[kind + "Geometry"](...args);
  return geoCache[k];
}
// Cylindre qui « pend » vers le bas depuis son point d'attache (pour bras et jambes)
function hang(rt, rb, h) {
  const k = "hang:" + [rt, rb, h].join("_");
  if (!geoCache[k]) {
    const g = new THREE.CylinderGeometry(rt, rb, h, 10);
    g.translate(0, -h / 2, 0);
    geoCache[k] = g;
  }
  return geoCache[k];
}
function M(g, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  return m;
}
const stdMat = (color, rough = 0.8) => new THREE.MeshStandardMaterial({ color, roughness: rough });

const SHARED = {
  white: stdMat("#f6f6f6", 0.35),
  pupil: stdMat("#1a120b", 0.3),
  mouth: stdMat("#8a3b3b", 0.6),
  glass: stdMat("#101418", 0.3),
  sole: stdMat("#f2f2f2", 0.6),
  tie: stdMat("#b22222", 0.7),
  blob: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false })
};

const JOINTS = [
  "hipsY", "hipsRX", "hipsRZ", "spineRX", "spineRY", "spineRZ", "headRX", "headRY", "headRZ",
  "thL", "thLZ", "thR", "thRZ", "knL", "knR",
  "arLX", "arLZ", "arRX", "arRZ", "elL", "elLZ", "elR", "elRZ"
];

function buildCharacter() {
  const mats = {
    skin: stdMat("#e8b98a", 0.65), hair: stdMat("#3b2314", 0.9), top: stdMat("#d94343", 0.85),
    bottom: stdMat("#34508f", 0.9), shoes: stdMat("#f2f2f2", 0.7), acc: stdMat("#222222", 0.8)
  };
  const root = new THREE.Group();
  root.scale.setScalar(CHAR_SCALE);

  // Bassin
  const hips = new THREE.Group();
  hips.position.y = HIP_Y;
  root.add(hips);
  hips.add(M(geo("Box", 0.42, 0.2, 0.25), mats.bottom));
  const coat = M(geo("Box", 0.5, 0.36, 0.32), mats.top, 0, -0.17, 0);
  hips.add(coat);

  // Jambes : cuisse -> genou -> mollet -> cheville (chaussure)
  const thigh = [], knee = [], thighPants = [], shinPants = [];
  for (const sx of [-1, 1]) {
    const th = new THREE.Group();
    th.position.set(sx * 0.11, -0.04, 0);
    hips.add(th);
    th.add(M(hang(0.072, 0.062, 0.4), mats.skin));
    const tp = M(hang(0.086, 0.074, 1), mats.bottom);
    th.add(tp);
    const kn = new THREE.Group();
    kn.position.y = -0.4;
    th.add(kn);
    kn.add(M(hang(0.06, 0.046, 0.38), mats.skin));
    const sp = M(hang(0.072, 0.06, 0.38), mats.bottom);
    kn.add(sp);
    const ankle = new THREE.Group();
    ankle.position.y = -0.38;
    kn.add(ankle);
    ankle.add(M(geo("Box", 0.15, 0.09, 0.27), mats.shoes, 0, -0.025, 0.06));
    ankle.add(M(geo("Box", 0.16, 0.03, 0.285), SHARED.sole, 0, -0.085, 0.06));
    thigh.push(th); knee.push(kn); thighPants.push(tp); shinPants.push(sp);
  }

  // Buste
  const spine = new THREE.Group();
  spine.position.y = 0.1;
  hips.add(spine);
  spine.add(M(geo("Box", 0.46, 0.5, 0.26), mats.top, 0, 0.26, 0));
  const hood = M(geo("Sphere", 0.15, 12, 10), mats.top, 0, 0.47, -0.14);
  hood.scale.set(1.2, 0.85, 0.8);
  spine.add(hood);
  const tie = new THREE.Group();
  tie.position.set(0, 0, 0.135);
  tie.add(M(geo("Box", 0.05, 0.3, 0.012), SHARED.tie, 0, 0.28, 0));
  tie.add(M(geo("Box", 0.065, 0.05, 0.02), SHARED.tie, 0, 0.43, 0));
  spine.add(tie);
  spine.add(M(geo("Cylinder", 0.055, 0.06, 0.1, 10), mats.skin, 0, 0.54, 0));

  // Bras : épaule -> coude -> main
  const arm = [], elbow = [], upSleeve = [], foSleeve = [];
  for (const sx of [-1, 1]) {
    const a = new THREE.Group();
    a.position.set(sx * 0.285, 0.44, 0);
    spine.add(a);
    a.add(M(geo("Sphere", 0.062, 12, 10), mats.top));
    a.add(M(hang(0.044, 0.04, 0.28), mats.skin));
    const us = M(hang(0.056, 0.05, 1), mats.top);
    a.add(us);
    const e = new THREE.Group();
    e.position.y = -0.28;
    a.add(e);
    e.add(M(hang(0.038, 0.032, 0.26), mats.skin));
    const fs = M(hang(0.047, 0.041, 1), mats.top);
    fs.scale.y = 0.26;
    e.add(fs);
    e.add(M(geo("Sphere", 0.05, 10, 8), mats.skin, 0, -0.29, 0));
    arm.push(a); elbow.push(e); upSleeve.push(us); foSleeve.push(fs);
  }

  // Tête
  const head = new THREE.Group();
  head.position.y = 0.72;
  spine.add(head);
  const skull = M(geo("Sphere", 0.17, 20, 16), mats.skin);
  skull.scale.set(0.95, 1.12, 1.0);
  head.add(skull);
  const eyes = [];
  for (const sx of [-1, 1]) {
    const w = M(geo("Sphere", 0.033, 10, 8), SHARED.white, sx * 0.066, 0.03, 0.146);
    w.scale.set(1, 1, 0.55);
    const p = M(geo("Sphere", 0.017, 8, 6), SHARED.pupil, sx * 0.066, 0.03, 0.163);
    p.scale.set(1, 1, 0.6);
    const brow = M(geo("Box", 0.06, 0.012, 0.012), mats.hair, sx * 0.066, 0.083, 0.15);
    brow.rotation.z = -sx * 0.1;
    head.add(w, p, brow);
    eyes.push(w, p);
  }
  const nose = M(geo("Sphere", 0.028, 8, 6), mats.skin, 0, -0.015, 0.168);
  nose.scale.set(0.8, 1, 1.1);
  const mouth = M(geo("Box", 0.07, 0.012, 0.01), SHARED.mouth, 0, -0.085, 0.152);
  head.add(nose, mouth);
  for (const sx of [-1, 1]) {
    const ear = M(geo("Sphere", 0.04, 8, 6), mats.skin, sx * 0.165, 0, 0);
    ear.scale.set(0.5, 1, 0.8);
    head.add(ear);
  }

  // Cheveux (tous créés, on montre celui choisi)
  const hairCap = M(geo("Sphere", 0.185, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), mats.hair, 0, 0.012, -0.004);
  hairCap.scale.set(1, 1.1, 1);
  hairCap.rotation.x = -0.2;
  const hairLong = new THREE.Group();
  hairLong.add(M(geo("Box", 0.36, 0.42, 0.09), mats.hair, 0, -0.14, -0.13));
  hairLong.add(M(geo("Box", 0.05, 0.3, 0.2), mats.hair, -0.17, -0.08, -0.04));
  hairLong.add(M(geo("Box", 0.05, 0.3, 0.2), mats.hair, 0.17, -0.08, -0.04));
  const ponytail = M(geo("Sphere", 0.06, 8, 8), mats.hair, 0, -0.06, -0.21);
  ponytail.scale.set(1, 2.4, 1);
  ponytail.rotation.x = 0.5;
  const afro = M(geo("Sphere", 0.27, 14, 12), mats.hair, 0, 0.07, -0.02);
  head.add(hairCap, hairLong, ponytail, afro);

  // Accessoires
  const cap = new THREE.Group();
  const dome = M(geo("Sphere", 0.19, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), mats.acc, 0, 0.03, 0);
  dome.scale.set(1, 1.05, 1);
  const visor = M(geo("Box", 0.2, 0.015, 0.13), mats.acc, 0, 0.04, 0.18);
  visor.rotation.x = 0.12;
  cap.add(dome, visor);
  const beanie = new THREE.Group();
  const bdome = M(geo("Sphere", 0.195, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), mats.acc, 0, 0.025, 0);
  bdome.scale.set(1, 1.1, 1);
  beanie.add(bdome, M(geo("Sphere", 0.04, 8, 8), mats.acc, 0, 0.23, 0));
  const glasses = new THREE.Group();
  for (const sx of [-1, 1]) glasses.add(M(geo("Box", 0.075, 0.05, 0.01), SHARED.glass, sx * 0.066, 0.03, 0.172));
  glasses.add(M(geo("Box", 0.03, 0.01, 0.01), SHARED.glass, 0, 0.04, 0.172));
  const band = M(geo("Torus", 0.176, 0.012, 6, 20), mats.acc, 0, 0.07, 0);
  band.rotation.x = Math.PI / 2;
  head.add(cap, beanie, glasses, band);

  // Ombre ronde sous les pieds
  const blob = new THREE.Mesh(geo("Circle", 0.55, 16), SHARED.blob);
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.07;
  root.add(blob);

  const ch = {
    root, hips, spine, head, thigh, knee, arm, elbow, mats, mouth, eyes, blob,
    parts: { coat, hood, tie, thighPants, shinPants, upSleeve, foSleeve, hairCap, hairLong, ponytail, afro, cap, beanie, glasses, band },
    cur: {}, target: {}, phase: 0, time: Math.random() * 10, nextBlink: 2 + Math.random() * 3, blinkT: 0
  };
  JOINTS.forEach((k) => { ch.cur[k] = 0; ch.target[k] = 0; });
  ch.cur.hipsY = ch.target.hipsY = HIP_Y;
  return ch;
}

function applyLook(ch, look) {
  const o = OUTFITS[look.outfit] || OUTFITS[0];
  const m = ch.mats, p = ch.parts;
  m.skin.color.set(look.skin);
  m.hair.color.set(look.hairColor);
  m.top.color.set(look.top);
  m.bottom.color.set(look.bottom);
  m.shoes.color.set(o.shoes);
  m.acc.color.set(look.top);

  p.coat.visible = !!o.coat;
  p.hood.visible = !!o.hood;
  p.tie.visible = !!o.tie;
  for (let i = 0; i < 2; i++) {
    p.thighPants[i].scale.y = o.shorts ? 0.26 : 0.4;
    p.shinPants[i].visible = !o.shorts;
    p.upSleeve[i].scale.y = o.sleeves === "long" ? 0.29 : 0.17;
    p.foSleeve[i].visible = o.sleeves === "long";
  }

  const style = look.hairStyle;
  const acc = look.acc;
  const hat = acc === 1 || acc === 3;
  p.hairCap.visible = style !== 5 && style !== 4;
  p.hairCap.scale.set(style === 2 ? 0.96 : 1, style === 2 ? 1.06 : 1.1, style === 2 ? 0.96 : 1);
  p.hairLong.visible = style === 1;
  p.ponytail.visible = style === 3;
  p.afro.visible = style === 4 && !hat;
  if (style === 4 && hat) p.hairCap.visible = true;
  p.cap.visible = acc === 1;
  p.glasses.visible = acc === 2;
  p.beanie.visible = acc === 3;
  p.band.visible = acc === 4;
}

// ---------- Animation d'un personnage ----------
// s = { speed (m/s), air (bool), vy, emote (nom ou null) }
function animateChar(ch, s, dt) {
  ch.time += dt;
  const t = ch.time;
  const T = ch.target, C = ch.cur, j = ch;
  const moving = s.speed > 0.3;
  let rate = 14;

  // Posture neutre
  T.hipsY = HIP_Y; T.hipsRX = 0; T.hipsRZ = 0;
  T.spineRX = 0.03; T.spineRY = 0; T.spineRZ = 0;
  T.headRX = 0; T.headRY = 0; T.headRZ = 0;
  T.thL = 0; T.thLZ = 0; T.thR = 0; T.thRZ = 0; T.knL = 0.05; T.knR = 0.05;
  T.arLX = 0.04; T.arLZ = -0.1; T.arRX = 0.04; T.arRZ = 0.1;
  T.elL = -0.15; T.elLZ = 0; T.elR = -0.15; T.elRZ = 0;
  let smile = false;

  if (s.air) {
    // Saut
    rate = 12;
    const up = s.vy > 0;
    T.hipsY = HIP_Y - 0.02;
    T.thL = -0.85; T.thR = -0.25;
    T.knL = 1.1; T.knR = 0.5;
    T.arLX = up ? -1.3 : -0.3; T.arRX = up ? -1.3 : -0.3;
    T.arLZ = up ? -0.5 : -0.9; T.arRZ = up ? 0.5 : 0.9;
    T.elL = -0.4; T.elR = -0.4;
    T.spineRX = 0.08;
  } else if (moving) {
    // Marche / course
    const r = clamp((s.speed - 4.2) / 3.6, 0, 1);       // 0 = marche, 1 = course
    ch.phase += dt * (5 + s.speed * 0.55);
    const p = ch.phase;
    const amp = 0.45 + 0.35 * r;
    const kn = 0.55 + 0.7 * r;
    T.thL = -Math.sin(p) * amp;
    T.thR = Math.sin(p) * amp;
    T.knL = 0.12 + Math.max(0, Math.cos(p)) * kn;
    T.knR = 0.12 + Math.max(0, -Math.cos(p)) * kn;
    const B = 0.35 + 0.5 * r;
    T.arLX = Math.sin(p) * B;
    T.arRX = -Math.sin(p) * B;
    T.arLZ = -0.08; T.arRZ = 0.08;
    T.elL = -(0.2 + 0.8 * r) - Math.max(0, -Math.sin(p)) * 0.25 * r;
    T.elR = -(0.2 + 0.8 * r) - Math.max(0, Math.sin(p)) * 0.25 * r;
    const bob = 0.05 + 0.04 * r;
    T.hipsY = HIP_Y - bob + bob * 0.5 * (1 + Math.cos(2 * p));
    T.hipsRZ = Math.cos(p) * 0.03;
    T.spineRX = 0.05 + 0.22 * r;
    T.spineRY = Math.sin(p) * (0.12 + 0.15 * r);
    T.headRY = -T.spineRY * 0.7;
    T.spineRZ = -T.hipsRZ;
    rate = 16;
  } else if (s.emote === "salut") {
    const w = Math.sin(t * 9);
    T.arRZ = 2.5; T.arRX = 0; T.elR = -0.35; T.elRZ = w * 0.45;
    T.headRZ = 0.08; T.headRY = -0.2;
    T.spineRY = -0.1;
    T.hipsRZ = Math.sin(t * 0.8) * 0.02;
    smile = true;
  } else if (s.emote === "danse") {
    const b = Math.sin(t * 7), c = Math.cos(t * 7);
    T.hipsY = HIP_Y - 0.06 + Math.abs(b) * 0.05;
    T.hipsRZ = b * 0.12;
    T.spineRZ = -b * 0.16;
    T.spineRY = Math.sin(t * 3.5) * 0.4;
    T.headRZ = b * 0.15;
    T.thL = -0.15 - Math.max(0, b) * 0.45; T.knL = 0.25 + Math.max(0, b) * 0.7;
    T.thR = -0.15 - Math.max(0, -b) * 0.45; T.knR = 0.25 + Math.max(0, -b) * 0.7;
    T.arLZ = -(2.0 + c * 0.35); T.arRZ = 2.0 - c * 0.35;
    T.arLX = -0.2; T.arRX = -0.2;
    T.elL = -0.5 - b * 0.3; T.elR = -0.5 + b * 0.3;
    smile = true;
    rate = 18;
  } else if (s.emote === "assis") {
    const br = Math.sin(t * 1.8);
    T.hipsY = 0.14;
    T.thL = -1.62; T.thR = -1.62; T.thLZ = -0.12; T.thRZ = 0.12;
    T.knL = 0.12; T.knR = 0.12;
    T.arLX = -0.55; T.arRX = -0.55; T.arLZ = -0.15; T.arRZ = 0.15;
    T.elL = -0.6; T.elR = -0.6;
    T.spineRX = 0.02 + br * 0.012;
    T.headRY = Math.sin(t * 0.5) * 0.25;
    rate = 8;
  } else if (s.emote === "joie") {
    const b = Math.abs(Math.sin(t * 8));
    T.hipsY = HIP_Y - 0.04 + b * 0.09;
    T.arLZ = -2.75; T.arRZ = 2.75; T.arLX = 0; T.arRX = 0;
    T.elL = -0.15 - b * 0.3; T.elR = -0.15 - b * 0.3;
    T.thL = -0.1 * b; T.thR = -0.1 * b; T.knL = 0.2 + b * 0.3; T.knR = 0.2 + b * 0.3;
    T.headRX = -0.25;
    T.spineRX = -0.05;
    smile = true;
    rate = 16;
  } else {
    // Repos : respiration et petits mouvements
    const br = Math.sin(t * 1.8);
    T.spineRX = 0.03 + br * 0.015;
    T.arLX = 0.04 + br * 0.03; T.arRX = 0.04 + br * 0.03;
    T.arLZ = -0.1 - br * 0.02; T.arRZ = 0.1 + br * 0.02;
    T.headRY = Math.sin(t * 0.5) * 0.18;
    T.headRX = Math.sin(t * 0.37) * 0.04;
    T.hipsRZ = Math.sin(t * 0.7) * 0.02;
    T.spineRZ = -T.hipsRZ * 0.8;
    T.hipsY = HIP_Y + br * 0.004;
    rate = 10;
  }

  // Transition en douceur vers la pose cible
  const k = 1 - Math.exp(-dt * rate);
  for (const key of JOINTS) C[key] += (T[key] - C[key]) * k;

  j.hips.position.y = C.hipsY;
  j.hips.rotation.x = C.hipsRX;
  j.hips.rotation.z = C.hipsRZ;
  j.spine.rotation.set(C.spineRX, C.spineRY, C.spineRZ);
  j.head.rotation.set(C.headRX, C.headRY, C.headRZ);
  j.thigh[0].rotation.set(C.thL, 0, C.thLZ);
  j.thigh[1].rotation.set(C.thR, 0, C.thRZ);
  j.knee[0].rotation.x = C.knL;
  j.knee[1].rotation.x = C.knR;
  j.arm[0].rotation.set(C.arLX, 0, C.arLZ);
  j.arm[1].rotation.set(C.arRX, 0, C.arRZ);
  j.elbow[0].rotation.set(C.elL, 0, C.elLZ);
  j.elbow[1].rotation.set(C.elR, 0, C.elRZ);

  // Clignement des yeux et sourire
  ch.nextBlink -= dt;
  if (ch.nextBlink <= 0) { ch.blinkT = 0.13; ch.nextBlink = 2.2 + Math.random() * 3.5; }
  const open = ch.blinkT > 0 ? 0.1 : 1;
  if (ch.blinkT > 0) ch.blinkT -= dt;
  for (const e of ch.eyes) e.scale.y = open;
  ch.mouth.scale.set(smile ? 1.35 : 1, smile ? 2 : 1, 1);
}

// ---------- Apparence du joueur ----------
function defaultLook() {
  const o = OUTFITS[0];
  return { skin: SKIN_TONES[1], hairStyle: 0, hairColor: HAIR_COLORS[1], outfit: 0, top: o.top, bottom: o.bottom, acc: 0 };
}
function loadLook() {
  try {
    const l = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (l && typeof l.skin === "string" && OUTFITS[l.outfit]) return Object.assign(defaultLook(), l);
  } catch (e) { /* pas de sauvegarde */ }
  return defaultLook();
}
function saveLook() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(look)); } catch (e) { /* ignoré */ }
}

const look = loadLook();
const playerChar = buildCharacter();
playerChar.blob.visible = false;
applyLook(playerChar, look);
playerChar.root.traverse((o) => { if (o.isMesh && o !== playerChar.blob) o.castShadow = true; });
scene.add(playerChar.root);

const P = { x: spawn.x, z: spawn.z, y: 0, vy: 0, heading: Math.PI, radius: 0.55, emote: null, speed: 0 };
playerChar.root.position.set(P.x, 0, P.z);
playerChar.root.rotation.y = P.heading;

// ---------- Passants (PNJ) ----------
const npcs = [];
function randomLook() {
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const outfit = Math.floor(rng() * OUTFITS.length);
  const o = OUTFITS[outfit];
  const tint = new THREE.Color().setHSL(rng(), 0.45, 0.45);
  return {
    skin: pick(SKIN_TONES), hairStyle: Math.floor(rng() * HAIR_STYLES.length), hairColor: pick(HAIR_COLORS),
    outfit, top: rng() < 0.5 ? o.top : "#" + tint.getHexString(), bottom: o.bottom,
    acc: rng() < 0.3 ? 1 + Math.floor(rng() * (ACCESSORIES.length - 1)) : 0
  };
}
for (let i = 0; i < 10; i++) {
  const ch = buildCharacter();
  applyLook(ch, randomLook());
  scene.add(ch.root);
  const axis = rng() < 0.5 ? "x" : "z";
  const lane = ROADS[Math.floor(rng() * ROADS.length)] + (rng() < 0.5 ? -4.5 : 4.5);
  npcs.push({
    ch, axis, lane,
    pos: (rng() - 0.5) * 200,
    dir: rng() < 0.5 ? 1 : -1,
    speed: 2.6 + rng() * 1.2,
    heading: 0
  });
}

function updateNpcs(dt) {
  for (const n of npcs) {
    const dx = (n.axis === "x" ? n.pos : n.lane) - P.x;
    const dz = (n.axis === "x" ? n.lane : n.pos) - P.z;
    if (Math.hypot(dx, dz) > 110) { n.ch.root.visible = false; continue; }
    n.ch.root.visible = true;
    n.pos += n.dir * n.speed * dt;
    if (n.pos > WORLD - 6) { n.pos = WORLD - 6; n.dir = -1; }
    if (n.pos < -WORLD + 6) { n.pos = -WORLD + 6; n.dir = 1; }
    const x = n.axis === "x" ? n.pos : n.lane;
    const z = n.axis === "x" ? n.lane : n.pos;
    const target = n.axis === "x" ? (n.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (n.dir > 0 ? 0 : Math.PI);
    let d = target - n.heading;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    n.heading += d * Math.min(1, dt * 6);
    n.ch.root.position.set(x, 0, z);
    n.ch.root.rotation.y = n.heading;
    animateChar(n.ch, { speed: n.speed, air: false, vy: 0, emote: null }, dt);
  }
}

// ---------- Collisions ----------
function collides(x, z, y) {
  const r = P.radius;
  for (const b of boxes) {
    if (y > b.h) continue;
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

// =====================================================================
// GARDE-ROBE
// =====================================================================
const wardrobeEl = $("wardrobe");
let wardrobeOpen = false;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function changeLook(patch) {
  Object.assign(look, patch);
  applyLook(playerChar, look);
  saveLook();
}

function buildWardrobe() {
  wardrobeEl.innerHTML = "";
  wardrobeEl.appendChild(el("h3", "", "👕 Garde-robe"));

  const swatches = (title, list, current, onPick) => {
    wardrobeEl.appendChild(el("h4", "", title));
    const row = el("div", "row");
    list.forEach((c) => {
      const b = el("button", "sw" + (c === current ? " sel" : ""));
      b.style.background = c;
      b.title = c;
      b.addEventListener("click", () => { onPick(c); buildWardrobe(); });
      row.appendChild(b);
    });
    wardrobeEl.appendChild(row);
  };
  const options = (title, names, current, onPick) => {
    wardrobeEl.appendChild(el("h4", "", title));
    const row = el("div", "row");
    names.forEach((n, i) => {
      const b = el("button", "opt" + (i === current ? " sel" : ""), n);
      b.addEventListener("click", () => { onPick(i); buildWardrobe(); });
      row.appendChild(b);
    });
    wardrobeEl.appendChild(row);
  };

  swatches("Peau", SKIN_TONES, look.skin, (c) => changeLook({ skin: c }));
  options("Coiffure", HAIR_STYLES, look.hairStyle, (i) => changeLook({ hairStyle: i }));
  swatches("Couleur des cheveux", HAIR_COLORS, look.hairColor, (c) => changeLook({ hairColor: c }));
  options("Tenue", OUTFITS.map((o) => o.name), look.outfit, (i) => {
    changeLook({ outfit: i, top: OUTFITS[i].top, bottom: OUTFITS[i].bottom });
  });

  wardrobeEl.appendChild(el("h4", "", "Couleurs de la tenue"));
  const colorLine = (label, key) => {
    const line = el("div", "colorline");
    line.appendChild(el("span", "", label));
    const inp = document.createElement("input");
    inp.type = "color";
    inp.value = look[key];
    inp.addEventListener("input", () => changeLook({ [key]: inp.value }));
    line.appendChild(inp);
    wardrobeEl.appendChild(line);
  };
  colorLine("Haut", "top");
  colorLine("Bas", "bottom");

  options("Accessoire", ACCESSORIES, look.acc, (i) => changeLook({ acc: i }));

  const close = el("button", "close", "✔ Terminer");
  close.addEventListener("click", () => setWardrobe(false));
  wardrobeEl.appendChild(close);
}

function setWardrobe(open) {
  wardrobeOpen = open;
  wardrobeEl.classList.toggle("hidden", !open);
  if (open) {
    buildWardrobe();
    if (document.exitPointerLock) document.exitPointerLock();
  }
}
$("btn-wardrobe").addEventListener("click", () => setWardrobe(!wardrobeOpen));
// Empêche le clic sur la garde-robe de bouger la caméra
wardrobeEl.addEventListener("mousedown", (e) => e.stopPropagation());

// =====================================================================
// COMMANDES
// =====================================================================
const keys = {};
let jumpQueued = false;

function toggleEmote(name) {
  if (P.y > 0.01) return;
  P.emote = P.emote === name ? null : name;
}

window.addEventListener("keydown", (e) => {
  if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
  if (e.repeat) { keys[e.code] = true; return; }
  keys[e.code] = true;
  if (e.code === "KeyC") setWardrobe(!wardrobeOpen);
  else if (e.code === "Escape" && wardrobeOpen) setWardrobe(false);
  else if (e.code === "Space") jumpQueued = true;
  else if (e.code === "Digit1" || e.code === "Numpad1") toggleEmote("salut");
  else if (e.code === "Digit2" || e.code === "Numpad2") toggleEmote("danse");
  else if (e.code === "Digit3" || e.code === "Numpad3") toggleEmote("assis");
  else if (e.code === "Digit4" || e.code === "Numpad4") toggleEmote("joie");
});
window.addEventListener("keyup", (e) => { keys[e.code] = false; });
window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; });

document.querySelectorAll("[data-emote]").forEach((b) => {
  b.addEventListener("click", () => toggleEmote(b.dataset.emote));
});
$("btn-jump").addEventListener("click", () => { jumpQueued = true; });

let yaw = Math.PI, pitch = 0.35;
const camDist = 7;
let dragging = false;

canvas.addEventListener("click", () => {
  if (!wardrobeOpen && canvas.requestPointerLock && !("ontouchstart" in window)) canvas.requestPointerLock();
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
let hours = 9;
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
  const mn = Math.floor((hours % 1) * 60);
  return "🕘 Jour " + dayCount + " — " + String(hh).padStart(2, "0") + ":" + String(mn).padStart(2, "0");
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

const WALK_SPEED = 4, RUN_SPEED = 8, JUMP_SPEED = 7.2, GRAVITY = 22;
const clock = new THREE.Clock();
const promptEl = $("prompt");
const timeEl = $("hud-time");
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
let camReady = false;

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);

  // Temps : 1 seconde réelle = 2 minutes de jeu
  hours += (dt * 2) / 60;
  if (hours >= 24) { hours -= 24; dayCount++; }

  // Direction demandée (bloquée quand la garde-robe est ouverte)
  let ix = 0, iz = 0, running = false;
  if (!wardrobeOpen) {
    ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    iz = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
    running = !!(keys.ShiftLeft || keys.ShiftRight);
    if (joyId !== null) {
      ix = joyVec.x; iz = -joyVec.y;
      running = Math.hypot(joyVec.x, joyVec.y) > 0.9;
    }
  }
  const mag = Math.hypot(ix, iz);
  const moving = mag > 0.1;

  const fx = Math.sin(yaw), fz = Math.cos(yaw);   // direction de la caméra
  const rx = -Math.cos(yaw), rz = Math.sin(yaw);  // droite de la caméra

  // Saut
  const grounded = P.y <= 0.001 && P.vy <= 0;
  if (jumpQueued && grounded && !wardrobeOpen) { P.vy = JUMP_SPEED; P.emote = null; }
  jumpQueued = false;
  P.vy -= GRAVITY * dt;
  P.y += P.vy * dt;
  if (P.y <= 0) { P.y = 0; P.vy = 0; }
  const inAir = P.y > 0.001;

  // Bouger annule le geste en cours
  if (moving && P.emote) P.emote = null;

  P.speed = 0;
  if (moving) {
    if (mag > 1) { ix /= mag; iz /= mag; }
    const dx = fx * iz + rx * ix, dz = fz * iz + rz * ix;
    const speed = (running ? RUN_SPEED : WALK_SPEED) * Math.min(1, mag);
    const nx = P.x + dx * speed * dt;
    if (!collides(nx, P.z, P.y)) P.x = nx;
    const nz = P.z + dz * speed * dt;
    if (!collides(P.x, nz, P.y)) P.z = nz;
    P.x = clamp(P.x, -WORLD + 3, WORLD - 3);
    P.z = clamp(P.z, -WORLD + 3, WORLD - 3);
    P.speed = speed;

    const target = Math.atan2(dx, dz);
    P.heading += angleDiff(P.heading, target) * Math.min(1, dt * 12);
  } else if (wardrobeOpen) {
    // Dans la garde-robe, le personnage se tourne vers la caméra
    P.heading += angleDiff(P.heading, yaw + Math.PI) * Math.min(1, dt * 5);
  }

  playerChar.root.position.set(P.x, P.y, P.z);
  playerChar.root.rotation.y = P.heading;
  animateChar(playerChar, { speed: P.speed, air: inAir, vy: P.vy, emote: P.emote }, dt);

  updateNpcs(dt);

  // Caméra
  const sitting = P.emote === "assis";
  let tx = P.x, ty = P.y + (sitting ? 0.9 : 1.7), tz = P.z;
  let dist = camDist, pit = pitch;
  if (wardrobeOpen) { ty = P.y + (sitting ? 0.6 : 1.0); dist = 3.3; pit = 0.08; }
  let d = dist, cx, cy, cz;
  do {
    cx = tx - fx * Math.cos(pit) * d;
    cy = ty + Math.sin(pit) * d;
    cz = tz - fz * Math.cos(pit) * d;
    d -= 0.5;
  } while (d > 1.5 && insideBuilding(cx, cy, cz));
  cy = Math.max(cy, 0.6);
  const lookY = ty + (wardrobeOpen ? 0 : 0.2);
  if (!camReady) {
    camPos.set(cx, cy, cz); camLook.set(tx, lookY, tz); camReady = true;
  } else {
    const kc = 1 - Math.exp(-dt * (wardrobeOpen ? 5 : 14));
    camPos.x += (cx - camPos.x) * kc; camPos.y += (cy - camPos.y) * kc; camPos.z += (cz - camPos.z) * kc;
    camLook.x += (tx - camLook.x) * kc; camLook.y += (lookY - camLook.y) * kc; camLook.z += (tz - camLook.z) * kc;
  }
  camera.position.copy(camPos);
  camera.lookAt(camLook);

  // Lieux proches
  let near = null;
  if (!wardrobeOpen) {
    for (const pl of places) {
      if (Math.hypot(pl.x - P.x, pl.z - P.z) < 4.5) { near = pl; break; }
    }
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
