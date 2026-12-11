// ===== MONA - Simulation de vie (version 0.2) =====
// Maison vue du dessus, personnage qui marche, menus d'actions, jour/nuit, boutique.

const TILE = 40, COLS = 20, ROWS = 12;
const SAVE_KEY = "mona-save-v2";
const SPEEDS = [0, 8, 24, 72];            // minutes de jeu par seconde réelle
const WALK = [0, 150, 270, 450];          // pixels par seconde

// ---------- Besoins ----------
const NEEDS = {
  faim:    { nom: "Faim",    emoji: "🍽️", decay: 0.10 },
  energie: { nom: "Énergie", emoji: "⚡",  decay: 0.07 },
  hygiene: { nom: "Hygiène", emoji: "🚿", decay: 0.06 },
  vessie:  { nom: "Vessie",  emoji: "🚽", decay: 0.14 },
  loisirs: { nom: "Loisirs", emoji: "🎮", decay: 0.08 }
};
const NEED_KEYS = Object.keys(NEEDS);

// ---------- Objets cliquables de la maison ----------
// x,y,w,h en cases ; use = case où le personnage se place ; seat = position (pixels) pendant l'action
const OBJETS = {
  lit: {
    nom: "Lit", emoji: "🛏️", color: "#8fb3e0", x: 1, y: 1, w: 3, h: 2,
    use: [4, 1], seat: [100, 80], upg: "Matelas confort",
    actions: [
      { id: "dormir", label: "Dormir", emoji: "💤", min: 480, fx: { energie: 150 }, until: "energie", sleep: true },
      { id: "sieste", label: "Faire une sieste", emoji: "😴", min: 120, fx: { energie: 40 }, sleep: true }
    ]
  },
  ordi: {
    nom: "Bureau", emoji: "💻", color: "#b9a37e", x: 7, y: 1, w: 2, h: 1,
    use: [7, 2], upg: "PC performant (salaire +40%)",
    actions: [
      { id: "travailler", label: "Travailler (4h)", emoji: "💼", min: 240, fx: { energie: -25, loisirs: -15 }, income: 60 },
      { id: "jouer", label: "Jouer en ligne", emoji: "🎮", min: 60, fx: { loisirs: 35 } }
    ]
  },
  frigo: {
    nom: "Cuisine", emoji: "🍳", color: "#d5dbe3", x: 11, y: 1, w: 4, h: 1,
    use: [12, 2], upg: "Cuisine équipée",
    actions: [
      { id: "cuisiner", label: "Cuisiner un repas (6 $)", emoji: "🍝", min: 45, fx: { faim: 55 }, cost: 6, until: "faim" },
      { id: "grignoter", label: "Grignoter (2 $)", emoji: "🍎", min: 10, fx: { faim: 15 }, cost: 2 }
    ]
  },
  douche: {
    nom: "Douche", emoji: "🚿", color: "#9fd3e6", x: 1, y: 7, w: 2, h: 2,
    use: [3, 7], seat: [80, 320], upg: "Douche de luxe",
    actions: [
      { id: "douche", label: "Prendre une douche", emoji: "🚿", min: 20, fx: { hygiene: 100 }, until: "hygiene" }
    ]
  },
  toilette: {
    nom: "Toilettes", emoji: "🚽", color: "#f0f0f0", x: 9, y: 7, w: 1, h: 1,
    use: [8, 7], seat: [380, 300],
    actions: [
      { id: "wc", label: "Aller aux toilettes", emoji: "🚽", min: 10, fx: { vessie: 100 }, until: "vessie" }
    ]
  },
  canape: {
    nom: "Canapé", emoji: "🛋️", color: "#c2705a", x: 12, y: 8, w: 3, h: 1,
    use: [13, 9], seat: [540, 340], upg: "Home cinéma",
    actions: [
      { id: "tele", label: "Regarder la télé", emoji: "📺", min: 90, fx: { loisirs: 40 } },
      { id: "repos", label: "Se détendre", emoji: "😌", min: 30, fx: { energie: 10, loisirs: 5 } }
    ]
  }
};
const OBJ_KEYS = Object.keys(OBJETS);
const UPG_KEYS = OBJ_KEYS.filter((k) => OBJETS[k].upg);
const UPG_COST = [0, 0, 100, 250];        // coût pour passer au niveau 2, puis 3

