// ===== MONA - Simulation de vie (version 0.1) =====

const SAVE_KEY = "mona-save-v1";
const NEEDS = ["faim", "energie", "hygiene", "humeur"];

let state = null;

// ---------- Utilitaires ----------
const $ = (id) => document.getElementById(id);
const clamp = (v) => Math.max(0, Math.min(100, v));

function newState(name) {
  return {
    name: name,
    money: 50,
    day: 1,
    hour: 8,
    job: "Chômeur",
    needs: { faim: 80, energie: 80, hygiene: 80, humeur: 80 },
    log: ["Bienvenue dans ta nouvelle vie, " + name + " !"]
  };
}

function save() {
  localStorage.setItem(SAVE_KEY, JSON.stringify(state));
}

function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function addLog(text) {
  state.log.unshift(text);
  state.log = state.log.slice(0, 30);
}

// ---------- Temps ----------
function passTime(hours) {
  for (let i = 0; i < hours; i++) {
    state.hour++;
    if (state.hour >= 24) {
      state.hour = 0;
      state.day++;
    }
    // Les besoins baissent avec le temps
    state.needs.faim = clamp(state.needs.faim - 3);
    state.needs.energie = clamp(state.needs.energie - 2);
    state.needs.hygiene = clamp(state.needs.hygiene - 2);

    // L'humeur dépend des autres besoins
    const low = NEEDS.filter((n) => n !== "humeur" && state.needs[n] < 20).length;
    state.needs.humeur = clamp(state.needs.humeur - 1 - low * 2);
  }
}

// ---------- Actions ----------
const ACTIONS = {
  manger() {
    if (state.money < 5) return addLog("Pas assez d'argent pour manger.");
    state.money -= 5;
    state.needs.faim = clamp(state.needs.faim + 35);
    passTime(1);
    addLog("Tu as mangé un bon repas.");
  },
  dormir() {
    state.needs.energie = clamp(state.needs.energie + 60);
    state.needs.humeur = clamp(state.needs.humeur + 5);
    passTime(6);
    addLog("Tu as bien dormi.");
  },
  douche() {
    state.needs.hygiene = clamp(state.needs.hygiene + 50);
    passTime(1);
    addLog("Tu as pris une douche.");
  },
  jouer() {
    if (state.needs.energie < 10) return addLog("Tu es trop fatigué pour jouer.");
    state.needs.humeur = clamp(state.needs.humeur + 25);
    state.needs.energie = clamp(state.needs.energie - 10);
    passTime(1);
    addLog("Tu t'es bien amusé.");
  },
  travailler() {
    if (state.needs.energie < 20) return addLog("Trop fatigué pour travailler.");
    if (state.needs.faim < 15) return addLog("Tu as trop faim pour travailler.");
    state.money += 40;
    state.needs.energie = clamp(state.needs.energie - 20);
    state.needs.faim = clamp(state.needs.faim - 10);
    state.needs.humeur = clamp(state.needs.humeur - 5);
    state.job = "Employé";
    passTime(4);
    addLog("Tu as travaillé 4h et gagné 40 $.");
  }
};

// ---------- Affichage ----------
function render() {
  $("char-name").textContent = state.name;
  $("char-job").textContent = "(" + state.job + ")";
  $("money").textContent = state.money + " $";
  $("clock").textContent =
    "Jour " + state.day + " - " + String(state.hour).padStart(2, "0") + "h00";

  NEEDS.forEach((n) => {
    const bar = $("bar-" + n);
    const v = state.needs[n];
    bar.style.width = v + "%";
    bar.style.background = v < 25 ? "#e53e3e" : v < 50 ? "#dd9b1c" : "#38a169";
  });

  $("log").innerHTML = state.log.map((l) => "<li>" + l + "</li>").join("");
}

function showGame() {
  $("start-screen").classList.add("hidden");
  $("game-screen").classList.remove("hidden");
  render();
}

function showStart() {
  $("game-screen").classList.add("hidden");
  $("start-screen").classList.remove("hidden");
  $("continue-btn").classList.toggle("hidden", !load());
}

// ---------- Événements ----------
$("start-btn").addEventListener("click", () => {
  const name = $("name-input").value.trim() || "Alex";
  state = newState(name);
  save();
  showGame();
});

$("continue-btn").addEventListener("click", () => {
  state = load();
  if (state) showGame();
});

document.querySelectorAll("[data-action]").forEach((btn) => {
  btn.addEventListener("click", () => {
    ACTIONS[btn.dataset.action]();
    save();
    render();
  });
});

$("reset-btn").addEventListener("click", () => {
  if (confirm("Effacer ce personnage et recommencer ?")) {
    localStorage.removeItem(SAVE_KEY);
    state = null;
    showStart();
  }
});

showStart();
