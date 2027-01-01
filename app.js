"use strict";

if (window.top && window.top !== window) { try { window.top.location = window.self.location; } catch (e) {} }

/* ===== constantes et données ===== */
const APP_VERSION = "v1.3.15";
const APP_REPO_PATH = "webapp/index.html";
const PBKDF2_ITERATIONS = 250000;

const FR_DAYS = ["dimanche","lundi","mardi","mercredi","jeudi","vendredi","samedi"];

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}

function fmtYmd(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
const CAT_STYLE = {
  general: ["rgba(255,255,255,.1)", "#d4d4d4"],
  maison:  ["rgba(251,191,36,.15)", "#fbbf24"],
  reseau:  ["rgba(251,146,60,.15)", "#fb923c"],
  perso:   ["rgba(251,113,133,.15)", "#fb7185"],
};
const WMO = {
  0:["Ciel dégagé","☀️"], 1:["Peu nuageux","🌤️"], 2:["Partiellement nuageux","⛅"], 3:["Couvert","☁️"],
  45:["Brouillard","🌫️"], 48:["Brouillard givrant","🌫️"], 51:["Bruine légère","🌦️"], 53:["Bruine","🌦️"],
  61:["Pluie légère","🌦️"], 63:["Pluie","🌧️"], 65:["Pluie forte","🌧️"], 71:["Neige légère","🌨️"],
  73:["Neige","🌨️"], 75:["Neige forte","❄️"], 80:["Averses légères","🌦️"], 81:["Averses","🌧️"],
  82:["Averses violentes","⛈️"], 95:["Orage","⛈️"], 96:["Orage grêle","⛈️"], 99:["Orage grêle","⛈️"],
};

const DEMO_CONFIG = {};

const TRASH_META = {
  om:    { label: "Poubelle marron", color: "#a16207", emoji: "🟫" },
  tri:   { label: "Poubelle jaune",  color: "#eab308", emoji: "🟨" },
  pneus: { label: "Pneus (déchèterie)", color: "#ec4899", emoji: "🛞" },
};
const TRASH_WORD = { om: "marron", tri: "jaune", pneus: "pneus" };

const MET_POOL = [436500, 436504, 436508, 436512, 436516, 436520, 436532, 436535, 436544, 436560, 436564, 436584, 436588, 436596, 436600, 436604, 436612];

function soonColor(days) {
  return days < 8 ? "#eab308" : "#a16207";
}

function dayTag(days) {
  if (days === 0) return { txt: "<b>aujourd'hui</b>", color: "#f472b6" };
  if (days === 1) return { txt: "<b>demain</b>", color: "#dc2626" };
  return { txt: days + " j", color: soonColor(days) };
}

function trashItems(cfg) {
  const c = cfg && cfg.trash;
  return Array.isArray(c) ? c.filter(x => x && x.date).map(x => ({ date: x.date, type: String(x.type) })) : [];
}
const DM_RE = /\s(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/;
function dmFromYmd(s) { return s.slice(8, 10) + "/" + s.slice(5, 7); }
function dmDate(dm) {
  const d = new Date(dm[3] ? parseInt(dm[3].length === 2 ? "20" + dm[3] : dm[3], 10) : new Date().getFullYear(), parseInt(dm[2], 10) - 1, parseInt(dm[1], 10));
  if (isNaN(d.getTime())) return null;
  if (!dm[3] && d < new Date(new Date().setHours(0, 0, 0, 0))) d.setFullYear(d.getFullYear() + 1);
  return d;
}
function parseTrashLine(input) {
  let s2 = " " + input.trim() + " ";
  const dm = s2.match(DM_RE);
  if (!dm) return null;
  const d = dmDate(dm);
  if (!d) return null;
  const w = s2.replace(dm[0], " ").replace(/\s+/g, " ").trim().toLowerCase();
  const type = w.indexOf("jaune") === 0 || w.indexOf("tri") === 0 ? "tri"
    : w.indexOf("marron") === 0 || w.indexOf("om") === 0 || w.indexOf("ordure") === 0 ? "om"
    : w.indexOf("pneu") === 0 ? "pneus" : null;
  if (!type || isNaN(d.getTime())) return null;
  return { date: fmtYmd(d), type: type };
}
function trashNext(limit, cfg) {
  const today = new Date(); today.setHours(0,0,0,0);
  return trashItems(cfg)
    .map(t => ({ date: t.date, type: t.type, d: new Date(t.date + "T00:00") }))
    .filter(t => !isNaN(t.d.getTime()) && t.d.getTime() >= today.getTime())
    .sort((a,b) => a.d.getTime() - b.d.getTime())
    .slice(0, limit || 4)
    .map(t => Object.assign(t, { days: Math.round((t.d.getTime() - today.getTime()) / 86400000) }));
}

const CRECHE_META = {
  fermeture: { color: "#f472b6", emoji: "🚫" },
  evenement: { color: "#a78bfa", emoji: "🎪" },
};

function crecheAll(cfg) {
  if (cfg && Array.isArray(cfg.creche)) return cfg.creche;
  return (cfg && cfg.creche_user) || [];
}
function crecheNext(limit, cfg) {
  const today = new Date(); today.setHours(0,0,0,0);
  const now = new Date();
  return crecheAll(cfg)
    .map(c => {
      const s = new Date(c.start + "T00:00");

      const e = new Date((c.end || c.start) + "T23:59:59");
      return Object.assign({}, c, { s: s, e: e });
    })
    .filter(c => !isNaN(c.s.getTime()) && c.e.getTime() >= today.getTime())
    .sort((a,b) => a.s.getTime() - b.s.getTime())
    .slice(0, limit || 4)
    .map(c => Object.assign(c, {
      ongoing: now.getTime() >= c.s.getTime() && now.getTime() <= c.e.getTime(),
      days: Math.round((c.s.getTime() - today.getTime()) / 86400000),
    }));
}

/* ===== état ===== */
const root = document.getElementById("root");
const S = {
  cred: load("dash-gh-cred", {}),
  config: DEMO_CONFIG, source: "demo",
  locked: true, cipherB64: null, sha: null, pwd: null, busy: false,
  unlockError: null, showSet: false, setTab: "photo", syncState: "idle", lastSync: null,
  folded: load("dash-folded", {}), deploySha: null, deployTried: false,
  wx: null, wxErr: null, geoEditing: false, cityDraft: "", geoErr: null,
  dirtyTimer: null, eventHint: "", trashExpanded: false, editSeq: 0, errFocus: null,
  editing: null, editFocus: null,
  crecheExpanded: false, notePopup: null, noteDraft: "", crecheHint: "", birthdayHint: "",
  drafts: {},

  linksEditing: false, linksDraft: "",
  trashHint: "",
  photo: load("dash-photo", { src: "none", box: "solid", cover: "header" }), photoData: null,
};
function load(k, def) { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } }
function save(k, v) { localStorage.setItem(k, JSON.stringify(v)); }

function sessionPwd() { try { return sessionStorage.getItem("dash-pwd"); } catch { return null; } }
function setSessionPwd(v) { try { v ? sessionStorage.setItem("dash-pwd", v) : sessionStorage.removeItem("dash-pwd"); } catch {} }
function ghOk() { return !!(S.cred.repo && S.cred.path && S.cred.token); }

/* ===== réseau ===== */
function syncLabel() {
  if (S.source !== "github") return "Mode démo";
  if (S.syncState === "syncing") return "⏳ Synchro…";
  if (S.syncState === "error") return "⚠️ Échec synchro";
  return "🔒 GitHub · synchro " + (S.lastSync || "…");
}
async function fetchJson(url, init) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(url, init ? Object.assign({}, init, { signal: ctrl.signal }) : { signal: ctrl.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}
function ghHeaders(token) {
  return {
    "Authorization": "Bearer " + token,
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

function ghPath(p) { return p.split("/").map(encodeURIComponent).join("/"); }
async function ghGet(c) {
  const url = "https://api.github.com/repos/" + c.repo + "/contents/" + ghPath(c.path) + (c.branch ? "?ref=" + encodeURIComponent(c.branch) : "");
  const d = await fetchJson(url, { headers: ghHeaders(c.token) });
  if (d.encoding !== "base64") throw new Error("Encoding inattendu");
  return { b64: d.content, sha: d.sha };
}
async function ghPut(c, b64, sha, msg) {
  const url = "https://api.github.com/repos/" + c.repo + "/contents/" + ghPath(c.path);
  const d = await fetchJson(url, {
    method: "PUT",
    headers: Object.assign({}, ghHeaders(c.token), { "Content-Type": "application/json" }),
    body: JSON.stringify(Object.assign({ message: msg, content: b64.replace(/\s+/g, ""), sha: sha }, c.branch ? { branch: c.branch } : {})),
  });
  return d.content.sha;
}
function fetchDeploySha() {
  if (S.deployTried || !(S.cred.repo && S.cred.token)) return;
  S.deployTried = true;
  (async () => {
    try {
      const q = "?path=" + encodeURIComponent(APP_REPO_PATH) + "&per_page=1" + (S.cred.branch ? "&sha=" + encodeURIComponent(S.cred.branch) : "");
      const d = await fetchJson("https://api.github.com/repos/" + S.cred.repo + "/commits" + q, { headers: ghHeaders(S.cred.token) });
      if (Array.isArray(d) && d[0] && d[0].sha) {
        S.deploySha = String(d[0].sha).slice(0, 7);

        if (!S.locked) render();
      }
    } catch (e) {  }
  })();
}

/* ===== chiffrement ===== */
const enc = new TextEncoder();
async function deriveKey(password, salt) {
  const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    keyMaterial, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
  );
}
function toB64(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = ""; for (const c of b) s += String.fromCharCode(c);
  return btoa(s);
}
function fromB64(b64) { return Uint8Array.from(atob(b64.replace(/\s+/g, "")), c => c.charCodeAt(0)); }
async function encryptConfigOpenssl(jsonString, password) {
  const salt = crypto.getRandomValues(new Uint8Array(8));
  const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const dk = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" }, keyMaterial, 384));
  const rawKey = dk.slice(0, 32);
  const iv = dk.slice(32, 48);
  const key = await crypto.subtle.importKey("raw", rawKey, { name: "AES-CBC", length: 256 }, false, ["encrypt"]);
  const plain = enc.encode(jsonString);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CBC", iv: iv }, key, plain));
  const blob = new Uint8Array(8 + 8 + cipher.length);
  blob.set(enc.encode("Salted__"), 0);
  blob.set(salt, 8);
  blob.set(cipher, 16);
  return toB64(blob);
}
async function decryptConfig(b64, password) {
  let blob = fromB64(b64.trim());
  const head = new TextDecoder().decode(blob.slice(0, 8));
  if (head === "U2FsdGVk") blob = fromB64(new TextDecoder().decode(blob));
  const salted = enc.encode("Salted__");
  const isOpenssl = blob.length > 16 && salted.every((c, i) => blob[i] === c);
  if (isOpenssl) {
    const salt = blob.slice(8, 16);
    const cipher = blob.slice(16);
    const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
    const dk = new Uint8Array(await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" }, keyMaterial, 384));
    const rawKey = dk.slice(0, 32);
    const iv = dk.slice(32, 48);
    const key = await crypto.subtle.importKey("raw", rawKey, { name: "AES-CBC", length: 256 }, false, ["decrypt"]);
    const plainBuf = await crypto.subtle.decrypt({ name: "AES-CBC", iv: iv }, key, cipher);
    return JSON.parse(new TextDecoder().decode(plainBuf));
  }

  const salt = blob.slice(0, 16);
  const iv = blob.slice(16, 28);
  const cipher = blob.slice(28);
  const key = await deriveKey(password, salt);
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, key, cipher);
  return JSON.parse(new TextDecoder().decode(plainBuf));
}

/* ===== données distantes ===== */
async function loadBlob() {
  if (!ghOk()) return null;

  try {
    const r = await ghGet(S.cred);

    S.cipherB64 = r.b64; S.sha = r.sha; S.unlockError = null;
    return r.b64;
  } catch (e) {
    S.unlockError = "Fichier injoignable (" + (e && e.message ? e.message : "erreur GitHub") + ") — dépôt, chemin ou jeton ?";
    return null;
  }
}
async function push() {
  if (!S.pwd || !ghOk() || S.locked) return;
  S.syncState = "syncing"; render();
  const seq = S.editSeq;
  try {
    const json = JSON.stringify(S.config, null, 2);
    const contentB64 = toB64(enc.encode(await encryptConfigOpenssl(json, S.pwd)));
    let newSha;
    try {
      newSha = await ghPut(S.cred, contentB64, S.sha || "", "MAJ dashboard");
    } catch (e1) {

      const r = await ghGet(S.cred);
      S.cipherB64 = r.b64; S.sha = r.sha;
      newSha = await ghPut(S.cred, contentB64, S.sha, "MAJ dashboard");
    }
    S.sha = newSha;
    S.syncState = "idle";
    S.drafts = {};
    S.lastSync = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    try { if (S.editSeq === seq) localStorage.removeItem("dash-pending"); } catch (e2) {}
  } catch (e) {
    S.syncState = "error";
  }
  render();
}

async function replayPending() {
  if (S.locked || !S.pwd || !ghOk()) return;
  let b64 = null;
  try { b64 = localStorage.getItem("dash-pending"); } catch (e) {}
  if (!b64) return;
  S.syncState = "syncing"; render();
  try {
    const r = await ghGet(S.cred);
    const newSha = await ghPut(S.cred, b64, r.sha, "MAJ dashboard");
    S.cipherB64 = b64; S.sha = newSha;
    S.config = Object.assign({}, DEMO_CONFIG, await decryptConfig(b64, S.pwd));
    S.syncState = "idle";
    S.drafts = {};
    S.lastSync = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    try { if (localStorage.getItem("dash-pending") === b64) localStorage.removeItem("dash-pending"); } catch (e) {}
  } catch (e) {
    S.syncState = "error";
  }
  render();
}

function editConfig(fn, touchedGeo) {
  S.config = fn(S.config);
  S.editSeq++;
  if (S.dirtyTimer) clearTimeout(S.dirtyTimer);
  S.dirtyTimer = setTimeout(() => { S.dirtyTimer = null; push(); }, 1500);
  if (S.pwd && ghOk()) {
    const json = JSON.stringify(S.config, null, 2);
    encryptConfigOpenssl(json, S.pwd).then(function (b) {
      try { localStorage.setItem("dash-pending", toB64(enc.encode(b))); } catch (e) {}
    });
  }
  render();
  if (touchedGeo) fetchWeather();
}

function flushPendingWrite() {
  if (!S.dirtyTimer) return false;
  clearTimeout(S.dirtyTimer); S.dirtyTimer = null;
  push();
  return true;
}
async function fetchWeather() {
  const geo = S.config.geo;
  if (!geo || S.source !== "github") return;
  S.wx = null; S.wxErr = null;
  try {
    const u = "https://api.open-meteo.com/v1/forecast?latitude=" + geo.lat + "&longitude=" + geo.lon +
      "&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=4";
    S.wx = await fetchJson(u);
  } catch (e) { S.wxErr = "API météo injoignable"; }
  render();
}
function searchCity(city) {
  (async () => {
    S.geoErr = null;
    try {
      const r = await fetchJson("https://geocoding-api.open-meteo.com/v1/search?name=" + encodeURIComponent(city) + "&count=1&language=fr");
      const g = r.results && r.results[0];
      if (!g) { S.geoErr = "Ville introuvable"; render(); return; }
      editConfig(c => Object.assign({}, c, { geo: { lat: g.latitude, lon: g.longitude, label: g.name + (g.admin1 ? ", " + g.admin1 : "") } }), true);
      S.geoEditing = false; S.cityDraft = ""; S.wx = null;
    } catch (e) { S.geoErr = "Géocodage indisponible (réseau ?)"; }
    render();
  })();
}

function photoTarget() {
  const src = S.photo && S.photo.src || "none";
  if (src === "none") return null;
  if (src === "all") return (new Date().getDate() % 2 === 0) ? "met" : "apod";
  return src;
}
function dayIndex() {
  const d = new Date();
  return Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000);
}
async function fetchPhoto() {
  const kind = photoTarget();
  if (!kind) { S.photoData = null; return; }
  const today = fmtYmd(new Date());
  const cached = load("dash-photo-cache", null);
  if (cached && cached.kind === kind && cached.day === today) { S.photoData = cached; return; }
  try {
    let d = null;
    if (kind === "apod") {
      const j = await fetchJson("https://science.nasa.gov/wp-json/wp/v2/apod-basic");
      const a = Array.isArray(j)
        ? (j.find(x => x && x.date === today && x.media_type === "image" && x.hdurl) || j.find(x => x && x.media_type === "image" && x.hdurl) || null)
        : (j && j.media_type === "image" && j.hdurl ? j : null);
      if (a) d = { kind: "apod", day: a.date || today, title: a.title || "", url: a.hdurl, href: a.permalink || "" };
    } else {
      const j = await fetchJson("https://collectionapi.metmuseum.org/public/collection/v1/objects/" + MET_POOL[dayIndex() % MET_POOL.length]);
      if (j && j.isPublicDomain && j.primaryImageSmall) {
        d = { kind: "met", day: today, title: (j.title || "") + (j.artistDisplayName ? " · " + j.artistDisplayName : ""), url: j.primaryImageSmall, href: j.objectURL || "" };
      }
    }
    if (d) { S.photoData = d; save("dash-photo-cache", d); }
  } catch (e) { console.error("photo:", e.message); }
}
function photoSet(key, val) {
  S.photo = Object.assign({}, S.photo);
  S.photo[key] = val;
  save("dash-photo", S.photo);
  if (key === "src") { S.photoData = null; fetchPhoto().then(render); }
}

/* ===== analyse des saisies ===== */
function parseEventLine(input) {
  let s = " " + input.trim() + " ";
  let date = null, time;
  let m = s.match(/\s(\d{1,2})h(\d{2})\b/i) || s.match(/\s(\d{1,2})h(?=\s)/i) || s.match(/\s(\d{1,2}):(\d{2})\b/);
  if (m) {
    const h = Math.min(23, parseInt(m[1], 10));
    const min = m[2] ? Math.min(59, parseInt(m[2], 10)) : 0;
    time = String(h).padStart(2, "0") + ":" + String(min).padStart(2, "0");
    s = s.replace(m[0], " ");
  }
  if (/\bapr(è|e)s-demain\b/i.test(s)) {
    date = new Date(); date.setDate(date.getDate() + 2); s = s.replace(/\bapr(è|e)s-demain\b/i, " ");
  } else if (/\bdemain\b/i.test(s)) {
    date = new Date(); date.setDate(date.getDate() + 1); s = s.replace(/\bdemain\b/i, " ");
  } else if (/\baujourd'?(hui)?\b/i.test(s)) {
    date = new Date(); s = s.replace(/\baujourd'?(hui)?\b/i, " ");
  } else {
    const dm = s.match(DM_RE);
    if (dm) {
      date = dmDate(dm);
      s = s.replace(dm[0], " ");
    }
  }
  const title = s.replace(/\s+/g, " ").trim();
  if (!date || !title) return null;
  return { date: fmtYmd(date), time: time, title: title };
}

/* ===== templates ===== */
function delBtn(act, dataset, what) {

  const attrs = Object.keys(dataset).map(k => " " + k + '="' + esc(dataset[k]) + '"').join("");
  return '<button type="button" class="del-btn" data-act="' + act + '" data-what="' + what + '"' + attrs +
    ' aria-label="Supprimer ' + what + '" title="Supprimer ' + what + '">✕</button>';
}
function editBtn(act, dataset, what) {

  const attrs = Object.keys(dataset).map(k => " " + k + '="' + esc(dataset[k]) + '"').join("");
  return '<button type="button" class="del-btn" data-act="' + act + '" data-what="' + what + '"' + attrs +
    ' aria-label="Modifier ' + what + '" title="Modifier ' + what + '">✏️</button>';
}
function editCtl(kind) {
  return S.editing && S.editing.kind === kind ?
    '<button type="button" class="btn" data-act="edit-cancel" title="Annuler la modification">✕</button>' : "";
}
function submitLbl(kind) {
  return S.editing && S.editing.kind === kind ? "✓" : "+";
}
function badge(txt, accent, id) {
  return '<span class="badge"' + (id ? ' id="' + id + '"' : "") + (accent ? ' style="--row-accent:' + accent + '"' : "") + ">" + txt + "</span>";
}

function moreBlock(act, expanded, items) {
  return '<div class="' + (expanded ? "scroll-list" : "") + '">' + items + "</div>" +
    '<button class="btn more-btn" data-act="' + act + '">' +
    (expanded ? "voir moins ▲" : "voir plus ▼") + "</button>";
}

function rowHtml(accent, badgeTxt, inner) {

  return '<div class="row" style="--row-accent:' + accent + '">' +
    (badgeTxt ? '<div style="display:flex;justify-content:flex-end;margin-bottom:.35rem">' + badgeTxt + "</div>" : "") +
    inner + "</div>";
}

function panel(id, title, inner) {
  const folded = !!S.folded[id];
  return '<div class="card" style="margin-bottom:1rem">' +
    '<div class="flex gap2" style="justify-content:space-between">' +
    '<span class="panel-title" style="line-height:1.25rem;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-right:2rem">' + title + "</span>" +
    '<button class="fold-btn" data-act="fold" data-card="' + id + '" aria-label="' + (folded ? "Déplier" : "Replier") + '">' + (folded ? "+" : "−") + "</button></div>" +
    (folded ? "" : '<div style="margin-top:.5rem">' + inner + "</div>") +
    "</div>";
}
function headerHtml() {

  return '<div class="flex gap2" style="flex-wrap:wrap;margin-bottom:.8rem">' +
    '<h1 style="font-size:1.25rem;font-weight:700;margin:0">familly dashboard</h1>' +
    badge(syncLabel(), null, "sync-badge") +
    '<span style="margin-left:auto;display:flex;gap:.4rem">' +
    '<button class="btn" data-act="refresh" title="Rafraîchir">🔄 <span class="btn-lbl">Rafraîchir</span></button>' +
    '<button class="btn" data-act="lock" title="Verrouiller">🔒 <span class="btn-lbl">Verrouiller</span></button>' +
    '<button class="btn" data-act="reglages" title="Réglages">⚙️ <span class="btn-lbl">Réglages</span></button>' +
    "</span></div>";
}
function clockHtml() {
  const now = new Date();
  return '<div class="flex gap3" style="flex-wrap:wrap;align-items:baseline;margin-bottom:1rem">' +
    '<div style="font-size:2.6rem;font-weight:700;font-variant-numeric:tabular-nums">' +
    now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) + "</div>" +
    '<div class="muted" style="text-transform:capitalize;font-size:.95rem">' +
    FR_DAYS[now.getDay()] + " " + now.getDate() + " " + now.toLocaleDateString("fr-FR", { month: "long", year: "numeric" }) + "</div>" +

    '<span style="margin-left:auto">' + weatherChipHtml() + "</span></div>";
}

function weatherChipHtml() {
  const geo = S.config.geo;
  if (S.geoEditing) {
    return '<form class="flex gap2" data-act="geo-search" style="align-items:center">' +
      '<input name="city" value="' + esc(S.cityDraft) + '" placeholder="Ville…" style="width:9rem;padding:.2rem .4rem" autocomplete="off">' +
      '<button class="btn" type="submit">OK</button></form>' +
      (S.geoErr ? '<div class="small err">' + esc(S.geoErr) + "</div>" : "");
  }
  if (!S.wx) {
    return S.source === "github" && geo
      ? '<a href="#" data-act="geo-edit" class="muted" style="color:inherit;font-size:.95rem">📍 ' + esc(geo.label) + "</a>"
      : "";
  }
  const w = WMO[S.wx.current.weather_code] || ["", "🌡️"];

  return '<a href="#" data-act="geo-edit" class="muted" style="color:inherit;font-size:.95rem" title="Changer la ville">' +
    w[1] + " <b>" + Math.round(S.wx.current.temperature_2m) + "°C</b> · " + w[0] + "</a>";
}

function upcoming48() {
  const now = new Date();
  const horizon = new Date(now.getTime() + 48 * 3600 * 1000);
  const todayTs = new Date(); todayTs.setHours(0, 0, 0, 0);
  const out = [];

  trashNext(12, S.config).forEach(t => {
    if (t.days <= 1) {
      const meta = TRASH_META[t.type] || { label: t.type, color: "#888", emoji: "🗑️" };
      const tg = dayTag(t.days);
      out.push({
        key: "t-" + t.date, picto: meta.emoji, color: meta.color,
        when: t.d.toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit" }),
        label: meta.label, tag: tg.txt, tagColor: tg.color,
        ongoing: t.days === 0, startTs: t.d.getTime(),
      });
    }
  });

  crecheNext(12, S.config).forEach(c => {
    if (c.ongoing || c.days <= 1) {
      const meta = CRECHE_META[c.type] || { color: "#888", emoji: "📆" };

      const tg = dayTag(c.days);
      out.push({
        key: "c-" + c.id, picto: meta.emoji, color: meta.color,
        when: c.start === c.end
          ? c.s.toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit" }) + (c.time ? " · " + esc(c.time) : "")
          : (c.ongoing
              ? "jusqu'au " + c.e.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })
              : c.s.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" }) + " → " + c.e.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })),
        label: c.label,
        tag: c.ongoing ? "<b>en cours</b>" : tg.txt,
        tagColor: (c.ongoing || c.days <= 1) ? meta.color : undefined,
        ongoing: c.ongoing, startTs: c.s.getTime(),
      });
    }
  });

  (S.config.events || []).forEach(e => {
    const ts = new Date(e.date + "T" + (e.time || "23:59")).getTime();
    if (isNaN(ts) || ts < now.getTime() || ts > horizon.getTime()) return;
    const d = new Date(ts);
    const isToday = d.toDateString() === now.toDateString();

    const tg = dayTag(Math.floor((ts - todayTs) / 86400000));
    out.push({
      key: "e-" + e.date + "-" + e.title, picto: "📆", color: "#e879f9",
      when: d.toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit" }) + (e.time ? " · " + esc(e.time) : ""),
      label: e.title, tag: tg.txt, tagColor: tg.color,
      ongoing: isToday && !!e.time, startTs: ts,
    });
  });

  (S.config.birthdays || []).forEach(b => {
    const nx = birthdayNext(b);
    if (!nx || nx.days > 1) return;
    const tg = dayTag(nx.days);
    out.push({
      key: "b-" + b.md + "-" + b.name, picto: "🎂", color: "#a78bfa",
      when: nx.d.toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit" }),
      label: "anniversaire " + b.name, tag: tg.txt, tagColor: tg.color,
      ongoing: nx.days === 0, startTs: nx.d.getTime(),
    });
  });
  return out.sort((a, b) => a.startTs - b.startTs);
}
function upcomingHtml(list) {
  let inner;
  if (!list.length) {
    inner = '<div class="muted small">Rien à signaler dans les 48 heures. 🎉</div>';
  } else {
    inner = list.map(u =>
      '<div class="item ' + (u.ongoing ? "today" : "plain") + '" style="--row-accent:' + u.color + ';margin-bottom:.2rem">' +
      "<span>" + u.picto + '</span><b class="small" style="font-variant-numeric:tabular-nums">' + u.when + "</b>" +
      '<span class="small" style="font-weight:700;color:' + u.color + '">' + esc(u.label) + "</span>" +
      '<span style="margin-left:auto">' + badge(u.tag, u.tagColor) + "</span></div>"
    ).join("") +
    '<div class="small muted" style="opacity:.65;font-size:.65rem;margin-top:.3rem">évènements des 48 prochaines heures · poubelles, crèche, rdv et anniversaires</div>';
  }
  return panel("p-a-venir", "Bientôt (48h)", inner);
}
function coursesHtml() {
  const items = S.config.courses || [];
  const remaining = items.filter(c => !c.done).length;
  let inner = '<form class="flex gap2" data-act="add-course">' +
    '<input id="course-input" name="t" placeholder="Ajouter (ex : œufs, pain, coca…)" style="flex:1" autocomplete="off" value="' + esc(S.drafts["add-course"] || "") + '">' +
    editCtl("course") +
    '<button class="btn primary" type="submit" ' + (S.busy ? "disabled" : "") + ">" + submitLbl("course") + "</button></form>";
  if (remaining > 0) inner += '<div class="small muted" style="margin:.4rem 0">' + remaining + " article" + (remaining > 1 ? "s" : "") + " à acheter</div>";
  items.forEach((c, i) => {

    inner += '<div class="flex list-row">' +
      '<label class="flex gap2' + (c.done ? " done" : "") + '" style="cursor:pointer;flex:1;min-width:0">' +
      '<input type="checkbox" data-act="toggle-course" data-i="' + i + '"' + (c.done ? " checked" : "") + ' style="accent-color:var(--primary);width:1rem;height:1rem">' +
      '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(c.text) + "</span>" +
      (!c.done ? '<span class="muted" style="opacity:.5">🛒</span>' : "") + "</label>" +
      editBtn("edit-course", { "data-text": c.text }, "cet article") +
      delBtn("course-del", { "data-i": i }, "cet article") + "</div>";
  });
  if (!items.length) inner += '<div class="muted small">Liste vide, c\'est déjà ça de moins à porter 😄</div>';
  return panel("p-courses", "Courses", inner);
}
function eventsHtml() {
  const items = (S.config.events || [])
    .map(e => Object.assign({}, e, { ts: new Date(e.date + "T" + (e.time || "23:59")).getTime() }))
    .filter(e => !isNaN(e.ts))
    .sort((a, b) => a.ts - b.ts);
  const enotes = S.config.event_notes || {};
  let inner = '<form class="flex gap2" data-act="add-event">' +
    '<input id="event-input" name="t" placeholder="25/11 7h45 rdv médecin — ou « 25/11 soirée »" style="flex:1" autocomplete="off" value="' + esc(S.drafts["add-event"] || "") + '">' +
    editCtl("event") +
    '<button class="btn primary" type="submit" ' + (S.busy ? "disabled" : "") + ">" + submitLbl("event") + "</button></form>" +
    (S.eventHint ? '<div class="small hint">' + esc(S.eventHint) + "</div>" : "");
  if (!items.length) inner += '<div class="muted small">Aucun événement à venir.</div>';
  const todayTs = new Date(); todayTs.setHours(0, 0, 0, 0);
  items.forEach(e => {
    const isPast = e.ts < todayTs.getTime();
    const isToday = new Date(e.ts).toDateString() === new Date().toDateString();
    const cls = isToday ? "item today" : isPast ? "item past" : "item plain";

    const days = Math.floor((e.ts - todayTs.getTime()) / 86400000);
    const tg = isPast ? null : dayTag(days);
    const ek = eventKey(e);
    inner += '<div class="flex" style="margin-bottom:.2rem;align-items:stretch">' +
      '<button type="button" data-act="note-open" data-kind="event" data-key="' + esc(ek) + '" class="' + cls + '"' +
      ' style="flex:1;min-width:0;cursor:pointer;text-align:left;border:0;font:inherit;' + (isPast ? "color:var(--muted-foreground)" : "color:inherit") + '">' +
      (isPast ? "✔️" : isToday ? "📌" : "📆") +
      ' <b style="font-variant-numeric:tabular-nums" class="small">' + new Date(e.ts).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" }) +
      (e.time ? " · " + esc(e.time) : "") + '</b><span class="small" style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(e.title) + "</span>" +
      (enotes[ek] ? ' <span title="annoté">📝</span>' : "") +
      (tg ? badge(tg.txt, tg.color) : "") +
      "</button>" +
      editBtn("edit-event", { "data-d": e.date, "data-tm": e.time || "", "data-title": e.title }, "cet évènement") +
      delBtn("event-del", { "data-d": e.date, "data-tm": e.time || "", "data-title": e.title }, "cet évènement") + "</div>";
  });
  inner += '<div class="small muted" style="opacity:.65;font-size:.65rem;margin-top:.3rem">clique un évènement pour annoter (sauvegarde chiffrée)</div>';
  return panel("p-events", "Événements à venir", inner);
}
function parseBirthdayLine(raw) {
  const m = String(raw).trim().match(/^(.+?)\s+(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/);
  if (!m) return null;
  const name = m[1].trim();
  const d = parseInt(m[2], 10), mo = parseInt(m[3], 10);
  if (!name || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const chk = new Date(2000, mo - 1, d);
  if (chk.getDate() !== d || chk.getMonth() !== mo - 1) return null;
  const year = m[4] === undefined ? null : (m[4].length === 2 ? (parseInt(m[4], 10) <= 29 ? "20" + m[4] : "19" + m[4]) : m[4]);
  return { name: name, md: String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0"), year: year };
}
function birthdayNext(b) {
  if (!b || !b.md) return null;
  const p = b.md.split("-");
  const today = new Date(); today.setHours(0, 0, 0, 0);
  for (let y = today.getFullYear(); y <= today.getFullYear() + 1; y++) {
    const d = new Date(y, parseInt(p[0], 10) - 1, parseInt(p[1], 10));
    if (!isNaN(d.getTime()) && d.getTime() >= today.getTime()) {
      return { d: d, days: Math.round((d.getTime() - today.getTime()) / 86400000) };
    }
  }
  return null;
}
function birthdayLine(b) {
  return b.name + " " + b.md.slice(3, 5) + "/" + b.md.slice(0, 2) + (b.year ? "/" + b.year : "");
}
function birthdaysHtml() {
  const items = (S.config.birthdays || []).slice().sort((a, b) => String(a.md).localeCompare(String(b.md)));
  let inner = '<form class="flex gap2" data-act="add-birthday">' +
    '<input id="birthday-input" name="t" placeholder="Nom 25/12 · ou Nom 25/12/1998" autocomplete="off" style="flex:1" value="' + esc(S.drafts["add-birthday"] || "") + '">' +
    editCtl("birthday") +
    '<button class="btn primary" type="submit" ' + (S.busy ? "disabled" : "") + ">" + submitLbl("birthday") + "</button></form>" +
    (S.birthdayHint ? '<div class="small hint">' + esc(S.birthdayHint) + "</div>" : "");
  if (!items.length) inner += '<div class="muted small">Aucun anniversaire enregistré.</div>';
  items.forEach(b => {
    const nx = birthdayNext(b);
    const tg = nx ? dayTag(nx.days) : null;
    inner += '<div class="flex list-row">' +
      '<span class="item plain" style="--row-accent:#a78bfa;flex:1;min-width:0;cursor:default">🎂' +
      ' <b class="small" style="font-variant-numeric:tabular-nums">' + esc(b.md.slice(3, 5) + "/" + b.md.slice(0, 2) + (b.year ? "/" + b.year : "")) + '</b>' +
      '<span class="small" style="font-weight:700;color:#a78bfa;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(b.name) + "</span>" +
      (tg ? badge(tg.txt, tg.color) : "") + "</span>" +
      editBtn("edit-birthday", { "data-name": b.name, "data-md": b.md }, "cet anniversaire") +
      delBtn("birthday-del", { "data-name": b.name, "data-md": b.md }, "cet anniversaire") + "</div>";
  });
  inner += '<div class="small muted" style="opacity:.65;font-size:.65rem;margin-top:.3rem">format : Nom jj/mm ou jj/mm/aaaa · le 🎂 s\'affiche dans Bientôt la veille et le jour J</div>';
  return panel("p-birthdays", "Anniversaires", inner);
}
function trashHtml() {

  const list = trashNext(S.trashExpanded ? 400 : 2, S.config);
  let inner = '<form class="flex gap2" data-act="add-trash">' +
    '<input id="trash-input" name="t" placeholder="01/12 jaune — correction / ajout" autocomplete="off" style="flex:1" value="' + esc(S.drafts["add-trash"] || "") + '">' +
    editCtl("trash") +
    '<button class="btn primary" type="submit">' + submitLbl("trash") + "</button></form>" +
    (S.trashHint ? '<div class="small hint">' + esc(S.trashHint) + "</div>" : "");

  if (!list.length) {
    inner += '<div class="muted small">missing data</div>';
  } else {
    let items = "";
    const tnotes = S.config.trash_notes || {};
    list.forEach(t => {
      const meta = TRASH_META[t.type] || { label: t.type, color: "#888", emoji: "🗑️" };
      const cls = t.days <= 1 ? "item today" : "item plain";
      const tg = dayTag(t.days);
      const tk = trashKey(t);
      items += '<div class="flex" style="margin-bottom:.2rem;align-items:stretch">' +
        '<button type="button" data-act="note-open" data-kind="trash" data-key="' + esc(tk) + '" class="' + cls + '"' +
        ' style="--row-accent:' + meta.color + ';flex:1;min-width:0;cursor:pointer;text-align:left;border:0;font:inherit;color:inherit">' +
        "<span>" + meta.emoji + '</span><b class="small" style="font-variant-numeric:tabular-nums">' +
        t.d.toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit" }) + "</b>" +
        '<span class="small" style="font-weight:700;color:' + meta.color + ';flex:1;min-width:0">' + meta.label + "</span>" +
        (tnotes[tk] ? ' <span title="annoté">📝</span>' : "") +
        badge(tg.txt, tg.color) +
        "</button>" +
        editBtn("edit-trash", { "data-date": t.date, "data-type": t.type }, "cette collecte") +
        delBtn("trash-del", { "data-date": t.date, "data-type": t.type }, "cette collecte") + "</div>";
    });
    inner += moreBlock("trash-more", S.trashExpanded, items);
  }
  inner += '<div class="small muted" style="opacity:.65;font-size:.65rem;margin-top:.3rem">clique une collecte pour annoter (chiffré) · format ligne : jj/mm jaune|marron</div>';
  return panel("p-trash", "Poubelles", inner);
}

function parseCrecheLine(input) {
  let s = " " + input.trim() + " ";
  let start = null, end = null, time;
  const mk = (dd, mm, yy) => new Date(yy ? parseInt(yy.length === 2 ? "20" + yy : yy, 10) : new Date().getFullYear(), parseInt(mm, 10) - 1, parseInt(dd, 10));
  const per = s.match(/\s(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*(?:->|→|à)\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/i);
  if (per) {
    start = mk(per[1], per[2], per[3]); end = mk(per[4], per[5], per[6]);
    s = s.replace(per[0], " ");
    if (!per[6] && end < new Date(new Date().setHours(0,0,0,0))) end.setFullYear(end.getFullYear() + 1);
    if (end < start) end.setFullYear(end.getFullYear() + 1);
    if (!per[3] && start < new Date(new Date().setHours(0,0,0,0))) { start.setFullYear(end.getFullYear()); if (start > end) start.setFullYear(end.getFullYear() - 1); }
  } else {
    const dm = s.match(DM_RE);
    if (!dm) return null;
    start = dmDate(dm); if (!start) return null;
    end = start;
    s = s.replace(dm[0], " ");
    const hm = s.match(/\s(\d{1,2})[:h](\d{2})\b/i);
    if (hm) {
      time = String(Math.min(23, parseInt(hm[1], 10))).padStart(2, "0") + ":" + String(Math.min(59, parseInt(hm[2], 10))).padStart(2, "0");
      s = s.replace(hm[0], " ");
    }
  }
  const words = s.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (!words.length) return null;
  const w0 = words[0].toLowerCase();
  const type = w0.startsWith("ferm") ? "fermeture" : (w0.startsWith("év") || w0.startsWith("ev")) ? "evenement" : null;
  if (!type || !start || !end || isNaN(start.getTime()) || isNaN(end.getTime())) return null;
  const label = words.slice(1).join(" ").trim();
  if (!label) return null;
  return { id: "u-" + fmtYmd(start) + "-" + label, start: fmtYmd(start), end: fmtYmd(end), label: label, type: type, time: time };
}
function crecheFmtDay(d, opts) {
  return d.toLocaleDateString("fr-FR", opts || { weekday: "short", day: "2-digit", month: "2-digit" });
}
function crecheHtml() {
  const list = crecheNext(S.crecheExpanded ? 12 : 2, S.config);
  const notes = S.config.creche_notes || {};
  let inner = '<form class="flex gap2" data-act="add-creche">' +
    '<input id="creche-input" name="t" placeholder="12/11 fermeture journée pédagogique" autocomplete="off" style="flex:1" value="' + esc(S.drafts["add-creche"] || "") + '">' +
    editCtl("creche") +
    '<button class="btn primary" type="submit">' + submitLbl("creche") + "</button></form>" +
    (S.crecheHint ? '<div class="small hint">' + esc(S.crecheHint) + "</div>" : "");

  if (!list.length) {
    inner += '<div class="muted small">missing data</div>';
  } else {
    let items = "";
    list.forEach(c => {
      const meta = CRECHE_META[c.type] || { label: c.type, color: "#888", emoji: "📆" };
      const highlight = c.ongoing || c.days <= 1;

      const when = c.start === c.end
        ? crecheFmtDay(c.s) + (c.time ? " · " + esc(c.time) : "")
        : crecheFmtDay(c.s, { day: "2-digit", month: "2-digit" }) + " → " + c.e.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
      const tag = c.ongoing ? "<b>en cours</b>" : dayTag(c.days).txt;

      items += '<div class="flex" style="margin-bottom:.2rem;align-items:stretch">' +
        '<button type="button" data-act="note-open" data-kind="creche" data-key="' + esc(c.id) + '" class="item ' + (highlight ? "today" : "plain") + '"' +
        ' style="--row-accent:' + meta.color + ';flex:1;min-width:0;cursor:pointer;text-align:left;border:0;font:inherit;color:inherit">' +
        "<span>" + meta.emoji + '</span><b class="small" style="font-variant-numeric:tabular-nums">' + when + "</b>" +
        '<span class="small" style="font-weight:700;color:' + meta.color + ';flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(c.label) + "</span>" +
        (notes[c.id] ? ' <span title="annoté">📝</span>' : "") +
        '<span style="margin-left:auto">' + badge(tag, highlight ? meta.color : undefined) + "</span></button>" +
        editBtn("edit-creche", { "data-id": c.id }, "cette ligne") +
        delBtn("creche-del", { "data-id": c.id }, "cette ligne") + "</div>";
    });
    inner += moreBlock("creche-more", S.crecheExpanded, items);
  }
  inner += '<div class="small muted" style="opacity:.65;font-size:.65rem;margin-top:.3rem">clique un évènement pour annoter (sauvegarde chiffrée)</div>';
  return panel("p-creche", "Fermetures crèche", inner);
}
function notePopupHtml() {
  const p = S.notePopup;
  if (!p) return "";
  return '<div class="overlay" id="note-overlay">' +
    '<div class="card" style="max-width:28rem;width:100%">' +
    '<div class="flex gap2" style="align-items:center;margin-bottom:.6rem">' +
    "<span>" + p.emoji + "</span><b>" + esc(p.label) + '</b><span class="small muted" style="margin-left:auto">' + esc(p.when) + "</span></div>" +
    '<form data-act="note-save">' +
    '<textarea name="t" rows="4" placeholder="Contexte libre, ex : penser à vider le casier…" ' +
    'style="width:100%;background:var(--muted);border:1px solid var(--border);border-radius:.7rem;padding:.6rem;color:inherit;font:inherit;margin-bottom:.7rem;resize:vertical">' +
    esc(S.noteDraft) + "</textarea>" +
    '<div class="flex gap2" style="justify-content:flex-end">' +
    '<button class="btn" type="button" data-act="note-close">Annuler</button>' +
    '<button class="btn primary" type="submit">Enregistrer</button></div></form></div></div>';
}
function notesHtml() {
  const notes = S.config.notes || [];
  const nsel = (v) => S.editing && S.editing.kind === "note" && S.editing.cat === v ? " selected" : "";
  let inner = '<form class="flex gap2" data-act="add-note">' +
    '<select name="cat">' +
    '<option value="general"' + nsel("general") + '>Général</option><option value="maison"' + nsel("maison") + '>Maison</option>' +
    '<option value="reseau"' + nsel("reseau") + '>Réseau</option><option value="perso"' + nsel("perso") + '>Perso</option></select>' +
    '<input id="note-input" name="t" placeholder="Nouvelle note…" style="flex:1" autocomplete="off" value="' + esc(S.drafts["add-note"] || "") + '">' +
    editCtl("note") +
    '<button class="btn primary" type="submit" ' + (S.busy ? "disabled" : "") + ">" + submitLbl("note") + "</button></form>";
  if (!notes.length) inner += '<div class="muted small">Aucune note.</div>';
  notes.forEach((n, i) => {
    const st = CAT_STYLE[n.cat] || CAT_STYLE.general;
    inner += '<div class="flex gap2 list-row">' +
      '<span class="cat" style="background:' + st[0] + ";color:" + st[1] + '">' + esc(n.cat) + "</span>" +
      '<span class="small" style="flex:1;min-width:0">' + esc(n.text) + "</span>" +

      editBtn("edit-note", { "data-cat": n.cat || "general", "data-text": n.text }, "cette note") +
      delBtn("note-del", { "data-i": i }, "cette note") + "</div>";
  });
  return panel("p-notes", "Pense-bête", inner);
}
function linksHtml() {
  const links = S.config.links || [];
  let inner = "";

  if (S.linksEditing) {
    inner += '<form data-act="links-save">' +
      '<div class="small muted" style="margin-bottom:.3rem">Une ligne par lien : <b>Libellé | https://…</b></div>' +
      '<textarea name="t" rows="6" autocomplete="off" style="width:100%;font:inherit;padding:.4rem">' + esc(S.linksDraft) + "</textarea>" +
      '<div class="flex gap2" style="margin-top:.4rem">' +
      '<button class="btn primary" type="submit" ' + (S.busy ? "disabled" : "") + ">Enregistrer</button>" +
      '<button class="btn" type="button" data-act="links-cancel">Annuler</button></div></form>';
  }
  links.forEach(l => {
    inner += '<a class="item plain" href="' + esc(l.url) + '" target="_blank" rel="noreferrer" style="margin-bottom:.4rem">' +
      '<b class="small">' + esc(l.name) + "</b>" +
      '<span class="muted small" style="margin-left:.4rem;opacity:.6">' + esc(String(l.url).replace(/^https?:\/\//, "")) + "</span></a>";
  });
  if (!links.length && !S.linksEditing) inner = '<div class="muted small">Aucun lien.</div>';
  inner += '<a href="#" data-act="links-edit" class="small muted" style="color:inherit;display:inline-block;margin-top:.3rem">✎ éditer la liste</a>';
  return panel("p-links", "Liens rapides", inner);
}
function unlockHtml() {

  const pf = document.getElementById("pwd-field");
  const pfVal = pf && pf.value ? pf.value : "";
  const pfType = pf && pf.type === "text" ? "text" : "password";
  return '<div class="overlay">' +
    '<div class="card" style="max-width:24rem;width:100%;padding:1.1rem">' +
    '<div style="text-align:center"><div style="font-size:2.6rem">🔒</div>' +
    '<h2 style="margin:.4rem 0 .2rem;font-size:1.1rem">Dashboard chiffré</h2>' +
    '<p class="muted small" style="margin:0">AES-256 · déverrouillage local, le mot de passe ne quitte jamais cet appareil.</p></div>' +
    '<form data-act="unlock" class="field" style="margin-top:1.1rem">' +
    '<span style="position:relative;display:block">' +
    '<input id="pwd-field" name="pwd" type="' + pfType + '" value="' + esc(pfVal) + '" placeholder="Mot de passe" autofocus style="width:100%;padding-right:2.4rem">' +
    '<span data-act="toggle-pwd" aria-label="Afficher le mot de passe" style="position:absolute;right:.5rem;top:50%;transform:translateY(-50%);cursor:pointer;user-select:none;opacity:.7;font-size:1.1rem">👁</span></span>' +
    '<button class="btn primary" type="submit" style="width:100%;justify-content:center;margin-top:.5rem"' +
    (S.busy ? " disabled" : "") + ">" + (S.busy ? "Déchiffrement…" : "Déverrouiller") + "</button></form>" +
    (S.unlockError ? '<div class="small err" id="unlock-err" style="margin-top:.5rem">' + esc(S.unlockError) + "</div>" : "") +
    '<div class="small muted" style="text-align:center;margin-top:.9rem">' +
    '<a href="#" data-act="settings" style="color:inherit">Paramètres</a> · ' + APP_VERSION + "</div></div></div>";
}
function sourceBodyHtml() {
  const c = S.cred || {};
  return '<div class="panel-title" style="margin-bottom:.6rem">Source GitHub</div>' +
    '<form data-act="save-cred">' +
    '<div class="field"><label>Dépôt (owner/nom-du-repo)</label><input name="repo" value="' + esc(c.repo) + '" placeholder="utilisateur/mon-depot"></div>' +
    '<div class="field"><label>Chemin du fichier chiffré</label><input name="path" value="' + esc(c.path) + '" placeholder="config/dashboard.enc"></div>' +
    '<div class="field"><label>Branche (vide = défaut)</label><input name="branch" value="' + esc(c.branch) + '" placeholder="main"></div>' +
    '<div class="field"><label>Jeton (fine-grained PAT, Contents : Read &amp; Write)</label><input name="token" type="password" value="' + esc(c.token) + '" placeholder="github_pat_…"></div>' +
    '<p class="small muted">Stockés uniquement dans le localStorage de cet appareil. Le dépôt doit être privé ; le jeton ne donne accès qu\'à ce dépôt.</p>' +
    '<div class="flex gap2" style="justify-content:flex-end">' +
    '<button class="btn" type="button" data-act="close-settings">Annuler</button>' +
    '<button class="btn primary" type="submit">Enregistrer</button></div></form>';
}
function settingsHtml() {
  const tab = S.setTab === "source" ? "source" : "photo";
  const tb = (id, lbl) => '<button class="btn' + (tab === id ? " primary" : "") + '" data-act="set-tab" data-tab="' + id + '">' + lbl + "</button>";
  return '<div class="overlay" id="settings-overlay">' +
    '<div class="card" style="max-width:28rem;width:100%">' +
    '<div class="flex gap2" style="justify-content:center;margin-bottom:.8rem">' + tb("photo", "🖼️ Photo du jour") + tb("source", "⚙️ Source GitHub") + "</div>" +
    (tab === "source" ? sourceBodyHtml() : photoBodyHtml()) +
    '<div class="flex gap2" style="justify-content:flex-end;margin-top:.6rem"><button class="btn" data-act="close-settings">Fermer</button></div>' +
    "</div></div>";
}
function photoCapHtml() {
  const p = S.photoData;
  if (!p || !S.photo || S.photo.src === "none") return "";
  const src = p.kind === "apod" ? "NASA APOD" : "Met Museum";
  const txt = (p.title ? "« " + p.title + " » · " : "") + src + (p.day ? " · " + dmFromYmd(p.day) : "");
  return p.href
    ? '<a class="photo-cap" href="' + esc(p.href) + '" target="_blank" rel="noopener" title="Voir la page de la photo">' + esc(txt) + "</a>"
    : '<span class="photo-cap">' + esc(txt) + "</span>";
}
function photoSeg(key, opts, cur) {
  return '<div class="flex gap2" style="flex-wrap:wrap">' +
    opts.map(o => '<button class="btn' + (o[0] === cur ? " primary" : "") + '" data-act="photo-set" data-k="' + key + '" data-v="' + o[0] + '">' + o[1] + "</button>").join("") +
    "</div>";
}
function photoBodyHtml() {
  const p = Object.assign({ src: "none", box: "solid", cover: "header" }, S.photo);
  return '<div class="panel-title" style="margin-bottom:.6rem">Photo du jour</div>' +
    '<div class="field"><label>Source</label>' + photoSeg("src", [["apod", "APOD"], ["met", "Met"], ["all", "Tout"], ["none", "Aucune"]], p.src) + "</div>" +
    '<div class="field"><label>Fond des boîtes</label>' + photoSeg("box", [["solid", "Gris"], ["blur", "Blur"]], p.box) + "</div>" +
    '<div class="field"><label>Couverture</label>' + photoSeg("cover", [["header", "En-tête"], ["full", "Plein écran"]], p.cover) + "</div>" +
    '<p class="small muted">APOD : NASA. Met : œuvres du domaine public, Metropolitan Museum of Art. Photo masquée si l\'image du jour est une vidéo. Réglage local, cet appareil seulement.</p>';
}
function heroHtml() {
  const inner = headerHtml() + clockHtml() + photoCapHtml();
  if (S.photoData && S.photo && S.photo.src !== "none" && S.photo.cover === "header") {
    return '<div class="hero foto" style="background-image:linear-gradient(rgba(10,10,10,.35),rgba(10,10,10,.72)),url(&quot;' + esc(S.photoData.url) + '&quot;)">' + inner + "</div>";
  }
  return '<div class="hero">' + inner + "</div>";
}
function applyPhotoShell() {
  const b = document.body;
  const cfg = S.photo || {};
  b.classList.remove("dash-photo-full", "dash-photo-blur");
  b.style.removeProperty("--dash-photo");
  if (S.photoData && cfg.src !== "none" && cfg.cover === "full") {
    b.style.setProperty("--dash-photo", 'url("' + S.photoData.url + '")');
    b.classList.add("dash-photo-full");
  }
  if (cfg.box === "blur") b.classList.add("dash-photo-blur");
}

/* ===== rendu ===== */
function render() {
  document.title = "Dashboard famille";
  applyPhotoShell();
  if (S.locked) {
    root.innerHTML = unlockHtml() + (S.showSet ? settingsHtml() : "");

    if (ghOk() && !S.cipherB64 && !S.busy && !S.unlockError) loadBlob().then(b64 => {
      if (S.cipherB64 && sessionPwd()) {

        const pos = document.getElementById("pwd-field");
        if (pos) pos.value = sessionPwd();
        const form = pos ? pos.closest("form") : null;
        if (form) form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      } else if (!b64) {

        render();
      }
    });
    return;
  }
  const upcoming = upcoming48();
  root.innerHTML = heroHtml() +
    rowHtml("#22c55e", "", upcomingHtml(upcoming)) +
    rowHtml("#f59e0b", "", coursesHtml()) +
    rowHtml("#e879f9", "", eventsHtml()) +
    rowHtml("#dc2626", "", trashHtml()) +
    rowHtml("#f472b6", "", crecheHtml()) +
    rowHtml("#a78bfa", "", birthdaysHtml()) +
    (S.notePopup ? notePopupHtml() : "") +
    rowHtml("#38bdf8", "",
      '<div class="grid2">' + notesHtml() + linksHtml() + "</div>") +
    (S.source === "demo" ? '<p class="small muted">Mode démo. Configure la source GitHub (bouton Source) : dépôt privé, chemin du fichier chiffré, jeton. Chaque appareil : une seule fois.</p>' : "") +
    '<footer id="dash-foot" class="muted small" style="margin:1.4rem 0 .4rem;text-align:center;opacity:.7">dashboard ' +
    APP_VERSION + (S.deploySha ? " · repo@" + S.deploySha : "") + "</footer>" +
    (S.showSet ? settingsHtml() : "");
  if (S.errFocus) {
    const el = document.getElementById(S.errFocus);
    S.errFocus = null;
    if (el) { try { el.focus(); el.select(); } catch (e) {} }
  }
  if (S.editFocus) {
    const el = document.getElementById(S.editFocus);
    S.editFocus = null;
    if (el) { try { el.focus(); if (el.setSelectionRange) el.setSelectionRange(el.value.length, el.value.length); } catch (e) {} }
  }
}

/* ===== interactions ===== */
function withTrash(c, fn) {
  return Object.assign({}, c, { trash: fn(c.trash || []) });
}

function backdropClose(ev, sel, onClose) {
  if (ev.target.closest(sel) && !ev.target.closest(".card")) onClose();
}

const NOTE_FIELDS = { creche: "creche_notes", event: "event_notes", trash: "trash_notes" };
function eventKey(e) { return e.date + "|" + (e.time || "") + "|" + e.title; }
function trashKey(t) { return t.date + "|" + t.type; }
function startEdit(kind, value, key) {
  if (S.editing) delete S.drafts["add-" + S.editing.kind];
  S.editing = Object.assign({ kind: kind }, key || {});
  S.drafts["add-" + kind] = value;
  S.eventHint = ""; S.trashHint = ""; S.crecheHint = ""; S.birthdayHint = "";
  S.editFocus = kind + "-input";
  render();
}
function editMissing(kind, hint) {
  if (kind === "event") S.eventHint = hint;
  else if (kind === "trash") S.trashHint = hint;
  else if (kind === "creche") S.crecheHint = hint;
  else if (kind === "birthday") S.birthdayHint = hint;
  delete S.drafts["add-" + kind];
  S.editing = null;
  render();
}
function noteTarget(kind, key) {
  if (kind === "creche") {
    const c = crecheNext(50, S.config).find(x => x.id === key);
    if (!c) return null;
    const meta = CRECHE_META[c.type] || { label: c.type, color: "#888", emoji: "📆" };
    const when = c.start === c.end
      ? c.s.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + (c.time ? " · " + c.time : "")
      : c.s.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + " → " + c.e.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
    return { kind: kind, key: key, label: c.label, when: when, emoji: meta.emoji, color: meta.color };
  }
  if (kind === "event") {
    const e = (S.config.events || []).find(x => eventKey(x) === key);
    if (!e) return null;
    const d = new Date(e.date + "T12:00");
    return { kind: kind, key: key, label: e.title,
      when: d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + (e.time ? " · " + e.time : ""),
      emoji: "📆", color: "#e879f9" };
  }
  if (kind === "trash") {
    const t = trashItems(S.config).find(x => trashKey(x) === key);
    if (!t) return null;
    const meta = TRASH_META[t.type] || { label: t.type, color: "#888", emoji: "🗑️" };
    const d = new Date(t.date + "T12:00");
    return { kind: kind, key: key, label: meta.label,
      when: d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
      emoji: meta.emoji, color: meta.color };
  }
  return null;
}

const CLICK = {
  "toggle-pwd": () => {
    const f = document.getElementById("pwd-field");
    if (f) f.type = f.type === "password" ? "text" : "password";
  },
  "settings": () => { S.showSet = true; S.setTab = "source"; },
  "reglages": () => { S.showSet = true; },
  "close-settings": () => { S.showSet = false; },
  "set-tab": (t) => { S.setTab = t.dataset.tab; },
  "photo-set": (t) => { photoSet(t.dataset.k, t.dataset.v); },

  "lock": () => {
    flushPendingWrite();
    S.pwd = null; setSessionPwd(null); S.locked = true;
    S.config = DEMO_CONFIG; S.source = "demo";
    S.syncState = "idle"; S.lastSync = null; S.wx = null;

    S.wxErr = null; S.geoErr = null; S.eventHint = ""; S.trashHint = "";
    S.crecheHint = ""; S.birthdayHint = ""; S.unlockError = null; S.drafts = {};

    stopPolling();
  },
  "refresh": () => doRefresh(),

  "fold": (t) => {
    S.folded[t.dataset.card] = !S.folded[t.dataset.card];
    save("dash-folded", S.folded);
  },
  "trash-more": () => { S.trashExpanded = !S.trashExpanded; },
  "creche-more": () => { S.crecheExpanded = !S.crecheExpanded; },
  "note-open": (t) => {
    const p = noteTarget(t.dataset.kind, t.dataset.key);
    if (!p) return;
    S.notePopup = p;
    S.noteDraft = ((S.config[NOTE_FIELDS[p.kind]] || {})[p.key]) || "";
  },
  "note-close": () => { S.notePopup = null; S.noteDraft = ""; },

  "creche-del": (t) => editConfig(c => {
    const id = t.dataset.id;
    const notes = Object.assign({}, c.creche_notes || {});
    delete notes[id];
    const next = Object.assign({}, c, { creche_notes: notes });
    if (Array.isArray(c.creche)) next.creche = c.creche.filter(x => x.id !== id);
    else if (Array.isArray(c.creche_user)) next.creche_user = c.creche_user.filter(x => x.id !== id);
    return next;
  }),
  "geo-edit": () => { S.geoEditing = true; S.cityDraft = ""; },

  "trash-del": (t) => editConfig(c => {
    const k = t.dataset.date + "|" + t.dataset.type;
    const notes = Object.assign({}, c.trash_notes || {});
    delete notes[k];
    return withTrash(Object.assign({}, c, { trash_notes: notes }), items =>
      items.filter(x => !(x.date === t.dataset.date && x.type === t.dataset.type)));
  }),

  "note-del": (t) => editConfig(c => Object.assign({}, c, {
    notes: (c.notes || []).filter((x, k) => k !== parseInt(t.dataset.i, 10)) })),
  "links-edit": () => {
    S.linksEditing = true;
    S.linksDraft = (S.config.links || []).map(l => l.name + " | " + l.url).join("\n");
  },
  "links-cancel": () => { S.linksEditing = false; S.linksDraft = ""; },

  "links-save": (fd) => {
    const links = String(fd.get("t") || "").split("\n").map(l => l.trim()).filter(Boolean)
      .map(l => {
        const sep = l.indexOf("|");
        if (sep < 0) return null;
        const name = l.slice(0, sep).trim(), url = l.slice(sep + 1).trim();
        return name && url ? { name: name, url: url } : null;
      })
      .filter(Boolean);
    S.linksEditing = false; S.linksDraft = "";
    editConfig(c => Object.assign({}, c, { links: links }));
  },
  "course-del": (t) => editConfig(c => Object.assign({}, c, {
    courses: (c.courses || []).filter((x, k) => k !== parseInt(t.dataset.i, 10)) })),
  "event-del": (t) => {

    const d = t.dataset.d, tm = t.dataset.tm || "", ti = t.dataset.title;
    const k = d + "|" + tm + "|" + ti;
    editConfig(c => {
      const notes = Object.assign({}, c.event_notes || {});
      delete notes[k];
      return Object.assign({}, c, {
        event_notes: notes,
        events: (c.events || []).filter(e => !(e.date === d && (e.time || "") === tm && e.title === ti)) });
    });
  },
  "birthday-del": (t) => editConfig(c => Object.assign({}, c, {
    birthdays: (c.birthdays || []).filter(b => !(b.name === t.dataset.name && b.md === t.dataset.md)) })),
  "edit-birthday": (t) => {
    const b = (S.config.birthdays || []).find(x => x && x.name === t.dataset.name && x.md === t.dataset.md);
    if (b) startEdit("birthday", birthdayLine(b), { name: b.name, md: b.md });
  },
  "edit-event": (t) => startEdit("event",
    dmFromYmd(t.dataset.d) + (t.dataset.tm ? " " + t.dataset.tm : "") + " " + t.dataset.title,
    { d: t.dataset.d, tm: t.dataset.tm, title: t.dataset.title }),
  "edit-trash": (t) => startEdit("trash",
    dmFromYmd(t.dataset.date) + " " + (TRASH_WORD[t.dataset.type] || t.dataset.type),
    { d: t.dataset.date, type: t.dataset.type }),
  "edit-creche": (t) => {
    const c = crecheAll(S.config).find(x => x && x.id === t.dataset.id);
    if (!c) return;
    const tp = c.type === "evenement" ? "évènement " : "fermeture ";
    const line = c.start === c.end
      ? dmFromYmd(c.start) + (c.time ? " " + c.time : "") + " " + tp + c.label
      : dmFromYmd(c.start) + " → " + dmFromYmd(c.end) + " " + tp + c.label;
    startEdit("creche", line, { id: c.id });
  },
  "edit-course": (t) => startEdit("course", t.dataset.text, { text: t.dataset.text }),
  "edit-note": (t) => startEdit("note", t.dataset.text, { cat: t.dataset.cat, text: t.dataset.text }),
  "edit-cancel": () => {
    if (S.editing) { delete S.drafts["add-" + S.editing.kind]; S.editing = null; }
    render();
  },
};

const CHANGE = {
  "toggle-course": (t) => {
    const i = parseInt(t.dataset.i, 10);
    editConfig(c => Object.assign({}, c, {
      courses: (c.courses || []).map((it, k) => k === i ? Object.assign({}, it, { done: !it.done }) : it) }));
  },
};

const SUBMIT = {
  "unlock": (fd) => doUnlock(String(fd.get("pwd") || "")),
  "save-cred": (fd) => {
    S.cred = {
      repo: String(fd.get("repo") || "").trim(),
      path: String(fd.get("path") || "").trim(),
      branch: String(fd.get("branch") || "").trim() || undefined,
      token: String(fd.get("token") || "").trim(),
    };
    save("dash-gh-cred", S.cred);
    S.showSet = false; S.cipherB64 = null;
    S.deploySha = null; S.deployTried = false;

    loadBlob().then(b64 => { if (!b64) render(); });
    fetchDeploySha();
  },
  "add-course": (fd) => {
    const t = String(fd.get("t") || "").trim();
    S.drafts["add-course"] = t;
    if (!t) return;
    if (S.editing && S.editing.kind === "course") {
      const ed = S.editing;
      const i = (S.config.courses || []).findIndex(x => x && x.text === ed.text);
      if (i < 0) { editMissing("course", ""); return; }
      S.editing = null; delete S.drafts["add-course"];
      editConfig(c => Object.assign({}, c, { courses: (c.courses || []).map((x, j) => j === i ? { text: t, done: x.done } : x) }));
      return;
    }
    const parts = t.split(",").map(x => x.trim()).filter(Boolean);
    if (!parts.length) return;
    editConfig(c => Object.assign({}, c, { courses: [].concat(c.courses || [], parts.map(x => ({ text: x, done: false }))) }));
  },
  "add-trash": (fd) => {
    const raw = String(fd.get("t") || "").trim();
    S.drafts["add-trash"] = raw;
    const parsed = raw ? parseTrashLine(raw) : null;
    if (!parsed) { S.trashHint = "Format : jj/mm jaune — ou jj/mm marron (tri, om, pneus acceptés)"; S.errFocus = "trash-input"; return; }
    S.trashHint = "";
    if (S.editing && S.editing.kind === "trash") {
      const ed = S.editing;
      const i = (S.config.trash || []).findIndex(x => x && x.date === ed.d && String(x.type) === ed.type);
      if (i < 0) { editMissing("trash", "Ligne introuvable, modification annulée"); return; }
      S.editing = null; delete S.drafts["add-trash"];
      editConfig(c => {
        const items = (c.trash || []).map((x, j) => j === i ? { date: parsed.date, type: parsed.type } : x)
          .filter((x, j, a) => a.findIndex(y => y.date === x.date && String(y.type) === x.type) === j);
        const tn = Object.assign({}, c.trash_notes || {});
        const ok = ed.d + "|" + ed.type, nk = parsed.date + "|" + parsed.type;
        if (tn[ok] !== undefined) { tn[nk] = tn[ok]; delete tn[ok]; }
        return Object.assign({}, c, { trash: items, trash_notes: tn });
      });
      return;
    }
    editConfig(c => withTrash(c, items =>
      items.filter(x => !(x.date === parsed.date && x.type === parsed.type)).concat([parsed])));
  },
  "add-creche": (fd) => {
    const raw = String(fd.get("t") || "").trim();
    S.drafts["add-creche"] = raw;
    const parsed = raw ? parseCrecheLine(raw) : null;
    if (!parsed) { S.crecheHint = "Format : jj/mm type libellé · ou jj/mm → jj/mm fermeture libellé (type : fermeture ou evenement)"; S.errFocus = "creche-input"; return; }
    S.crecheHint = "";
    if (S.editing && S.editing.kind === "creche") {
      const ed = S.editing;
      if (crecheAll(S.config).findIndex(x => x && x.id === ed.id) < 0) { editMissing("creche", "Ligne introuvable, modification annulée"); return; }
      S.editing = null; delete S.drafts["add-creche"];
      editConfig(c => {
        const cn = Object.assign({}, c.creche_notes || {});
        if (cn[ed.id] !== undefined) { cn[parsed.id] = cn[ed.id]; delete cn[ed.id]; }
        return Object.assign({}, c, {
          creche: [].concat(crecheAll(c).filter(x => x.id !== ed.id && x.id !== parsed.id), [parsed]),
          creche_notes: cn });
      });
      return;
    }
    editConfig(c => Object.assign({}, c, { creche: [].concat(crecheAll(c).filter(x => x.id !== parsed.id), [parsed]) }));
  },
  "add-event": (fd) => {
    const t = String(fd.get("t") || "").trim();
    S.drafts["add-event"] = t;
    const parsed = t ? parseEventLine(t) : null;
    if (!parsed) { S.eventHint = "Format : jj/mm [hh:mm] texte libre — ex : 25/11 7h45 rdv médecin ; date obligatoire, heure optionnelle."; S.errFocus = "event-input"; return; }
    S.eventHint = "";
    if (S.editing && S.editing.kind === "event") {
      const ed = S.editing;
      const i = (S.config.events || []).findIndex(e => e && e.date === ed.d && (e.time || "") === ed.tm && e.title === ed.title);
      if (i < 0) { editMissing("event", "Ligne introuvable, modification annulée"); return; }
      S.editing = null; delete S.drafts["add-event"];
      editConfig(c => {
        const en = Object.assign({}, c.event_notes || {});
        const ok = ed.d + "|" + ed.tm + "|" + ed.title;
        const nk = parsed.date + "|" + (parsed.time || "") + "|" + parsed.title;
        if (en[ok] !== undefined) { en[nk] = en[ok]; delete en[ok]; }
        return Object.assign({}, c, { events: (c.events || []).map((e, j) => j === i ? parsed : e), event_notes: en });
      });
      return;
    }
    editConfig(c => Object.assign({}, c, { events: [].concat(c.events || [], [parsed]) }));
  },
  "add-birthday": (fd) => {
    const t = String(fd.get("t") || "").trim();
    S.drafts["add-birthday"] = t;
    const parsed = t ? parseBirthdayLine(t) : null;
    if (!parsed) { S.birthdayHint = "Format : Nom jj/mm — ex : Jean 25/12 ; année optionnelle 25/12/1998 ou 25/12/98"; S.errFocus = "birthday-input"; return; }
    S.birthdayHint = "";
    if (S.editing && S.editing.kind === "birthday") {
      const ed = S.editing;
      const i = (S.config.birthdays || []).findIndex(x => x && x.name === ed.name && x.md === ed.md);
      if (i < 0) { editMissing("birthday", "Ligne introuvable, modification annulée"); return; }
      S.editing = null; delete S.drafts["add-birthday"];
      editConfig(c => Object.assign({}, c, { birthdays: (c.birthdays || []).map((x, j) => j === i ? parsed : x) }));
      return;
    }
    editConfig(c => Object.assign({}, c, { birthdays: [].concat(c.birthdays || [], [parsed]) }));
  },
  "add-note": (fd) => {
    const t = String(fd.get("t") || "").trim();
    S.drafts["add-note"] = t;
    const cat = String(fd.get("cat") || "general");
    if (!t) return;
    if (S.editing && S.editing.kind === "note") {
      const ed = S.editing;
      const i = (S.config.notes || []).findIndex(n => n && (n.cat || "general") === ed.cat && n.text === ed.text);
      if (i < 0) { editMissing("note", ""); return; }
      S.editing = null; delete S.drafts["add-note"];
      editConfig(c => Object.assign({}, c, { notes: (c.notes || []).map((n, j) => j === i ? { cat: cat, text: t, done: n.done } : n) }));
      return;
    }
    editConfig(c => Object.assign({}, c, { notes: [].concat([{ cat: cat, text: t, done: false }], c.notes || []) }));
  },
  "note-save": (fd) => {
    const txt = String(fd.get("t") || "").trim();
    const p = S.notePopup;
    if (p) editConfig(c => {
      const field = NOTE_FIELDS[p.kind];
      const notes = Object.assign({}, c[field] || {});
      if (txt) notes[p.key] = txt; else delete notes[p.key];
      const patch = {}; patch[field] = notes;
      return Object.assign({}, c, patch);
    });
    S.notePopup = null; S.noteDraft = "";
  },
  "geo-search": (fd) => {
    const city = String(fd.get("city") || "").trim();
    if (city) searchCity(city);
  },
};

/* ===== rafraîchissement périodique ===== */
function doRefresh() {
  if (flushPendingWrite()) return;
  if (S.syncState === "error" && localStorage.getItem("dash-pending")) { replayPending(); return; }
  loadBlob().then(b64 => {
    if (!b64) { if (S.unlockError) render(); return; }
    if (S.pwd) return decryptConfig(b64, S.pwd).then(c => {
      S.config = Object.assign({}, DEMO_CONFIG, c); S.source = "github"; S.locked = false;
      S.eventHint = "";
      S.lastSync = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
      fetchWeather();
      render();
    });
  });
}

const POLL_MS = 30000;
let pollTimer = null;
function startPolling() {
  stopPolling();
  pollTimer = setInterval(pollTick, POLL_MS);
}
function stopPolling() {
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
}
async function pollTick() {
  if (S.locked || !S.pwd || !ghOk()) return stopPolling();
  if (S.dirtyTimer || S.busy || S.syncState === "syncing" || S.notePopup || S.showSet) return;
  if (S.syncState === "error") {
    if (localStorage.getItem("dash-pending")) replayPending(); else push();
    return;
  }
  const el = document.activeElement;
  if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
  try {
    const r = await ghGet(S.cred);
    S.lastSync = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    if (r.sha !== S.sha) {
      const c = await decryptConfig(r.b64, S.pwd);
      S.cipherB64 = r.b64; S.sha = r.sha;
      S.config = Object.assign({}, DEMO_CONFIG, c);
      render();
    } else {
      const b = document.getElementById("sync-badge");
      if (b) b.textContent = syncLabel();
    }
  } catch (e) {  }
}

/* ===== déverrouillage ===== */
async function doUnlock(pwd) {
  if (!pwd || S.busy) return;
  S.busy = true; render();
  try {
    const b64 = S.cipherB64 || await loadBlob();
    if (!b64) {
      S.unlockError = "Fichier injoignable — dépôt, chemin, jeton ou réseau (15 s sans réponse). Détails console (F12).";
    } else {
      const c = await decryptConfig(b64, pwd);
      S.pwd = pwd; setSessionPwd(pwd); S.config = Object.assign({}, DEMO_CONFIG, c);
      S.source = "github"; S.locked = false; S.unlockError = null; S.wx = null; S.eventHint = ""; S.birthdayHint = "";
      fetchDeploySha();
      fetchWeather();
      startPolling();
      replayPending();
    }
  } catch (err) {
    S.unlockError = "Echec du deverrouillage [" + err.name + " | " + err.message + "]";
    console.error("deverrouillage:", err);
  } finally { S.busy = false; render(); }
}

/* ===== routeurs ===== */
root.addEventListener("click", (ev) => {
  const t = ev.target.closest("[data-act]");
  if (!t) {
    backdropClose(ev, "#settings-overlay", () => { S.showSet = false; });
    backdropClose(ev, "#note-overlay", () => { S.notePopup = null; S.noteDraft = ""; });
    return;
  }
  const fn = CLICK[t.dataset.act];
  if (fn) { fn(t); render(); }
});
root.addEventListener("change", (ev) => {
  const t = ev.target.closest("[data-act]");
  if (t && CHANGE[t.dataset.act]) { CHANGE[t.dataset.act](t); render(); }
});
root.addEventListener("submit", (ev) => {
  const f = ev.target.closest("[data-act]");
  if (!f) return;
  ev.preventDefault();
  const fn = SUBMIT[f.dataset.act];
  if (fn) { fn(new FormData(f)); render(); }
});

/* ===== démarrage ===== */

render();
fetchPhoto();

if (typeof navigator !== "undefined" && navigator.serviceWorker && typeof location !== "undefined" && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(function () {});
}
