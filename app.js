"use strict";
/* ================= constantes & données ================= */
const APP_VERSION = "v1.3.0";
const APP_REPO_PATH = "webapp/index.html";
const PBKDF2_ITERATIONS = 250000;

const FR_DAYS = ["dimanche","lundi","mardi","mercredi","jeudi","vendredi","samedi"];
/* esc(texte) : echappement HTML systematique de toute donnee utilisateur avant
   interpolation dans un template. Jamais de texte brut dans le DOM. */
function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}
/* fmtYmd(date) : Date locale -> "AAAA-MM-JJ" (format de stockage du config) */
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

/* v1.2.0 : le fichier est publié sur GitHub Pages (repo public) — le jeu de démo
   contient désormais TOUTES les données vides : aucune donnée familiale ne voyage
   dans le HTML. Sans config chiffré déverrouillé, l'app n'affiche que des cartes
   « missing data » et le mode démo. */
const DEMO_CONFIG = {};

/* Calendrier poubelles — les données vivent dans config.trash (chiffré), rien dans le code.
   om = ordures ménagères · tri = bac jaune · pneus = déchèterie      */
const TRASH_META = {
  om:    { label: "Poubelle marron", color: "#a16207", emoji: "🟫" },
  tri:   { label: "Poubelle jaune",  color: "#eab308", emoji: "🟨" },
  pneus: { label: "Pneus (déchèterie)", color: "#ec4899", emoji: "🛞" },
};
/* v1.1.2 : règle couleur des tags de jours (ref = couleurs des labels poubelles :
   jaune ≤ 7 j, marron ensuite) — partagée par les boîtes et le récap */
function soonColor(days) {
  return days < 8 ? "#eab308" : "#a16207";
}
/* v1.1.4 : libellé + couleur d'un tag poubelle : aujourd'hui (rose), demain (rouge),
   sinon « N j » bicolore selon le seuil 7 j — partagé par les boîtes et le récap 48h */
/* v1.2.2 : libellé + couleur du tag temporel — UNE SEULE fonction partagée par
   toutes les cartes (poubelles, crèche, évènements) et le récap 48h : même calcul
   aux deux endroits = copie conforme, zéro re-traitement spécifique au récap.
   aujourd'hui (rose), demain (rouge), sinon « N j » (jaune < 8 j, marron ensuite) */
function dayTag(days) {
  if (days === 0) return { txt: "<b>aujourd'hui</b>", color: "#f472b6" };
  if (days === 1) return { txt: "<b>demain</b>", color: "#dc2626" };
  return { txt: days + " j", color: soonColor(days) };
}
/* source des collectes : config.trash (config chiffré) — pas de repli, si vide : missing data */
function trashItems(cfg) {
  const c = cfg && cfg.trash;
  return Array.isArray(c) ? c.filter(x => x && x.date).map(x => ({ date: x.date, type: String(x.type) })) : [];
}
function parseTrashLine(input) {
  let s2 = " " + input.trim() + " ";
  const dm = s2.match(/\s(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (!dm) return null;
  const y = dm[3] ? parseInt(dm[3].length === 2 ? "20" + dm[3] : dm[3], 10) : new Date().getFullYear();
  const d = new Date(y, parseInt(dm[2], 10) - 1, parseInt(dm[1], 10));
  if (!dm[3] && d < new Date(new Date().setHours(0,0,0,0))) d.setFullYear(d.getFullYear() + 1);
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
/* Calendrier crèche — les données vivent dans config.creche (chiffré), rien dans le code.
   Annotations manuelles : config chiffré, clé creche_notes[id], éditées via la popup de chaque évènement. */
/* crèche : start = 1er jour de FERMETURE concret (déjà le lendemain du « au soir » de l'avis) — la donnée porte la date correcte, le code n'applique plus de +1 */
const CRECHE_META = {
  fermeture: { color: "#f472b6", emoji: "🚫" },
  evenement: { color: "#a78bfa", emoji: "🎪" },
};
/* source crèche : config.creche (config chiffré), à défaut les saisies creche_user —
   pas de repli constant, si vide : missing data */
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
      /* v1.2.0 (fix revue) : end absent → fallback sur start (avant : new Date("undefined…")
         → NaN → ligne silencieusement filtrée si un import omettait le champ end). */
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

/* ================= état ================= */
const root = document.getElementById("root");
const S = {
  cred: load("dash-gh-cred", {}),
  config: DEMO_CONFIG, source: "demo",
  locked: true, cipherB64: null, sha: null, pwd: null, busy: false,
  unlockError: null, showSettings: false, syncState: "idle", lastSync: null,
  folded: load("dash-folded", {}), deploySha: null, deployTried: false,
  wx: null, wxErr: null, geoEditing: false, cityDraft: "", geoErr: null,
  dirtyTimer: null, eventHint: "", trashExpanded: false,
  crecheExpanded: false, crechePopup: null, crecheDraft: "", crecheHint: "",
  /* v1.1.4 : édition texte libre de la liste des liens */
  linksEditing: false, linksDraft: "",
  trashHint: "",
};
function load(k, def) { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; } }
function save(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
/* Session : survit au F5 (rechargement), meurt avec l'onglet (fermeture) */
function sessionPwd() { try { return sessionStorage.getItem("dash-pwd"); } catch { return null; } }
function setSessionPwd(v) { try { v ? sessionStorage.setItem("dash-pwd", v) : sessionStorage.removeItem("dash-pwd"); } catch {} }
function ghOk() { return !!(S.cred.repo && S.cred.path && S.cred.token); }

/* ================= réseau ================= */
/* v1.2.1 : libellé du badge de synchro — utilisé par le header ET le polling
   (mise à jour du badge sans re-render complet, cf. pollTick). */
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
/* v1.2.0 (fix revue) : chemin encodé SEGMENT PAR SEGMENT — un path contenant
   espaces/accents cassait l'URL (\"mon dossier/config.enc\" → 404 garanti).      */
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
        /* v1.2.3 : le hash ne s'affiche que dans le pied de page DÉVERROUILLÉ —
           pas de render sur l'écran cadenas (focus/clavier Android). */
        if (!S.locked) render();
      }
    } catch (e) { /* info optionnelle */ }
  })();
}