// Décor fixe (non cliquable)
const DECOR_FIXE = [
  { emoji: "📺", color: "#2d3748", x: 12, y: 10, w: 3, h: 1 },
  { emoji: "🚰", color: "#bfe3ee", x: 6, y: 7, w: 2, h: 1 },
  { emoji: "🍽️", color: "#a67c52", x: 15, y: 3, w: 2, h: 2 }
];

// Décor à acheter
const DECOR_SHOP = [
  { id: "plante",  nom: "Plante",  emoji: "🪴", cost: 30, x: 18, y: 7, w: 1, h: 1, bloque: true,  color: "#9ae6b4" },
  { id: "tableau", nom: "Tableau", emoji: "🖼️", cost: 45, x: 5,  y: 0, w: 1, h: 1, bloque: false, mur: true },
  { id: "tapis",   nom: "Tapis",   emoji: "🟥", cost: 60, x: 15, y: 9, w: 3, h: 2, bloque: false, tapis: true, color: "#b83280" }
];

// ---------- Carte ----------
function isWallTile(x, y) {
  if (x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1) return true;
  if (x === 10 && !(y === 3 || y === 4 || y === 8 || y === 9)) return true;
  if (y === 6 && !(x === 4 || x === 5 || x === 14 || x === 15)) return true;
  return false;
}
function roomOf(x, y) {
  if (x === 10 || y === 6) return "porte";
  if (x < 10) return y < 6 ? "chambre" : "sdb";
  return y < 6 ? "cuisine" : "salon";
}
const ROOM_COLORS = {
  chambre: ["#ead9c3", "#e4d1b8"],
  cuisine: ["#f4efe6", "#e8e1d3"],
  sdb:     ["#d4ebf1", "#c6e1e9"],
  salon:   ["#dcc5a3", "#d3baa0"],
  porte:   ["#d8c9b4", "#d8c9b4"]
};

let blocked = [];
function rebuildBlocked() {
  blocked = [];
  for (let y = 0; y < ROWS; y++) {
    blocked[y] = [];
    for (let x = 0; x < COLS; x++) blocked[y][x] = isWallTile(x, y);
  }
  const block = (o) => {
    for (let yy = o.y; yy < o.y + o.h; yy++)
      for (let xx = o.x; xx < o.x + o.w; xx++) blocked[yy][xx] = true;
  };
  OBJ_KEYS.forEach((k) => block(OBJETS[k]));
  DECOR_FIXE.forEach(block);
  if (state) DECOR_SHOP.forEach((d) => { if (d.bloque && state.decor.includes(d.id)) block(d); });
}

// Recherche de chemin (BFS) entre deux cases
function findPath(sx, sy, gx, gy) {
  if (sx === gx && sy === gy) return [];
  const prev = {};
  const key = (x, y) => x + "," + y;
  const queue = [[sx, sy]];
  prev[key(sx, sy)] = null;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (queue.length) {
    const [cx, cy] = queue.shift();
    if (cx === gx && cy === gy) break;
    for (const [dx, dy] of dirs) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      if (blocked[ny][nx]) continue;
      if (key(nx, ny) in prev) continue;
      prev[key(nx, ny)] = [cx, cy];
      queue.push([nx, ny]);
    }
  }
  if (!(key(gx, gy) in prev)) return null;
  const path = [];
  let cur = [gx, gy];
  while (cur && !(cur[0] === sx && cur[1] === sy)) {
    path.unshift([cur[0] * TILE + TILE / 2, cur[1] * TILE + TILE / 2]);
    cur = prev[key(cur[0], cur[1])];
  }
  return path;
}

// ---------- État du jeu ----------
let state = null;
let activity = null;   // { key, action, doneMin }
let pending = null;    // { key, action } : action à lancer à l'arrivée
let path = [];
let speed = 1;
let acc = 0;
let lastSave = 0;
let walkPhase = 0;

const $ = (id) => document.getElementById(id);
const clamp = (v) => Math.max(0, Math.min(100, v));

function newState(name, look) {
  return {
    name, look,
    money: 100,
    t: 8 * 60,                                   // minutes depuis le jour 1 à 00h00
    needs: { faim: 80, energie: 85, hygiene: 80, vessie: 80, loisirs: 70 },
    levels: { lit: 1, ordi: 1, frigo: 1, douche: 1, canape: 1 },
    decor: [],
    x: 5 * TILE + TILE / 2, y: 3 * TILE + TILE / 2
  };
}