/* ================= crypto ================= */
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
  /* branche historique AES-GCM (configs d'avant le format OpenSSL) :
     le chiffreur correspondant a ete retire, seule la lecture reste assuree */
  const salt = blob.slice(0, 16);
  const iv = blob.slice(16, 28);
  const cipher = blob.slice(28);
  const key = await deriveKey(password, salt);
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, key, cipher);
  return JSON.parse(new TextDecoder().decode(plainBuf));
}

/* ================= flux GitHub ================= */
async function loadBlob() {
  if (!ghOk()) return null;
  /* v1.2.3 : PLUS AUCUN render NI flag busy dans loadBlob — les callers gèrent les
     deux. Avant, le finally faisait render() : au chargement, l'écran cadenas
     pré-tire le blob et ce render async (~300-800 ms plus tard) reconstruisait
     tout le DOM ; sur Android le clavier venait de s'ouvrir sur le champ mot de
     passe, le champ focusé était détruit par innerHTML → le clavier se refermait
     (« le clavier ne s'ouvre pas / perd le focus immédiatement »). Et busy=true
     faisait ignorer silencieusement le 1er submit pendant le pré-tirage. Le GET
     est idempotent : c'est doUnlock qui porte son propre flag busy. */
  try {
    const r = await ghGet(S.cred);
    /* v1.0.18 : on mémorise le sha du blob — indispensable pour que ghPut (écrasement)
       soit accepté par GitHub. Oublié au port vanilla v1.0.14 : PUT systématique avec
       sha vide → 409 permanent sur toute écriture. */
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
  try {
    const json = JSON.stringify(S.config, null, 2);
    const contentB64 = toB64(enc.encode(await encryptConfigOpenssl(json, S.pwd)));
    let newSha;
    try {
      newSha = await ghPut(S.cred, contentB64, S.sha || "", "MAJ dashboard");
    } catch (e1) {
      /* v1.0.18 : 409 = le sha en mémoire ne correspond plus au fichier distant
         (modif hors app : push git, autre appareil). On re-tire le sha frais et
         on re-pousse UNE fois : comportement auto-résorbant au lieu du badge rouge. */
      const r = await ghGet(S.cred);
      S.cipherB64 = r.b64; S.sha = r.sha;
      newSha = await ghPut(S.cred, contentB64, S.sha, "MAJ dashboard");
    }
    S.sha = newSha;
    S.syncState = "idle";
    S.lastSync = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  } catch (e) {
    S.syncState = "error";
  }
  render();
}
/* editConfig : applique une mutation au config puis rend. Toute ecriture passe
   ici (re-chiffrement + push debounces 1,5 s). touchedGeo=true uniquement quand
   la mutation touche la geo : la meteo n'est PAS re-telechargee a chaque coche. */
function editConfig(fn, touchedGeo) {
  S.config = fn(S.config);
  if (S.dirtyTimer) clearTimeout(S.dirtyTimer);
  S.dirtyTimer = setTimeout(() => { S.dirtyTimer = null; push(); }, 1500);
  render();
  if (touchedGeo) fetchWeather();
}
/* flushPendingWrite : force le push immediat d'une ecriture en attente : jamais
   de re-pull qui ecraserait une saisie locale pas encore poussee. */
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

/* ================= parse événement ================= */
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
    const dm = s.match(/\s(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
    if (dm) {
      const day = parseInt(dm[1], 10), month = parseInt(dm[2], 10) - 1;
      let year = dm[3] ? parseInt(dm[3].length === 2 ? "20" + dm[3] : dm[3], 10) : new Date().getFullYear();
      date = new Date(year, month, day);
      if (!dm[3] && date < new Date(new Date().setHours(0, 0, 0, 0))) date.setFullYear(year + 1);
      s = s.replace(dm[0], " ");
    }
  }
  const title = s.replace(/\s+/g, " ").trim();
  if (!date || !title) return null;
  return { date: fmtYmd(date), time: time, title: title };
}

/* ================= templates ================= */
/* delBtn(action, dataset, libelle) : bouton supprimer standardise, partage par les
   trois cartes supprimables (Poubelles, Courses, Evenements).
   "what" sert d'aria-label/title ; dataset = data-attributes echappes. */
function delBtn(act, dataset, what) {
  /* v1.1.6 (fix critique) : les appelants passent des cles DEJA prefixees (data-i, data-d…).
     L'ancien " data-" + k produisait data-data-i → dataset.i undefined → TOUTES les
     suppressions echouaient en silence (regression du refacto v1.1.0). */
  const attrs = Object.keys(dataset).map(k => " " + k + '="' + esc(dataset[k]) + '"').join("");
  return '<button type="button" class="del-btn" data-act="' + act + '" data-what="' + what + '"' + attrs +
    ' aria-label="Supprimer ' + what + '" title="Supprimer ' + what + '">✕</button>';
}
function badge(txt, accent, id) {
  return '<span class="badge"' + (id ? ' id="' + id + '"' : "") + (accent ? ' style="--row-accent:' + accent + '"' : "") + ">" + txt + "</span>";
}
/* v1.2.0 : bloc partagé « liste repliable » (Poubelles + Creche) — conteneur
   scrollable quand déplié + bouton voir plus/moins, une seule définition.   */
function moreBlock(act, expanded, items) {
  return '<div class="' + (expanded ? "scroll-list" : "") + '">' + items + "</div>" +
    '<button class="btn more-btn" data-act="' + act + '">' +
    (expanded ? "voir moins ▲" : "voir plus ▼") + "</button>";
}
/* rangée : conteneur avec couleur d'accent (diffusée via --row-accent) + badge optionnel.
   Le repli se gère PAR CARTE (panel ci-dessous) : responsive PC/smartphone.     */
function rowHtml(accent, badgeTxt, inner) {
  /* badge de rangée : bandeau au-dessus du contenu, jamais en overlay
     (l'overlay absolu recouvrait le bouton fold de la première carte) */
  return '<div class="row" style="--row-accent:' + accent + '">' +
    (badgeTxt ? '<div style="display:flex;justify-content:flex-end;margin-bottom:.35rem">' + badgeTxt + "</div>" : "") +
    inner + "</div>";
}
/* carte : CHAQUE carte a son propre bouton fold (paramètre id obligatoire) */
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
  /* v1.2.1 : libellé d'état mutualisé (header + polling mettent à jour le même badge) */
  return '<div class="flex gap2" style="flex-wrap:wrap;margin-bottom:.8rem">' +
    '<h1 style="font-size:1.25rem;font-weight:700;margin:0">familly dashboard</h1>' +
    badge(syncLabel(), null, "sync-badge") +
    '<span style="margin-left:auto;display:flex;gap:.4rem">' +
    '<button class="btn" data-act="refresh">Rafraîchir</button>' +
    '<button class="btn" data-act="lock">🔒 Verrouiller</button>' +
    '<button class="btn" data-act="settings">Source</button>' +
    "</span></div>";
}
function clockHtml() {
  const now = new Date();
  return '<div class="flex gap3" style="flex-wrap:wrap;align-items:baseline;margin-bottom:1rem">' +
    '<div style="font-size:2.6rem;font-weight:700;font-variant-numeric:tabular-nums">' +
    now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) + "</div>" +
    '<div class="muted" style="text-transform:capitalize;font-size:.95rem">' +
    FR_DAYS[now.getDay()] + " " + now.getDate() + " " + now.toLocaleDateString("fr-FR", { month: "long", year: "numeric" }) + "</div>" +
    /* v1.1.3 : météo discrète à droite de la ligne date/heure */
    '<span style="margin-left:auto">' + weatherChipHtml() + "</span></div>";
}
/* v1.1.3 : plus de carte météo — un chip discret en en-tête, à droite de la ligne
   date/heure. Données et réglage ville conservés (clic sur le chip → édition). */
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
  /* v1.1.4 : chip un peu plus lisible (retour utilisateur : trop petit) */
  return '<a href="#" data-act="geo-edit" class="muted" style="color:inherit;font-size:.95rem" title="Changer la ville">' +
    w[1] + " <b>" + Math.round(S.wx.current.temperature_2m) + "°C</b> · " + w[0] + "</a>";
}
/* Récap 48h : tout ce qui démarre dans les 48h à partir de now(), ou période
   déjà commencée (jusqu'à sa date de fin). Sources : poubelles, crèche, évènements. */