function save() {
  if (!state) return;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) {}
}
function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (!s || !s.needs || !s.look) return null;
    s.levels = Object.assign({ lit: 1, ordi: 1, frigo: 1, douche: 1, canape: 1 }, s.levels);
    s.decor = s.decor || [];
    return s;
  } catch (e) { return null; }
}

function toast(text) { $("msg").textContent = text; }

function mult(key) { return 1 + 0.4 * ((state.levels[key] || 1) - 1); }
function mood() {
  return NEED_KEYS.reduce((s, k) => s + state.needs[k], 0) / NEED_KEYS.length;
}

// ---------- Commandes et actions ----------
function tileOf(px) { return Math.max(0, Math.floor(px / TILE)); }

function commandAction(key, action) {
  const obj = OBJETS[key];
  if (action.cost && state.money < action.cost) { toast("Pas assez d'argent."); return; }
  const p = findPath(tileOf(state.x), tileOf(state.y), obj.use[0], obj.use[1]);
  if (!p) { toast("Impossible d'aller là-bas."); return; }
  activity = null;
  path = p;
  pending = { key, action };
  toast("Direction : " + obj.nom + "…");
}

function commandWalk(gx, gy) {
  const p = findPath(tileOf(state.x), tileOf(state.y), gx, gy);
  if (!p) return;
  activity = null;
  pending = null;
  path = p;
}

function startActivity() {
  const { key, action } = pending;
  pending = null;
  if (action.cost) {
    if (state.money < action.cost) { toast("Pas assez d'argent."); return; }
    state.money -= action.cost;
  }
  activity = { key, action, doneMin: 0 };
  toast(action.emoji + " " + action.label + "…");
}

function finishActivity(early) {
  if (!activity) return;
  toast("✔ Terminé : " + activity.action.label);
  activity = null;
  save();
}

// ---------- Simulation (une minute de jeu) ----------
function stepMinute() {
  state.t++;
  const sleeping = activity && activity.action.sleep;
  NEED_KEYS.forEach((k) => {
    state.needs[k] = clamp(state.needs[k] - NEEDS[k].decay * (sleeping ? 0.4 : 1));
  });

  if (activity) {
    const a = activity.action;
    const m = mult(activity.key);
    if (a.fx) {
      for (const k in a.fx) {
        const total = a.fx[k] * (a.fx[k] > 0 ? m : 1);
        state.needs[k] = clamp(state.needs[k] + total / a.min);
      }
    }
    if (a.income) state.money += (a.income * m) / a.min;
    activity.doneMin++;
    if (activity.doneMin >= a.min || (a.until && state.needs[a.until] >= 99.5)) {
      finishActivity();
    }
  }

  // Épuisement : le personnage va dormir
  const busySleeping = (activity && activity.action.sleep) ||
                       (pending && pending.action.sleep);
  if (state.needs.energie <= 0.5 && !busySleeping) {
    toast("😴 Épuisé ! Direction le lit.");
    commandAction("lit", OBJETS.lit.actions[0]);
  }
}

// ---------- Dessin ----------
const canvas = $("canvas");
const ctx = canvas.getContext("2d");
const EMOJI_FONT = "'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif";

function rr(c, x, y, w, h, r) {
  c.beginPath();
  if (c.roundRect) c.roundRect(x, y, w, h, r);
  else c.rect(x, y, w, h);
}

function drawPerson(c, x, y, look, bob, sleeping) {
  c.save();
  c.translate(x, y);
  c.fillStyle = "rgba(0,0,0,0.2)";
  c.beginPath(); c.ellipse(0, 17, 11, 4, 0, 0, Math.PI * 2); c.fill();
  if (sleeping) {
    c.fillStyle = look.skin; c.beginPath(); c.arc(-14, -2, 8, 0, Math.PI * 2); c.fill();
    c.fillStyle = look.hair; c.beginPath(); c.arc(-14, -4, 8, Math.PI, Math.PI * 2); c.fill();
    c.fillStyle = look.shirt; rr(c, -6, -8, 30, 16, 5); c.fill();
    c.restore();
    return;
  }
  c.fillStyle = "#2d3748";
  c.fillRect(-6, 8 + bob, 5, 9);
  c.fillRect(1, 8 - bob, 5, 9);
  c.fillStyle = look.shirt;
  rr(c, -8, -6, 16, 16, 4); c.fill();
  c.fillRect(-11, -4, 3, 10);
  c.fillRect(8, -4, 3, 10);
  c.fillStyle = look.skin;
  c.beginPath(); c.arc(0, -14, 9, 0, Math.PI * 2); c.fill();
  c.fillStyle = look.hair;
  c.beginPath(); c.arc(0, -16, 9, Math.PI, Math.PI * 2); c.fill();
  c.fillStyle = "#222";
  c.beginPath(); c.arc(-3, -13, 1.5, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(3, -13, 1.5, 0, Math.PI * 2); c.fill();
  c.restore();
}

function nightFactor(h) {
  if (h >= 22 || h < 5) return 1;
  if (h >= 20) return (h - 20) / 2;
  if (h < 7) return (7 - h) / 2;
  return 0;
}

function drawBox(o, level) {
  ctx.fillStyle = o.color;
  rr(ctx, o.x * TILE + 2, o.y * TILE + 2, o.w * TILE - 4, o.h * TILE - 4, 6);
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.25)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const size = Math.min(40, Math.min(o.w, o.h) * TILE * 0.7);
  ctx.font = size + "px " + EMOJI_FONT;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#000";
  ctx.fillText(o.emoji, (o.x + o.w / 2) * TILE, (o.y + o.h / 2) * TILE + 2);
  if (level > 1) {
    ctx.font = "12px sans-serif";
    ctx.fillStyle = "#b7791f";
    ctx.textAlign = "left";
    ctx.fillText("★".repeat(level - 1), o.x * TILE + 6, o.y * TILE + 10);
  }
}

function draw() {
  // Sol et murs
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (isWallTile(x, y)) {
        ctx.fillStyle = "#5a4a42";
        ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
        ctx.fillStyle = "#7b6a60";
        ctx.fillRect(x * TILE, y * TILE, TILE, 5);
      } else {
        const cols = ROOM_COLORS[roomOf(x, y)];
        ctx.fillStyle = cols[(x + y) % 2];
        ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
      }
    }
  }

  // Tapis (sous les objets)
  DECOR_SHOP.forEach((d) => {
    if (d.tapis && state.decor.includes(d.id)) {
      ctx.fillStyle = d.color;
      rr(ctx, d.x * TILE + 4, d.y * TILE + 4, d.w * TILE - 8, d.h * TILE - 8, 10);
      ctx.fill();
    }
  });

  DECOR_FIXE.forEach((d) => drawBox(d, 1));
  OBJ_KEYS.forEach((k) => drawBox(OBJETS[k], state.levels[k] || 1));
  DECOR_SHOP.forEach((d) => {
    if (!state.decor.includes(d.id) || d.tapis) return;
    if (d.mur) {
      ctx.font = "28px " + EMOJI_FONT;
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#000";
      ctx.fillText(d.emoji, (d.x + 0.5) * TILE, (d.y + 0.5) * TILE);
    } else drawBox(d, 1);
  });

  // Personnage
  const sleeping = activity && activity.action.sleep;
  let px = state.x, py = state.y;
  if (activity && OBJETS[activity.key].seat) {
    px = OBJETS[activity.key].seat[0];
    py = OBJETS[activity.key].seat[1];
  }
  const walking = path.length > 0;
  const bob = walking ? Math.round(Math.sin(walkPhase) * 3) : 0;
  drawPerson(ctx, px, py, state.look, bob, sleeping);

  // Bulle au-dessus de la tête
  let bubble = "🙂";
  if (activity) bubble = activity.action.emoji;
  else {
    let lowest = null;
    NEED_KEYS.forEach((k) => {
      if (state.needs[k] < 25 && (!lowest || state.needs[k] < state.needs[lowest])) lowest = k;
    });
    if (lowest) bubble = NEEDS[lowest].emoji;
    else if (mood() < 40) bubble = "😞";
  }
  const by = py - 44;
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = "rgba(0,0,0,0.3)";
  ctx.lineWidth = 1;
  rr(ctx, px - 16, by - 14, 32, 28, 8);
  ctx.fill(); ctx.stroke();
  ctx.font = "18px " + EMOJI_FONT;
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillStyle = "#000";
  ctx.fillText(bubble, px, by + 1);

  // Jour / nuit
  const h = (state.t % 1440) / 60;
  const n = nightFactor(h);
  if (n > 0) {
    ctx.fillStyle = "rgba(10,20,70," + (0.5 * n).toFixed(3) + ")";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
}