function upcoming48() {
  const now = new Date();
  const horizon = new Date(now.getTime() + 48 * 3600 * 1000);
  const todayTs = new Date(); todayTs.setHours(0, 0, 0, 0);
  const out = [];
  /* poubelles : collecte le matin → J (aujourd'hui) ou J-1 (demain) */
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
  /* crèche : démarre dans les 48h, ou période en cours jusqu'à sa date de fin */
  crecheNext(12, S.config).forEach(c => {
    if (c.ongoing || c.days <= 1) {
      const meta = CRECHE_META[c.type] || { color: "#888", emoji: "📆" };
      /* v1.2.2 : tags copie conforme de la carte d'origine (même dayTag, même
         règle de couleur : couleur meta si ligne mise en avant, défaut sinon) */
      const tg = dayTag(c.days);
      out.push({
        key: "c-" + c.id, picto: meta.emoji, color: meta.color,
        when: c.start === c.end
          ? c.s.toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit" }) + (c.time ? " · " + c.time : "")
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
  /* évènements saisis : début dans les 48h à partir de now() */
  (S.config.events || []).forEach(e => {
    const ts = new Date(e.date + "T" + (e.time || "23:59")).getTime();
    if (isNaN(ts) || ts < now.getTime() || ts > horizon.getTime()) return;
    const d = new Date(ts);
    const isToday = d.toDateString() === now.toDateString();
    /* v1.2.2 (fix) : tag via dayTag selon l'écart calendairé réel (floor, pas round :
       un évènement aujourd'hui à 21 h doit rester « aujourd'hui ») — avant, tout
       évènement non-aujourd'hui dans les 48h était étiqueté « demain », même à
       +37 h (soit dans 2 jours calendaires). */
    const tg = dayTag(Math.floor((ts - todayTs) / 86400000));
    out.push({
      key: "e-" + e.date + "-" + e.title, picto: "📆", color: "#e879f9",
      when: d.toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit" }) + (e.time ? " · " + e.time : ""),
      label: e.title, tag: tg.txt, tagColor: tg.color,
      ongoing: isToday && !!e.time, startTs: ts,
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
    '<div class="small muted" style="opacity:.65;font-size:.65rem;margin-top:.3rem">évènements des 48 prochaines heures · poubelles, crèche et rdv</div>';
  }
  return panel("p-a-venir", "Bientôt (48h)", inner);
}
function coursesHtml() {
  const items = S.config.courses || [];
  const remaining = items.filter(c => !c.done).length;
  let inner = '<form class="flex gap2" data-act="add-course">' +
    '<input name="t" placeholder="Ajouter (ex : œufs)…" style="flex:1" autocomplete="off">' +
    '<button class="btn primary" type="submit" ' + (S.busy ? "disabled" : "") + ">+</button></form>";
  if (remaining > 0) inner += '<div class="small muted" style="margin:.4rem 0">' + remaining + " article" + (remaining > 1 ? "s" : "") + " à acheter</div>";
  items.forEach((c, i) => {
    /* v1.0.19 : bouton supprimer par ligne, hors du <label> pour ne pas cocher la case */
    inner += '<div class="flex list-row">' +
      '<label class="flex gap2' + (c.done ? " done" : "") + '" style="cursor:pointer;flex:1;min-width:0">' +
      '<input type="checkbox" data-act="toggle-course" data-i="' + i + '"' + (c.done ? " checked" : "") + ' style="accent-color:var(--primary);width:1rem;height:1rem">' +
      '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(c.text) + "</span>" +
      (!c.done ? '<span class="muted" style="opacity:.5">🛒</span>' : "") + "</label>" +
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
  let inner = '<form class="flex gap2" data-act="add-event">' +
    '<input name="t" placeholder="Rdv médecin 25/11 7h45 — ou « soirée demain 20h »" style="flex:1" autocomplete="off">' +
    '<button class="btn primary" type="submit" ' + (S.busy ? "disabled" : "") + ">+</button></form>" +
    (S.eventHint ? '<div class="small hint">' + esc(S.eventHint) + "</div>" : "");
  if (!items.length) inner += '<div class="muted small">Aucun événement à venir.</div>';
  const todayTs = new Date(); todayTs.setHours(0, 0, 0, 0);
  items.forEach(e => {
    const isPast = e.ts < todayTs.getTime();
    const isToday = new Date(e.ts).toDateString() === new Date().toDateString();
    const cls = isToday ? "item today" : isPast ? "item past" : "item plain";
    /* v1.2.2 : tag temporel partagé (modèle poubelles/crèche) — même calcul que le
       récap 48h ; les évènements passés restent sans tag (design : ils restent affichés) */
    const days = Math.floor((e.ts - todayTs.getTime()) / 86400000);
    const tg = isPast ? null : dayTag(days);
    inner += '<div class="' + cls + '">' + (isPast ? "✔️" : isToday ? "📌" : "📆") +
      ' <b style="font-variant-numeric:tabular-nums" class="small">' + new Date(e.ts).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" }) +
      (e.time ? " · " + e.time : "") + '</b><span class="small" style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(e.title) + "</span>" +
      (tg ? badge(tg.txt, tg.color) : "") +
      delBtn("event-del", { "data-d": e.date, "data-tm": e.time || "", "data-title": e.title }, "cet évènement") + "</div>";
  });
  return panel("p-events", "Événements à venir", inner);
}
function trashHtml() {
  /* 2 prochains relevés par défaut ; « voir plus » déplie une liste scrollable
     (hauteur max ~10rem) — indispensable dès qu'on charge une année entière   */
  const list = trashNext(S.trashExpanded ? 12 : 2, S.config);
  let inner = '<form class="flex gap2" data-act="add-trash">' +
    '<input name="t" placeholder="01/12 jaune — correction / ajout" autocomplete="off" style="flex:1">' +
    '<button class="btn primary" type="submit">+</button></form>' +
    (S.trashHint ? '<div class="small hint">' + esc(S.trashHint) + "</div>" : "");
  /* v1.2.0 (fix revue) : « missing data » ne remplace PLUS le formulaire d'ajout —
     sinon un config vide rendait le bootstrap impossible (aucune saisie possible). */
  if (!list.length) {
    inner += '<div class="muted small">missing data</div>';
  } else {
    let items = "";
    /* les collectes ont lieu le MATIN : le bac se sort la veille au soir */
    list.forEach(t => {
      const meta = TRASH_META[t.type] || { label: t.type, color: "#888", emoji: "🗑️" };
      const cls = t.days <= 1 ? "item today" : "item plain";
      const tg = dayTag(t.days);
      items += '<div class="' + cls + '" style="--row-accent:' + meta.color + ';margin-bottom:.2rem">' +
        "<span>" + meta.emoji + '</span><b class="small" style="font-variant-numeric:tabular-nums">' +
        t.d.toLocaleDateString("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit" }) + "</b>" +
        '<span class="small" style="font-weight:700;color:' + meta.color + ';flex:1;min-width:0">' + meta.label + "</span>" +
        badge(tg.txt, tg.color) +
        delBtn("trash-del", { "data-date": t.date, "data-type": t.type }, "cette collecte") + "</div>";
    });
    inner += moreBlock("trash-more", S.trashExpanded, items);
  }
  inner += '<div class="small muted" style="opacity:.65;font-size:.65rem;margin-top:.3rem">calendrier : config chiffré · format ligne : jj/mm jaune|marron</div>';
  return panel("p-trash", "Poubelles", inner);
}
/* Parse une ligne crèche au format unifié : date (jj/mm · jj/mm → jj/mm · jj/mm hh:mm)
   suivie du type au format texte (fermeture | evenement), puis du libellé.
   Ex : « 12/11 → 12/11 fermeture journée pédagogique » · « 09/12 14:00 evenement spectacle » */
function parseCrecheLine(input) {
  let s = " " + input.trim() + " ";
  let start = null, end = null, time;
  const mk = (dd, mm, yy) => new Date(yy ? parseInt(yy.length === 2 ? "20" + yy : yy, 10) : new Date().getFullYear(), parseInt(mm, 10) - 1, parseInt(dd, 10));
  const per = s.match(/\s(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*(?:->|→|à)\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/i);
  if (per) {
    start = mk(per[1], per[2], per[3]); end = mk(per[4], per[5], per[6]);
    s = s.replace(per[0], " ");
    if (!per[3] && start < new Date(new Date().setHours(0,0,0,0))) start.setFullYear(start.getFullYear() + 1);
    if (!per[6] && end < start) end.setFullYear(end.getFullYear() + 1);
  } else {
    const dm = s.match(/\s(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
    if (!dm) return null;
    start = mk(dm[1], dm[2], dm[3]); end = start;
    if (!dm[3] && start < new Date(new Date().setHours(0,0,0,0))) start.setFullYear(start.getFullYear() + 1);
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
    '<input name="t" placeholder="12/11 fermeture journée pédagogique" autocomplete="off" style="flex:1">' +
    '<button class="btn primary" type="submit">+</button></form>' +
    (S.crecheHint ? '<div class="small hint">' + esc(S.crecheHint) + "</div>" : "");
  /* v1.2.0 (fix revue) : « missing data » ne remplace PLUS le formulaire d'ajout —
     sinon un config vide rendait le bootstrap impossible (aucune saisie possible). */
  if (!list.length) {
    inner += '<div class="muted small">missing data</div>';
  } else {
    let items = "";
    list.forEach(c => {
      const meta = CRECHE_META[c.type] || { label: c.type, color: "#888", emoji: "📆" };
      const highlight = c.ongoing || c.days <= 1;
      /* période affichée : du 1er jour de fermeture au dernier jour inclus */
      const when = c.start === c.end
        ? crecheFmtDay(c.s) + (c.time ? " · " + c.time : "")
        : crecheFmtDay(c.s, { day: "2-digit", month: "2-digit" }) + " → " + c.e.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
      const tag = c.ongoing ? "<b>en cours</b>" : dayTag(c.days).txt;
      /* v1.1.5 : la ligne devient un conteneur flex avec le bouton principal (popup annotation)
         et le ✕ de suppression à droite — un bouton dans un bouton est du HTML invalide */
      items += '<div class="flex" style="margin-bottom:.2rem;align-items:stretch">' +
        '<button type="button" data-act="creche-open" data-id="' + esc(c.id) + '" class="item ' + (highlight ? "today" : "plain") + '"' +
        ' style="--row-accent:' + meta.color + ';flex:1;min-width:0;cursor:pointer;text-align:left;border:0;font:inherit;color:inherit">' +
        "<span>" + meta.emoji + '</span><b class="small" style="font-variant-numeric:tabular-nums">' + when + "</b>" +
        '<span class="small" style="font-weight:700;color:' + meta.color + ';flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(c.label) + "</span>" +
        (notes[c.id] ? ' <span title="annoté">📝</span>' : "") +
        '<span style="margin-left:auto">' + badge(tag, highlight ? meta.color : undefined) + "</span></button>" +
        delBtn("creche-del", { "data-id": c.id }, "cette ligne") + "</div>";
    });
    inner += moreBlock("creche-more", S.crecheExpanded, items);
  }
  inner += '<div class="small muted" style="opacity:.65;font-size:.65rem;margin-top:.3rem">clique un évènement pour annoter (sauvegarde chiffrée)</div>';
  return panel("p-creche", "Fermetures crèche", inner);
}
function crechePopupHtml() {
  const c = S.crechePopup;
  if (!c) return "";
  const meta = CRECHE_META[c.type] || { label: c.type, color: "#888", emoji: "📆" };
  const when = c.start === c.end
    ? c.s.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + (c.time ? " · " + c.time : "")
    : c.s.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + " → " + c.e.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
  return '<div class="overlay" id="creche-overlay">' +
    '<div class="card" style="max-width:28rem;width:100%">' +
    '<div class="flex gap2" style="align-items:center;margin-bottom:.6rem">' +
    "<span>" + meta.emoji + "</span><b>" + esc(c.label) + '</b><span class="small muted" style="margin-left:auto">' + when + "</span></div>" +
    '<form data-act="creche-note">' +
    '<textarea name="t" rows="4" placeholder="Contexte libre, ex : penser à vider le casier…" ' +
    'style="width:100%;background:var(--muted);border:1px solid var(--border);border-radius:.7rem;padding:.6rem;color:inherit;font:inherit;margin-bottom:.7rem;resize:vertical">' +
    esc(S.crecheDraft) + "</textarea>" +
    '<div class="flex gap2" style="justify-content:flex-end">' +
    '<button class="btn" type="button" data-act="creche-close">Annuler</button>' +
    '<button class="btn primary" type="submit">Enregistrer</button></div></form></div></div>';
}
function notesHtml() {
  const notes = S.config.notes || [];
  let inner = '<form class="flex gap2" data-act="add-note">' +
    '<select name="cat">' +
    '<option value="general">Général</option><option value="maison">Maison</option>' +
    '<option value="reseau">Réseau</option><option value="perso">Perso</option></select>' +
    '<input name="t" placeholder="Nouvelle note…" style="flex:1" autocomplete="off">' +
    '<button class="btn primary" type="submit" ' + (S.busy ? "disabled" : "") + ">+</button></form>";
  if (!notes.length) inner += '<div class="muted small">Aucune note.</div>';
  notes.forEach((n, i) => {
    const st = CAT_STYLE[n.cat] || CAT_STYLE.general;
    inner += '<div class="flex gap2 list-row">' +
      '<span class="cat" style="background:' + st[0] + ";color:" + st[1] + '">' + esc(n.cat) + "</span>" +
      '<span class="small" style="flex:1;min-width:0">' + esc(n.text) + "</span>" +
      /* v1.1.4 : bouton supprimer par entrée, comme Courses et Évènements */
      delBtn("note-del", { "data-i": i }, "cette note") + "</div>";
  });
  return panel("p-notes", "Pense-bête", inner);
}
function linksHtml() {
  const links = S.config.links || [];
  let inner = "";
  /* v1.1.4 : édition de la liste entière en texte libre, une ligne par lien */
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
  /* v1.2.3 : préserve la saisie en cours du champ mot de passe (valeur + type
     affiché) à travers les re-renders de l'écran cadenas (œil 👁, ouverture
     Paramètres, save-cred) — avant, le champ était reconstruit VIDE et le
     mot de passe tapé était perdu dès qu'un render survenait. */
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
    (ghOk() ? esc(S.cred.repo) : "") +
    ' · <a href="#" data-act="settings" style="color:inherit">Paramètres</a> · ' + APP_VERSION + "</div></div></div>";
}
function settingsHtml() {
  const c = S.cred || {};
  return '<div class="overlay" id="settings-overlay">' +
    '<div class="card" style="max-width:28rem;width:100%">' +
    '<div class="panel-title" style="margin-bottom:.6rem">Source GitHub</div>' +
    '<form data-act="save-cred">' +
    '<div class="field"><label>Dépôt (owner/nom-du-repo)</label><input name="repo" value="' + esc(c.repo) + '" placeholder="utilisateur/mon-depot"></div>' +
    '<div class="field"><label>Chemin du fichier chiffré</label><input name="path" value="' + esc(c.path) + '" placeholder="config/dashboard.enc"></div>' +
    '<div class="field"><label>Branche (vide = défaut)</label><input name="branch" value="' + esc(c.branch) + '" placeholder="main"></div>' +
    '<div class="field"><label>Jeton (fine-grained PAT, Contents : Read &amp; Write)</label><input name="token" type="password" value="' + esc(c.token) + '" placeholder="github_pat_…"></div>' +
    '<p class="small muted">Stockés uniquement dans le localStorage de cet appareil. Le dépôt doit être privé ; le jeton ne donne accès qu\'à ce dépôt.</p>' +
    '<div class="flex gap2" style="justify-content:flex-end">' +
    '<button class="btn" type="button" data-act="close-settings">Annuler</button>' +
    '<button class="btn primary" type="submit">Enregistrer</button></div></form></div></div>';
}

/* ================= rendu ================= */
function render() {
  document.title = "Dashboard famille";
  if (S.locked) {
    root.innerHTML = unlockHtml() + (S.showSettings ? settingsHtml() : "");
    /* v1.2.3 : le garde !S.unlockError évite la boucle infernale « pré-tirage
       échoue → render erreur → render relance le pré-tirage → … » : après un
       échec, le retry ne se fait que sur action (déverrouiller, F5). Et le
       succès du pré-tirage ne re-render PLUS l'écran cadenas — sur Android le
       clavier vient de s'ouvrir sur le champ mot de passe, le innerHTML async
       détruisait le champ focusé et refermait le clavier. */
    if (ghOk() && !S.cipherB64 && !S.busy && !S.unlockError) loadBlob().then(b64 => {
      if (S.cipherB64 && sessionPwd()) {
        /* F5 : si la session de l'onglet garde le mot de passe, re-deverrouillage auto */
        const pos = document.getElementById("pwd-field");
        if (pos) pos.value = sessionPwd();
        const form = pos ? pos.closest("form") : null;
        if (form) form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      } else if (!b64) {
        /* échec : le message d'erreur DOIT s'afficher (render justifié, une fois) */
        render();
      }
    });
    return;
  }
  const upcoming = upcoming48();
  root.innerHTML = headerHtml() + clockHtml() +
    rowHtml("#22c55e", "", upcomingHtml(upcoming)) +
    rowHtml("#f59e0b", "", coursesHtml()) +
    rowHtml("#e879f9", "", eventsHtml()) +
    rowHtml("#dc2626", "", trashHtml()) +
    rowHtml("#f472b6", "", crecheHtml()) +
    (S.crechePopup ? crechePopupHtml() : "") +
    rowHtml("#38bdf8", "",
      '<div class="grid2">' + notesHtml() + linksHtml() + "</div>") +
    (S.source === "demo" ? '<p class="small muted">Mode démo. Configure la source GitHub (bouton Source) : dépôt privé, chemin du fichier chiffré, jeton. Chaque appareil : une seule fois.</p>' : "") +
    '<footer id="dash-foot" class="muted small" style="margin:1.4rem 0 .4rem;text-align:center;opacity:.7">dashboard ' +
    APP_VERSION + (S.deploySha ? " · repo@" + S.deploySha : "") + "</footer>" +
    (S.showSettings ? settingsHtml() : "");
}

/* mutateur de la liste poubelles : la seule facon d'ecrire c.trash */
function withTrash(c, fn) {
  return Object.assign({}, c, { trash: fn(c.trash || []) });
}
/* ================= interactions =================
   Formalisme : une action (`data-act`) = une petite fonction nommee dans une table
   (CLICK / CHANGE / SUBMIT). Le routeur unique lit la table, appelle la fonction
   puis rend UNE fois. Les flux asynchrones (push GitHub, geocodage, meteo,
   deverrouillage) gerent leur propre rendu. Ajouter une action = ajouter une
   entree dans la table correspondante, rien d'autre. */

/* Fermeture d'un overlay par clic sur le fond (hors carte) */
function backdropClose(ev, sel, onClose) {
  if (ev.target.closest(sel) && !ev.target.closest(".card")) onClose();
}

/* --- actions "click" : (cible HTML) => etat mute --- */
const CLICK = {
  "toggle-pwd": () => {
    const f = document.getElementById("pwd-field");
    if (f) f.type = f.type === "password" ? "text" : "password";
  },
  "settings": () => { S.showSettings = true; },
  "close-settings": () => { S.showSettings = false; },
  /* retour a l'ecran cadenas : le mot de passe et le config clair ne restent pas */
  "lock": () => {
    S.pwd = null; setSessionPwd(null); S.locked = true;
    S.config = DEMO_CONFIG; S.source = "demo";
    S.syncState = "idle"; S.lastSync = null; S.wx = null;
    /* v1.2.0 (revue) : hints et erreurs résiduelles nettoyées aussi */
    S.wxErr = null; S.geoErr = null; S.eventHint = ""; S.trashHint = "";
    S.crecheHint = ""; S.unlockError = null;
    /* v1.2.1 : le polling n'a plus rien à tirer en mode verrouillé */
    stopPolling();
  },
  "refresh": () => doRefresh(),
  /* repli PAR CARTE (cle = data-card), persiste en localStorage */
  "fold": (t) => {
    S.folded[t.dataset.card] = !S.folded[t.dataset.card];
    save("dash-folded", S.folded);
  },
  "trash-more": () => { S.trashExpanded = !S.trashExpanded; },
  "creche-more": () => { S.crecheExpanded = !S.crecheExpanded; },
  "creche-open": (t) => {
    const c = crecheNext(12, S.config).find(x => x.id === t.dataset.id) || null;
    S.crechePopup = c;
    S.crecheDraft = (c && S.config.creche_notes && S.config.creche_notes[c.id]) || "";
  },
  "creche-close": () => { S.crechePopup = null; S.crecheDraft = ""; },
  /* v1.1.5 : suppression d'une ligne crèche par id, dans la liste qui la contient
     (creche OU creche_user), annotation creche_notes[id] purgée aussi */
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
  /* suppressions : bouton standardise delBtn() ;
     Courses = index (liste non triee) ; Evenements = identite (affichage trie) */
  "trash-del": (t) => editConfig(c => withTrash(c, items =>
    items.filter(x => !(x.date === t.dataset.date && x.type === t.dataset.type)))),
  /* v1.1.4 : suppression d'une note par index (liste non triée, ordre stable) */
  "note-del": (t) => editConfig(c => Object.assign({}, c, {
    notes: (c.notes || []).filter((x, k) => k !== parseInt(t.dataset.i, 10)) })),
  "links-edit": () => {
    S.linksEditing = true;
    S.linksDraft = (S.config.links || []).map(l => l.name + " | " + l.url).join("\n");
  },
  "links-cancel": () => { S.linksEditing = false; S.linksDraft = ""; },
  /* éditer les liens : une ligne par lien « Libellé | URL » ; remplace la liste entière */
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
    /* v1.1.5 (fix) : le template passe les valeurs BRUTES (esc, plus d'encodeURIComponent
       depuis le refacto v1.1.0) — le decodeURIComponent ici faisait échouer la suppression
       silencieusement, voire crasher sur un titre contenant « % ». */
    const d = t.dataset.d, tm = t.dataset.tm || "", ti = t.dataset.title;
    editConfig(c => Object.assign({}, c, {
      events: (c.events || []).filter(e => !(e.date === d && (e.time || "") === tm && e.title === ti)) }));
  },
};

/* --- actions "change" : (cible HTML) => etat mute --- */
const CHANGE = {
  "toggle-course": (t) => {
    const i = parseInt(t.dataset.i, 10);
    editConfig(c => Object.assign({}, c, {
      courses: (c.courses || []).map((it, k) => k === i ? Object.assign({}, it, { done: !it.done }) : it) }));
  },
};

/* --- actions "submit" : (FormData) => etat mute --- */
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
    S.showSettings = false; S.cipherB64 = null;
    S.deploySha = null; S.deployTried = false; /* repo@hash suit le nouveau depot */
    /* v1.2.3 : le pré-tirage ne re-rend plus l'écran cadenas (focus/clavier
       Android) ; en cas d'échec seulement, le message s'affiche (une fois,
       le garde !S.unlockError empêche la boucle). */
    loadBlob().then(b64 => { if (!b64) render(); });
    fetchDeploySha();
  },
  "add-course": (fd) => {
    const t = String(fd.get("t") || "").trim();
    if (t) editConfig(c => Object.assign({}, c, { courses: [].concat(c.courses || [], [{ text: t, done: false }]) }));
  },
  "add-trash": (fd) => {
    const raw = String(fd.get("t") || "").trim();
    const parsed = raw ? parseTrashLine(raw) : null;
    if (!parsed) { S.trashHint = "Format : jj/mm jaune — ou jj/mm marron (tri, om, pneus acceptés)"; return; }
    S.trashHint = "";
    editConfig(c => withTrash(c, items =>
      items.filter(x => !(x.date === parsed.date && x.type === parsed.type)).concat([parsed])));
  },
  "add-creche": (fd) => {
    const raw = String(fd.get("t") || "").trim();
    const parsed = raw ? parseCrecheLine(raw) : null;
    if (!parsed) { S.crecheHint = "Format : jj/mm type libellé · ou jj/mm → jj/mm fermeture libellé (type : fermeture ou evenement)"; return; }
    S.crecheHint = "";
    editConfig(c => Object.assign({}, c, { creche: [].concat(crecheAll(c).filter(x => x.id !== parsed.id), [parsed]) }));
  },
  "add-event": (fd) => {
    const t = String(fd.get("t") || "").trim();
    const parsed = t ? parseEventLine(t) : null;
    if (!parsed) { S.eventHint = "Format : « titre + date (25/11, demain…) + heure (7h45) » ; la date est obligatoire."; return; }
    S.eventHint = "";
    editConfig(c => Object.assign({}, c, { events: [].concat(c.events || [], [parsed]) }));
  },
  "add-note": (fd) => {
    const t = String(fd.get("t") || "").trim();
    const cat = String(fd.get("cat") || "general");
    if (t) editConfig(c => Object.assign({}, c, { notes: [].concat([{ cat: cat, text: t, done: false }], c.notes || []) }));
  },
  /* annotation d'un evenement creche : texte vide = annotation retiree */
  "creche-note": (fd) => {
    const txt = String(fd.get("t") || "").trim();
    const id = S.crechePopup ? S.crechePopup.id : null;
    if (id) editConfig(c => {
      const notes = Object.assign({}, c.creche_notes || {});
      if (txt) notes[id] = txt; else delete notes[id];
      return Object.assign({}, c, { creche_notes: notes });
    });
    S.crechePopup = null; S.crecheDraft = "";
  },
  "geo-search": (fd) => {
    const city = String(fd.get("city") || "").trim();
    if (city) searchCity(city);
  },
};

/* --- flux asynchrones nommes (gerent leur propre rendu) --- */

/* Rafraichir : pousse d'abord les saisies pas encore envoyees, puis re-pull.
   Jamais de re-pull qui ecraserait une edition locale non poussee. */
function doRefresh() {
  if (flushPendingWrite()) return; /* le push rend lui-meme a sa fin */
  loadBlob().then(b64 => {
    if (!b64) { if (S.unlockError) render(); return; } /* v1.2.3 : loadBlob ne rend plus lui-même */
    if (S.pwd) return decryptConfig(b64, S.pwd).then(c => {
      S.config = Object.assign({}, DEMO_CONFIG, c); S.source = "github"; S.locked = false;
      S.eventHint = "";
      S.lastSync = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }); /* v1.2.1 */
      fetchWeather();
      render(); /* v1.2.3 : le rendu de fin de Rafraîchir vit ici, plus dans loadBlob */
    });
  });
}

/* ================= polling 30 s (v1.2.1) ================= */
/* Auto-refresh du config chiffré toutes les 30 s — le vanilla n'en avait AUCUN
   (seulement chargement initial, unlock, bouton Rafraîchir, retry 409) : une
   modif poussée depuis un autre appareil n'apparaissait qu'au F5.
   GARDES, par ordre de priorité :
   1. verrouillé / sans mot de passe / sans creds → rien à tirer (stop) ;
   2. écriture locale en attente (S.dirtyTimer, debounce push ~1,5 s) → JAMAIS
      écraser une saisie soumise pas encore poussée ;
   3. push en cours (syncing/busy) → pas de re-GET concurrent ;
   4. popup crèche ou écran Paramètres ouverts → ne pas reconstruire le DOM
      sous les yeux de l'utilisateur ;
   5. focus dans un INPUT/TEXTAREA → le re-render écraserait le texte en cours
      de frappe (la valeur non soumise vit dans le champ, pas dans l'état).
   Si le sha n'a pas changé : mise à jour du badge SEULEMENT (pas de re-render,
   pour ne pas reset le scroll des listes en cours de lecture).               */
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
  if (S.dirtyTimer || S.busy || S.syncState === "syncing" || S.crechePopup || S.showSettings) return;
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
  } catch (e) { /* réseau indisponible : on retentera au prochain tick */ }
}

/* Deverrouillage : decryptage local, mot de passe memorise pour le F5 (session) */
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
      S.source = "github"; S.locked = false; S.unlockError = null; S.wx = null; S.eventHint = "";
      fetchDeploySha();
      fetchWeather();
      startPolling();
    }
  } catch (err) {
    S.unlockError = "Echec du deverrouillage [" + err.name + " | " + err.message + "]";
    console.error("deverrouillage:", err);
  } finally { S.busy = false; render(); }
}

/* --- routeurs : un listener par type d'evenement DOM, rien d'autre --- */
root.addEventListener("click", (ev) => {
  const t = ev.target.closest("[data-act]");
  if (!t) {
    backdropClose(ev, "#settings-overlay", () => { S.showSettings = false; });
    backdropClose(ev, "#creche-overlay", () => { S.crechePopup = null; S.crecheDraft = ""; });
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

render();
/* v1.2.5 : PWA — service worker network-first (l'icône plein écran s'installe
   depuis GitHub Pages et l'app se met à jour toute seule à chaque ouverture).
   Enregistré uniquement en HTTPS : en file:// le navigateur n'exécute pas de
   service worker et l'app reste pleinement fonctionnelle sans auto-update. */
if (typeof navigator !== "undefined" && navigator.serviceWorker && typeof location !== "undefined" && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(function () {});
}