// ---------- Interface ----------
const needsBox = $("needs");
const needBars = {};
function buildNeedsUI() {
  needsBox.innerHTML = "";
  NEED_KEYS.concat(["humeur"]).forEach((k) => {
    const row = document.createElement("div");
    row.className = "need";
    const label = document.createElement("span");
    label.textContent = k === "humeur" ? "😊 Humeur" : NEEDS[k].emoji + " " + NEEDS[k].nom;
    const bar = document.createElement("div");
    bar.className = "bar";
    const fill = document.createElement("div");
    bar.appendChild(fill);
    row.appendChild(label);
    row.appendChild(bar);
    needsBox.appendChild(row);
    needBars[k] = fill;
  });
}

function updateUI() {
  const day = Math.floor(state.t / 1440) + 1;
  const hh = Math.floor((state.t % 1440) / 60);
  const mm = Math.floor(state.t % 60);
  $("who").textContent = state.name;
  $("clock").textContent = "Jour " + day + " — " + String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
  $("money").textContent = Math.floor(state.money) + " $";
  const setBar = (k, v) => {
    needBars[k].style.width = v + "%";
    needBars[k].style.background = v < 25 ? "#e53e3e" : v < 50 ? "#dd9b1c" : "#38a169";
  };
  NEED_KEYS.forEach((k) => setBar(k, state.needs[k]));
  setBar("humeur", mood());
  document.querySelectorAll(".speed button").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.speed) === speed);
  });
}

function mkBtn(text, disabled, onClick) {
  const b = document.createElement("button");
  b.textContent = text;
  b.disabled = !!disabled;
  b.addEventListener("click", onClick);
  return b;
}

// Menu d'actions au clic sur un objet
const menu = $("menu");
function showMenu(key, cssX, cssY) {
  const obj = OBJETS[key];
  menu.innerHTML = "";
  const title = document.createElement("div");
  title.className = "title";
  title.textContent = obj.emoji + " " + obj.nom;
  menu.appendChild(title);
  obj.actions.forEach((a) => {
    const hrs = a.min >= 60 ? (a.min / 60) + " h" : a.min + " min";
    const btn = mkBtn(a.emoji + " " + a.label + " (" + hrs + ")", a.cost && state.money < a.cost, () => {
      hideMenu();
      commandAction(key, a);
    });
    menu.appendChild(btn);
  });
  menu.classList.remove("hidden");
  const rect = canvas.getBoundingClientRect();
  const left = Math.max(4, Math.min(cssX, rect.width - menu.offsetWidth - 4));
  const top = Math.max(4, Math.min(cssY, rect.height - menu.offsetHeight - 4));
  menu.style.left = left + "px";
  menu.style.top = top + "px";
}
function hideMenu() { menu.classList.add("hidden"); }

// Boutique
function renderShop() {
  const box = $("shop");
  box.innerHTML = "<h3>🛒 Boutique</h3>";
  const t1 = document.createElement("div");
  t1.className = "shop-title";
  t1.textContent = "Améliorations";
  box.appendChild(t1);
  UPG_KEYS.forEach((k) => {
    const o = OBJETS[k];
    const lv = state.levels[k];
    const row = document.createElement("div");
    row.className = "shop-row";
    const label = document.createElement("span");
    label.textContent = o.emoji + " " + o.upg + " — niveau " + lv + "/3";
    row.appendChild(label);
    if (lv >= 3) row.appendChild(mkBtn("Niveau max", true, () => {}));
    else {
      const cost = UPG_COST[lv + 1];
      row.appendChild(mkBtn("Améliorer (" + cost + " $)", state.money < cost, () => {
        if (state.money < cost) return;
        state.money -= cost;
        state.levels[k]++;
        toast("✨ " + o.upg + " : niveau " + state.levels[k]);
        save(); renderShop();
      }));
    }
    box.appendChild(row);
  });
  const t2 = document.createElement("div");
  t2.className = "shop-title";
  t2.textContent = "Décoration";
  box.appendChild(t2);
  DECOR_SHOP.forEach((d) => {
    const row = document.createElement("div");
    row.className = "shop-row";
    const label = document.createElement("span");
    label.textContent = d.emoji + " " + d.nom;
    row.appendChild(label);
    if (state.decor.includes(d.id)) row.appendChild(mkBtn("Acheté", true, () => {}));
    else row.appendChild(mkBtn("Acheter (" + d.cost + " $)", state.money < d.cost, () => {
      if (state.money < d.cost) return;
      state.money -= d.cost;
      state.decor.push(d.id);
      rebuildBlocked();
      toast("🛍️ Tu as acheté : " + d.nom);
      save(); renderShop();
    }));
    box.appendChild(row);
  });
}

// ---------- Clics sur la scène ----------
canvas.addEventListener("click", (e) => {
  if (!state) return;
  const rect = canvas.getBoundingClientRect();
  const cssX = e.clientX - rect.left, cssY = e.clientY - rect.top;
  const px = cssX * (canvas.width / rect.width);
  const py = cssY * (canvas.height / rect.height);
  const wasOpen = !menu.classList.contains("hidden");
  hideMenu();
  const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
  for (const k of OBJ_KEYS) {
    const o = OBJETS[k];
    if (tx >= o.x && tx < o.x + o.w && ty >= o.y && ty < o.y + o.h) {
      showMenu(k, cssX, cssY);
      return;
    }
  }
  if (wasOpen) return;
  if (tx >= 0 && ty >= 0 && tx < COLS && ty < ROWS && !blocked[ty][tx]) commandWalk(tx, ty);
});

document.querySelectorAll(".speed button").forEach((b) => {
  b.addEventListener("click", () => { speed = Number(b.dataset.speed); });
});
$("shop-btn").addEventListener("click", () => {
  const shop = $("shop");
  shop.classList.toggle("hidden");
  if (!shop.classList.contains("hidden")) renderShop();
});

// ---------- Boucle principale ----------
let lastTime = 0;
function loop(now) {
  requestAnimationFrame(loop);
  if (!state) { lastTime = now; return; }
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;

  // Temps de jeu
  acc += dt * SPEEDS[speed];
  while (acc >= 1) { stepMinute(); acc -= 1; }

  // Déplacement
  if (speed > 0 && path.length > 0) {
    let step = WALK[speed] * dt;
    walkPhase += dt * 12 * speed;
    while (step > 0 && path.length > 0) {
      const [tx, ty] = path[0];
      const dx = tx - state.x, dy = ty - state.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= step) {
        state.x = tx; state.y = ty;
        path.shift();
        step -= dist;
      } else {
        state.x += (dx / dist) * step;
        state.y += (dy / dist) * step;
        step = 0;
      }
    }
  }
  if (path.length === 0 && pending) startActivity();

  if (now - lastSave > 5000) { save(); lastSave = now; }
  updateUI();
  draw();
}

// ---------- Écrans ----------
function currentLook() {
  return { skin: $("skin-input").value, hair: $("hair-input").value, shirt: $("shirt-input").value };
}
function drawPreview() {
  const pc = $("preview").getContext("2d");
  pc.clearRect(0, 0, 110, 130);
  pc.save();
  pc.scale(2.4, 2.4);
  drawPerson(pc, 23, 36, currentLook(), 0, false);
  pc.restore();
}
["skin-input", "hair-input", "shirt-input"].forEach((id) => $(id).addEventListener("input", drawPreview));

function enterGame() {
  activity = null; pending = null; path = []; acc = 0;
  rebuildBlocked();
  buildNeedsUI();
  $("start-screen").classList.add("hidden");
  $("game-screen").classList.remove("hidden");
  $("shop").classList.add("hidden");
  toast("Clique sur un objet pour agir, ou sur le sol pour te déplacer.");
}

function showStart() {
  $("game-screen").classList.add("hidden");
  $("start-screen").classList.remove("hidden");
  $("continue-btn").classList.toggle("hidden", !loadSave());
  drawPreview();
}

$("start-btn").addEventListener("click", () => {
  const name = $("name-input").value.trim() || "Alex";
  state = newState(name, currentLook());
  save();
  enterGame();
});
$("continue-btn").addEventListener("click", () => {
  const s = loadSave();
  if (!s) return;
  state = s;
  enterGame();
});
$("reset-btn").addEventListener("click", () => {
  if (confirm("Effacer ce personnage et recommencer ?")) {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    state = null;
    showStart();
  }
});

showStart();
requestAnimationFrame(loop);
