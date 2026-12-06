const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nf = n => n.toLocaleString('fr-FR');
const DEPS = { '01': 'Ain', '07': 'Ardèche', '26': 'Drôme', '38': 'Isère', '42': 'Loire', '69': 'Rhône', '73': 'Savoie', '74': 'Haute-Savoie',
  '43': 'Haute-Loire', '71': 'Saône-et-Loire', '21': 'Côte-d’Or', '05': 'Hautes-Alpes', '04': 'Alpes-de-Haute-Provence', '84': 'Vaucluse', '48': 'Lozère' };
const NOUVEAUX = ['21', '71', '43', '48', '84', '04', '05'];
const MG = { ZIP: 'Zone d\'intervention prioritaire (ZIP)', ZAC: 'Zone d\'action complémentaire (ZAC)', HZ: 'Hors zonage' };
const MK = { 1: 'Très sous-dotée', 2: 'Sous-dotée', 3: 'Intermédiaire', 4: 'Non prioritaire' };
const IDE = { 1: 'Très sous-dotée', 2: 'Sous-dotée', 3: 'Intermédiaire', 4: 'Très dotée', 5: 'Sur-dotée' };
const FRR = { plus: 'FRR+', socle: 'FRR', benef: 'FRR (ex-ZRR, bénéficiaire)', part: 'FRR en partie', bpart: 'FRR en partie (ex-ZRR)' };
const RAMP = ['#86b6ef', '#3987e5', '#1c5cab', '#0d366b']; // clair = faible, foncé = fort
const NONE = '#b9bfc4';
const byCode = new Map(DATA.communes.map(c => [c.code, c]));
const picks = new Map(PICKS.map(p => [p.code, p]));
const hopName = i => DATA.hopitaux[i].n;
const dec = n => n == null ? '—' : n.toFixed(1).replace('.', ',');
const hopMin = c => Math.min(c.ch ? c.ch[1] : 999, c.chu ? c.chu[1] : 999);
const min = x => x ? `${x[1]} min` : '—';
const mobile = () => matchMedia('(max-width:760px)').matches;
const pros = () => ({ mg: $('pMg').checked, mk: $('pMk').checked, ide: $('pIde').checked });
const sc = c => Math.max(0, Math.min(100, score(c, pros()).s + zoneAdj(c))); // score + bonus des zones de l'équipe
const scBucket = s => s >= 75 ? 3 : s >= 65 ? 2 : s >= 50 ? 1 : 0;
const P_DEF = { pMg: true, pMk: true, pIde: false }; // métiers comptés dans le score par défaut

// ---------- prix de l'immobilier (ventes DVF, calculés par outils/prix-dvf.js) ----------
const PX = window.PRIX?.c || {}, PREF = window.PRIX?.ref || {}, PYEARS = window.PRIX?.years?.join('-') ?? '';
const prix = (c, t) => PX[c.code]?.[t];
const eur = v => `${nf(Math.round(v))} €`;
const m2 = x => x ? `${nf(x.p)} €/m²` : '—';
const prixBucket = c => { const p = prix(c, 'm')?.p; return p == null ? null : p < 1800 ? 0 : p < 2500 ? 1 : p < 3300 ? 2 : 3; };

// ---------- favoris (gardés dans ce navigateur) ----------
const favs = new Set();
try { JSON.parse(localStorage.getItem('msp-favs') || '[]').forEach(c => byCode.has(c) && favs.add(c)); } catch { /* stockage indisponible */ }
const saveFavs = () => { try { localStorage.setItem('msp-favs', JSON.stringify([...favs])); } catch { /* idem */ } };
const heart = code => `<button class="heart" data-fav="${code}" aria-pressed="${favs.has(code)}" aria-label="${favs.has(code) ? 'Retirer des favoris' : 'Ajouter aux favoris'}" title="Favori">♥</button>`;
const store = (key, value) => { try { localStorage.setItem(key, value); } catch { /* stockage indisponible */ } };
const stored = key => { try { return localStorage.getItem(key); } catch { return null; } };

// ---------- suivi et notes par commune (gardés dans ce navigateur) ----------
const STATUTS = { etudier: 'À étudier', appeler: 'À appeler', appele: 'Appelée', visite: 'Visitée', ecarte: 'Écartée' };
let notes = {};
try { notes = JSON.parse(stored('msp-notes') || '{}') || {}; } catch { notes = {}; }
const saveNotes = () => store('msp-notes', JSON.stringify(notes));
const noteOf = code => notes[code] || {};
function setNote(code, patch) {
  const n = { ...noteOf(code), ...patch };
  if (!n.st) delete n.st;
  if (!n.txt) delete n.txt;
  if (!n.e) delete n.e;
  if (n.st || n.txt || n.e) notes[code] = { ...n, at: new Date().toISOString().slice(0, 10) };
  else delete notes[code];
  saveNotes();
  pushMine(code);
}

// ---------- base commune de l'équipe (voir equipe.js) ----------
const pushMine = code => {
  if (!Eq.me) return;
  const n = noteOf(code);
  Eq.save(code, { fav: favs.has(code), etoiles: n.e, statut: n.st, txt: n.txt })
    .then(() => { drawEqBox(); if ($('equipe').classList.contains('on')) equipeTab(); drawList(); drawMap(); })
    .catch(() => toast('Enregistrement en ligne impossible, réessayez'));
};
const others = code => (Eq.avis.get(code) || []).filter(a => a.user_id !== Eq.me?.id);
const teamFavs = code => (Eq.avis.get(code) || []).filter(a => a.fav);
const mem = id => Eq.membres.get(id) || { nom: '?', couleur: '#8a989f' };
const dot = id => `<span class="who" style="background:${esc(mem(id).couleur)}" title="${esc(mem(id).nom)}">${esc(mem(id).nom[0])}</span>`;
const stars = n => n ? `<span class="stars" title="${n} sur 5">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>` : '';
// connecté : mes favoris et notes en ligne font foi sur tous mes appareils (ordinateur, téléphone…)
const myAvis = () => new Map([...Eq.avis.values()].flat().filter(a => a.user_id === Eq.me.id).map(a => [a.code, a]));
let syncing = false; // pendant la connexion, le local n'a pas encore été envoyé : on n'y touche pas
function applyMine() {
  if (!Eq.me || Eq.mustChange() || syncing) return;
  const mine = myAvis();
  for (const code of [...favs]) if (!mine.get(code)?.fav) favs.delete(code); // retiré depuis un autre appareil
  for (const code of Object.keys(notes)) if (!mine.has(code)) delete notes[code];
  for (const [code, a] of mine) {
    if (!byCode.has(code)) continue;
    a.fav ? favs.add(code) : favs.delete(code);
    const n = { ...noteOf(code) };
    n.st = a.statut || undefined; n.txt = a.txt || undefined; n.e = a.etoiles || undefined;
    if (n.st || n.txt || n.e) notes[code] = { ...n, at: a.maj.slice(0, 10) }; else delete notes[code];
  }
  saveFavs(); saveNotes();
}
// à la connexion : ce que l'équipe a déjà de moi remplace le local ; le reste du local part en ligne
async function syncMine() {
  const mine = myAvis();
  for (const [code, a] of mine) {
    if (!byCode.has(code)) continue;
    a.fav ? favs.add(code) : favs.delete(code);
    const n = { ...noteOf(code) };
    n.st = a.statut || undefined; n.txt = a.txt || undefined; n.e = a.etoiles || undefined;
    if (n.st || n.txt || n.e) notes[code] = { ...n, at: a.maj.slice(0, 10) }; else delete notes[code];
  }
  saveFavs(); saveNotes();
  const local = new Set([...favs, ...Object.keys(notes)].filter(c => !mine.has(c)));
  for (const code of local) { const n = noteOf(code); await Eq.save(code, { fav: favs.has(code), etoiles: n.e, statut: n.st, txt: n.txt }).catch(() => {}); }
  if (local.size) toast(`${local.size} commune${local.size > 1 ? 's' : ''} de ce navigateur envoyée${local.size > 1 ? 's' : ''} à l’équipe`);
}
const stTag = code => { const st = noteOf(code).st; return st ? `<span class="tag st st-${st}">${STATUTS[st]}</span>` : ''; };
// ---------- domiciles de l'équipe et temps de trajet (OSRM, gardés dans ce navigateur) ----------
let homes = [];
try { homes = JSON.parse(stored('msp-homes') || '[]').filter(h => h && h.ll); } catch { homes = []; }
const saveHomes = () => store('msp-homes', JSON.stringify(homes));
const ready = () => homes.filter(h => h.t);
const teamMax = c => { const hs = ready(); return hs.length ? Math.max(...hs.map(h => h.t[c.code] ?? 999)) : null; };
const STE = window.TRAJ?.ste, ste = c => STE?.t[c.code]; // trajet fixe vers Saint-Étienne (précalculé)
const hm = m => m == null || m >= 999 ? '—' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
async function computeHome(h) {
  const list = DATA.communes, t = {};
  for (let i = 0; i < list.length; i += 290) {
    const part = list.slice(i, i + 290);
    const coords = [h.ll, ...part.map(c => c.p)].map(([la, lo]) => `${lo.toFixed(4)},${la.toFixed(4)}`).join(';');
    const res = await fetch(`https://router.project-osrm.org/table/v1/driving/${coords}?sources=0&annotations=duration`);
    if (!res.ok) throw new Error(res.status);
    const j = await res.json();
    j.durations[0].slice(1).forEach((s, k) => { t[part[k].code] = s == null ? 999 : Math.round(s / 60); });
    toast(`Trajets depuis ${h.nom} : ${Math.min(100, Math.round((i + part.length) / list.length * 100))} %`);
    await new Promise(r => setTimeout(r, 400));
  }
  h.t = t;
}
async function addHome(v) {
  if (homes.some(h => h.code === v.code)) return toast(`${v.nom} est déjà dans la liste`);
  const h = { code: v.code, nom: v.nom, ll: [v.centre.coordinates[1], v.centre.coordinates[0]] };
  homes.push(h);
  drawHomes();
  try { await computeHome(h); toast(`Trajets depuis ${h.nom} calculés`); }
  catch { homes = homes.filter(x => x !== h); toast('Calcul des trajets impossible pour l’instant, réessayez'); }
  saveHomes(); drawHomes(); render(); if (selected) select(byCode.get(selected));
}
function drawHomes() {
  $('homeList').innerHTML = homes.map((h, i) => `<span class="home">${esc(h.nom)}${h.t ? '' : ' <small>calcul…</small>'}<button type="button" data-unhome="${i}" aria-label="Retirer ${esc(h.nom)}">×</button></span>`).join('');
  $('hMaxWrap').hidden = !ready().length;
  const v = +$('hMax').value;
  $('hOut').textContent = v >= 120 ? 'sans limite' : `${v} min`;
}

const frDate = iso =>new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 2200);
}

// ---------- avantages / inconvénients calculés à partir des données ----------
function auto(c) {
  const pro = [], con = [];
  if (c.mg === 'ZIP') pro.push('Zone prioritaire médecins : aides à l\'installation les plus élevées');
  else if (c.mg === 'ZAC') pro.push('Zone complémentaire médecins : aides plus limitées');
  else if (c.mg === 'HZ') con.push('Hors zonage médecins : pas d\'aide liée au zonage');
  if (c.frr === 'part' || c.frr === 'bpart') pro.push('Classée FRR en partie seulement : l\'exonération d\'impôt dépend de l\'adresse exacte');
  else if (c.frr) pro.push('Classée FRR : exonération d\'impôt sur les bénéfices possible (sous conditions)');
  if (c.amg != null) {
    if (c.amg < 2.5) pro.push(`Très peu de généralistes accessibles (${dec(c.amg)} contre ${dec(DATA.ref.amg)} en moyenne) : patientèle assurée`);
    else if (c.amg > 4.2) con.push(`Offre de généralistes déjà supérieure à la moyenne (${dec(c.amg)} contre ${dec(DATA.ref.amg)})`);
    const old = c.amg ? 1 - c.amg60 / c.amg : 0;
    if (old >= 0.3) pro.push(`${Math.round(old * 100)} % de l'accès vient de médecins de plus de 60 ans : patientèles à reprendre (mais charge à prévoir)`);
  }
  if (c.mk === 1 || c.mk === 2) pro.push(`Kinés : zone ${MK[c.mk].toLowerCase()}`);
  if (c.mk === 4) con.push('Kinés : zone non prioritaire, conventionnement libéral limité');
  if (c.ide === 1 || c.ide === 2) pro.push(`Infirmiers : zone ${IDE[c.ide].toLowerCase()}`);
  if (c.ide === 4) con.push('Infirmiers : zone très dotée');
  if (c.ide === 5) con.push('Infirmiers : zone sur-dotée, installation libérale très limitée');

  const t = hopMin(c);
  if (t <= 20) pro.push(`Hôpital tout proche (${t} min)`);
  else if (t > 30) con.push(`Premier hôpital à ${t} min`);
  if (c.chu && c.chu[1] <= 40) pro.push(`CHU à ${c.chu[1]} min`);
  else if (c.chu && c.chu[1] > 60) con.push(`CHU loin (${c.chu[1]} min)`);

  if (c.bassin >= 15000) pro.push(`Bassin de population important (${nf(c.bassin)} habitants à moins de 8 km)`);
  else if (c.bassin < 6000) con.push(`Petit bassin (${nf(c.bassin)} habitants à moins de 8 km)`);
  if (c.age >= 1.06) pro.push('Population plus âgée que la moyenne : forte demande de suivi et de domicile');

  if (c.msp.length) con.push(`Maison de santé déjà présente : ${c.msp.join(', ')}`);
  else if (!c.mspNear || c.mspNear[1] >= 8) pro.push('Aucune maison de santé recensée à moins de 8 km');
  else if (c.mspNear[1] <= 5) con.push(`Maison de santé à environ ${c.mspNear[1]} km (${c.mspNear[2]})`);
  if (!c.ph) con.push('Pas de pharmacie recensée dans la commune');
  const x = EX[c.code] || {};
  if (x.m === 'totalité') con.push('Zone de montagne : routes parfois difficiles l’hiver, trajets plus longs que ceux affichés');
  if (x.cl?.ath10) pro.push(`${plur(x.cl.ath10, 'club d’athlétisme', 'clubs d’athlétisme')} à moins de 10 km : patientèle de coureurs`);
  if (x.v && !x.v.col && x.v.colD > 15) con.push(`Collège le plus proche à ${dec(x.v.colD)} km`);
  const pm = prix(c, 'm'), ref = PREF[c.d]?.m;
  if (pm && ref) {
    const d = Math.round((pm.p / ref - 1) * 100);
    if (d <= -15) pro.push(`Maisons ${-d} % moins chères que la moyenne du département (${nf(pm.p)} €/m²)`);
    else if (d >= 20) con.push(`Maisons ${d} % plus chères que la moyenne du département (${nf(pm.p)} €/m²)`);
  }
  return { pro, con };
}
const list = (cls, items) => items.length ? `<ul class="${cls}">${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : '<p class="sub">Rien de notable.</p>';

// ---------- carte ----------
const map = L.map('map', { preferCanvas: true, zoomSnap: 0.5 });
const tiles = (url, o) => L.tileLayer(url, o);
const BASES = {
  osm: () => [tiles('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' })],
  clair: () => [
    tiles('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 19, attribution: 'Fond © Esri, HERE, Garmin, © OpenStreetMap' }),
    tiles('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 19 }),
  ],
  topo: () => [tiles('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { subdomains: 'abc', maxNativeZoom: 17, maxZoom: 19, attribution: '© OpenStreetMap, SRTM, style © OpenTopoMap (CC-BY-SA)' })],
  sat: () => [
    tiles('https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
      { maxZoom: 19, attribution: 'Photographies aériennes © IGN' }),
    tiles('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 19 }),
  ],
};
let baseLayer = null;
function setBase(name) {
  if (!BASES[name]) name = 'osm';
  baseLayer?.remove();
  baseLayer = L.layerGroup(BASES[name]()).addTo(map);
  $('base').value = name;
  store('msp-fond', name);
}
setBase(stored('msp-fond'));
map.fitBounds(L.latLngBounds(DATA.communes.map(c => c.p)), { padding: [10, 10] });
// bouton « voir tous les résultats » sous le zoom
L.Control.Fit = L.Control.extend({
  options: { position: 'topleft' },
  onAdd() {
    const div = L.DomUtil.create('div', 'leaflet-bar');
    div.innerHTML = '<a href="#" class="fit-btn" role="button" title="Cadrer sur les communes de la liste" aria-label="Cadrer sur les communes de la liste"><svg><use href="#i-fit"/></svg></a>';
    L.DomEvent.disableClickPropagation(div);
    L.DomEvent.on(div, 'click', e => { L.DomEvent.preventDefault(e); fitResults(); });
    return div;
  },
});
new L.Control.Fit().addTo(map);
function fitResults() {
  if (!rows.length) return toast('Aucune commune à montrer');
  map.fitBounds(L.latLngBounds(rows.map(r => r.c.p)), { padding: [40, 40], maxZoom: 11 });
}
const dots = L.layerGroup().addTo(map), marks = L.layerGroup().addTo(map);
const ring = L.circleMarker([0, 0], { radius: 15, color: '#10222b', weight: 3, fill: false, interactive: false });
const divIcon = (cls, html, size) => L.divIcon({ className: cls, html, iconSize: [size, size] });
const hospLayer = type => L.layerGroup(DATA.hopitaux.filter(h => h.t === type).map(h => L.marker(h.p, {
  icon: divIcon(`hosp-icon ${type.toLowerCase()}`, type, type === 'CHU' ? 34 : 20),
  zIndexOffset: type === 'CHU' ? 900 : 500, title: h.n, alt: h.n,
}).bindTooltip(`<b>${type}</b> · ${esc(h.n)}`)));
const layers = {
  lChu: hospLayer('CHU'),
  lCh: hospLayer('CH'),
  lMsp: L.layerGroup(DATA.msp.map(m => L.marker([m[0], m[1]], { icon: divIcon('msp-icon', '+', 13) }).bindTooltip(esc(m[2])))),
};

// noms des grandes villes, au-dessus des badges d'hôpitaux et des points
const EX = window.EXTRA?.c || {}, ex = c => EX[c.code] || {};
map.createPane('labels').style.zIndex = 640;
map.getPane('labels').style.pointerEvents = 'none';
const cityLayer = L.layerGroup().addTo(map);
function drawCities() {
  cityLayer.clearLayers();
  if (!$('lVilles').checked) return;
  const z = map.getZoom(), minPop = z < 7 ? 150000 : z < 8 ? 60000 : z < 9 ? 25000 : 12000;
  const bounds = map.getBounds().pad(0.1), placed = [];
  for (const [nom, lat, lon, pop] of window.EXTRA?.villes || []) { // du plus peuplé au moins peuplé
    if (pop < minPop || !bounds.contains([lat, lon])) continue;
    const big = pop >= 100000, pt = map.latLngToContainerPoint([lat, lon]);
    const w = nom.length * (big ? 10.5 : 7) / 2 + 6, h = big ? 11 : 9;
    if (placed.some(b => Math.abs(b.x - pt.x) < b.w + w && Math.abs(b.y - pt.y) < b.h + h)) continue;
    placed.push({ x: pt.x, y: pt.y, w, h });
    L.marker([lat, lon], { pane: 'labels', interactive: false, keyboard: false,
      icon: L.divIcon({ className: `city-label${big ? ' big' : ''}`, html: `<span>${esc(nom)}</span>`, iconSize: null }) }).addTo(cityLayer);
  }
}

function bucket(c, mode, s) {
  if (mode === 'frr') return c.frr ? { part: 0, bpart: 0, benef: 1, socle: 2, plus: 3 }[c.frr] : null;
  if (mode === 'prix') return prixBucket(c);
  return scBucket(s);
}
// aplats : rampe plus étalée que celle des points, pour séparer les niveaux voisins
const ZRAMP = ['#d6e6f8', '#94bdee', '#3d84da', '#0b2f60'];
// niveau de besoin d'une zone (0 faible, 3 fort), pour les aplats
const zoneLevel = {
  mg: v => ({ ZIP: 3, ZAC: 2, HZ: 0 })[v] ?? null,
  mk: v => v ? 4 - v : null,
  ide: v => v ? [3, 2, 1, 0, 0][v - 1] : null,
};
const LEGENDS = {
  score: [['Moins de 50', '50 à 64', '65 à 74', '75 et plus'], null],
  mg: [['Hors zonage', null, 'ZAC', 'ZIP'], 'Non renseigné'],
  mk: [['Non prioritaire', 'Intermédiaire', 'Sous-dotée', 'Très sous-dotée'], 'Non renseigné'],
  ide: [['Très ou sur-dotée', 'Intermédiaire', 'Sous-dotée', 'Très sous-dotée'], 'Non renseigné'],
  frr: [['En partie', 'Ex-ZRR', 'FRR', 'FRR+'], 'Non classée'],
  prix: [['Moins de 1 800 €/m²', '1 800 à 2 499', '2 500 à 3 299', '3 300 et plus'], 'Pas de données'],
};
const ZONE_TITLES = { mg: 'Zonage médecins (fond)', mk: 'Zonage kinés (fond)', ide: 'Zonage infirmiers (fond)' };
function swatches(mode) {
  const zone = $('zone').value, [labels, none] = LEGENDS[zone || mode];
  const item = (color, label) => `<span><span class="dot${zone ? ' square' : ''}" style="background:${color}"></span>${label}</span>`;
  $('swatches').innerHTML = (zone ? `<b>${ZONE_TITLES[zone]}</b>` : '') +
    labels.map((l, i) => l ? item((zone ? ZRAMP : RAMP)[i], l) : '').join('') + (none ? item(NONE, none) : '') +
    (zone ? '<small>Points blancs : communes candidates, plus gros = meilleur score.</small>' : '');
  $('colorByWrap').hidden = !!zone;
}

// ---------- cartes de zonage (aplats), chargées à la première demande ----------
let zoneLayer = null, zonePolys = null;
function loadZones() {
  return window.ZONES ? Promise.resolve() : new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = 'zones.js?v=5';
    s.onload = ok;
    s.onerror = () => { s.remove(); ko(); };
    document.head.append(s);
  });
}
async function drawZones() {
  const mode = $('zone').value;
  if (!mode) { zoneLayer?.remove(); drawMap(); return; }
  try {
    if (!window.ZONES) { toast('Chargement de la carte de zonage…'); await loadZones(); }
  } catch {
    $('zone').value = '';
    toast('Carte de zonage indisponible, réessayez');
    return;
  }
  if (!zonePolys) {
    zonePolys = ZONES.map(z => {
      const [code, name, mg, mk, ide, geometry] = z;
      const poly = L.polygon(geometry, { color: '#fff', weight: .6, fillOpacity: .72 })
        .bindTooltip(`<b>${esc(name)}</b><br>Médecins : ${mg ?? '—'}<br>Kinés : ${MK[mk] ?? '—'}<br>Infirmiers : ${IDE[ide] ?? '—'}`, { sticky: true })
        .on('click', e => zPicking() ? zClick(e.latlng) : byCode.has(code) ? select(byCode.get(code)) : toast(`${name} : hors des communes candidates`));
      return { poly, mg, mk, ide };
    });
    zoneLayer = L.layerGroup(zonePolys.map(z => z.poly));
  }
  if ($('zone').value !== mode) return; // l'utilisateur a changé entre-temps
  for (const z of zonePolys) {
    const level = zoneLevel[mode](z[mode]);
    z.poly.setStyle({ fillColor: level == null ? NONE : ZRAMP[level] });
  }
  zoneLayer.addTo(map);
  drawMap(); // les points sont redessinés après les aplats, donc au-dessus
}

// ---------- zones souhaitées par l'équipe (table zones, voir equipe.js) ----------
const NIVEAUX = { adore: 'J’adore', ok: 'Pourquoi pas', non: 'Surtout pas' };
map.createPane('eqzones').style.zIndex = 380; // sous les points des communes
map.getPane('eqzones').style.pointerEvents = 'none';
const zoneRenderer = L.svg({ pane: 'eqzones' });
const eqZoneLayer = L.layerGroup().addTo(map), zDraftLayer = L.layerGroup().addTo(map);
let zShow = stored('msp-zshow') !== '0', zNeed = stored('msp-zneed') || 'tous', zScore = stored('msp-zscore') !== '0';
const zDraft = { lvl: 'adore', kind: 'cercle', centre: null, rayon: 20, nom: '' };
let zTrace = null, zSug = [], zDone = false, zPan = false, zPen = null, zMode = 'libre'; // zMode : 'libre' (main levée) ou 'points' (coin par coin) // tracé à main levée : points, terminé, carte déplaçable, trait en cours
const kmBetween = (a, b) => { const k = Math.PI / 180, x = (b[1] - a[1]) * k * Math.cos((a[0] + b[0]) / 2 * k), y = (b[0] - a[0]) * k; return Math.hypot(x, y) * 6371; };
function inPoly([la, lo], pts) {
  let ins = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [yi, xi] = pts[i], [yj, xj] = pts[j];
    if ((yi > la) !== (yj > la) && lo < (xj - xi) * (la - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
const inZone = (c, z) => z.pts ? inPoly(c.p, z.pts) : kmBetween(c.p, [z.lat, z.lon]) <= z.rayon;
// zones qui contiennent chaque commune, recalculées quand la liste des zones change
let zCache = new Map(), zCacheOf = null;
function zonesAt(code) {
  if (!Eq.me) return [];
  if (zCacheOf !== Eq.zones) {
    zCacheOf = Eq.zones; zCache = new Map();
    for (const z of Eq.zones) for (const c of DATA.communes) if (inZone(c, z)) (zCache.get(c.code) || zCache.set(c.code, []).get(c.code)).push(z);
  }
  return zCache.get(code) || [];
}
const zVoters = () => new Set(Eq.zones.filter(z => z.niveau !== 'non').map(z => z.user_id));
// « Dans nos zones » : dans les zones positives de tous ceux qui en ont tracé (ou d'au moins 2, ou 1), jamais dans une zone « surtout pas »
function inOurZones(c) {
  const zs = zonesAt(c.code);
  if (!zs.length || zs.some(z => z.niveau === 'non')) return false;
  const who = new Set(zs.map(z => z.user_id)), voters = zVoters().size;
  return who.size >= Math.min(zNeed === 'tous' ? voters : +zNeed, voters);
}
// bonus au score : +5 par personne qui adore la zone (+10 au plus), −15 dans une zone « surtout pas »
function zoneAdj(c) {
  if (!zScore || !Eq.me || !Eq.zones.length) return 0;
  const zs = zonesAt(c.code);
  if (zs.some(z => z.niveau === 'non')) return -15;
  return Math.min(10, 5 * new Set(zs.filter(z => z.niveau === 'adore').map(z => z.user_id)).size);
}
const zStyle = (col, lvl) => ({ renderer: zoneRenderer, interactive: false, color: lvl === 'non' ? '#b4232c' : col, weight: lvl === 'adore' ? 2.5 : 1.8,
  dashArray: lvl === 'ok' ? '8 6' : lvl === 'non' ? '2 7' : null, fillColor: lvl === 'non' ? '#b4232c' : col, fillOpacity: lvl === 'non' ? .1 : lvl === 'adore' ? .16 : .07 });
const zShape = (z, style) => z.pts ? L.polygon(z.pts, style) : L.circle([z.lat, z.lon], { ...style, radius: z.rayon * 1000 });
function drawEqZones() {
  eqZoneLayer.clearLayers();
  if (!zShow || !Eq.me) return;
  for (const z of Eq.zones) {
    const st = zStyle(mem(z.user_id).couleur, z.niveau), on = zView === 'zone' && zOpenId === z.id && !$('zpanel').hidden;
    zShape(z, on ? { ...st, weight: 4.5, fillOpacity: st.fillOpacity + .12 } : st).addTo(eqZoneLayer);
  }
}
// brouillon : cercle ou forme en cours, en pointillés
function drawDraft() {
  zDraftLayer.clearLayers();
  const st = { ...zStyle(Eq.me?.couleur || '#0d4f5c', zDraft.lvl), dashArray: '4 4', weight: 2.5 };
  if (zTrace) {
    if (zTrace.length > 1) (zDone ? L.polygon(zTrace, { ...st, dashArray: null, weight: 3 }) : L.polyline(zTrace, { ...st, dashArray: null, weight: 3.5, fill: false })).addTo(zDraftLayer);
    if (zMode === 'points' && !zDone) zTrace.forEach((p, i) => L.circleMarker(p, { renderer: zoneRenderer, interactive: false, radius: i === 0 && zTrace.length > 2 ? 8 : 5,
      color: '#10222b', weight: 2, fillColor: i === 0 && zTrace.length > 2 ? '#0a7a3f' : '#fff', fillOpacity: 1 }).addTo(zDraftLayer));
  } else if (zDraft.centre && !$('zpanel').hidden) L.circle([zDraft.centre.lat, zDraft.centre.lon], { ...st, radius: zDraft.rayon * 1000 }).addTo(zDraftLayer);
}
const zPicking = () => !!zTrace || (!$('zpanel').hidden && zView === 'ajout' && zDraft.kind === 'cercle');
let zLast = 0;
// clic sur la carte (ou sur un point) pendant que « Nos zones » est ouvert : centre du cercle ou coin de la forme
function zClick(ll, c) {
  if (Date.now() - zLast < 120) return;
  zLast = Date.now();
  const p = c ? c.p : [ll.lat, ll.lng];
  if (zTrace) { // main levée : tout se fait au doigt (voir plus bas) ; point par point : chaque clic pose un coin
    if (zMode !== 'points' || zDone) return;
    if (zTrace.length > 2 && map.latLngToContainerPoint(zTrace[0]).distanceTo(map.latLngToContainerPoint(p)) < 20) { zDone = true; drawDraft(); zBar(); return; }
    zTrace.push([+p[0].toFixed(5), +p[1].toFixed(5)]); drawDraft(); zBar(); return;
  }
  if (!c) { // commune candidate la plus proche, pour donner un nom au point
    let best = null, d = 6;
    for (const o of DATA.communes) { const k = kmBetween(p, o.p); if (k < d) { d = k; best = o; } }
    c = best;
  }
  zDraft.centre = { lat: +p[0].toFixed(5), lon: +p[1].toFixed(5), nom: c ? c.n : 'Point choisi' };
  zPanel(); drawDraft(); zFitDraft();
}
// montre tout le cercle en cours, à côté du panneau
function zFitDraft() {
  const c = zDraft.centre;
  if (!c) return;
  const k = zDraft.rayon / 111.2, w = k / Math.cos(c.lat * Math.PI / 180);
  map.fitBounds([[c.lat - k, c.lon - w], [c.lat + k, c.lon + w]], mobile() ? { paddingTopLeft: [20, 60], paddingBottomRight: [20, map.getSize().y * .6] } : { paddingTopLeft: [480, 40], paddingBottomRight: [40, 40] });
}
function zFinish() {
  if (!zTrace || !zDone) return;
  const pts = zTrace;
  zStopTrace(); $('zpanel').hidden = false; zView = 'liste';
  zSave({ nom: zDraft.nom || 'Zone dessinée', niveau: zDraft.lvl, pts });
}
// ---------- tracé à main levée : on dessine le contour d'un seul trait ----------
function zStartTrace(mode) {
  zMode = mode; zTrace = []; zDone = false; zPan = false; zPen = null;
  $('zpanel').hidden = true; closePanel(); map.closePopup();
  if (mode === 'libre') { map.dragging.disable(); map.getContainer().classList.add('drawing'); }
  else map.getContainer().classList.add('pointing');
  zBar(); drawDraft();
}
function zStopTrace() {
  zTrace = null; zDone = false; zPan = false; zPen = null;
  map.dragging.enable(); map.getContainer().classList.remove('drawing', 'pointing');
  zBar(); drawDraft();
}
function zSetPan(on) {
  zPan = on;
  on ? map.dragging.enable() : map.dragging.disable();
  map.getContainer().classList.toggle('drawing', !on && !zDone);
  zBar();
}
// garde au plus 200 points (limite de la base), régulièrement répartis
const zThin = pts => pts.length <= 200 ? pts : pts.filter((_, i) => i % Math.ceil(pts.length / 200) === 0);
(() => {
  const el = map.getContainer();
  const ll = e => { const p = map.mouseEventToLatLng(e); return [+p.lat.toFixed(5), +p.lng.toFixed(5)]; };
  el.addEventListener('pointerdown', e => {
    if (!zTrace || zMode !== 'libre' || zDone || zPan || e.target.closest('.leaflet-control, .zbar')) return;
    if (!e.isPrimary) { zPen = null; zTrace = []; drawDraft(); return; } // deux doigts : on laisse zoomer
    e.preventDefault(); e.stopPropagation();
    try { el.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
    zPen = { id: e.pointerId, last: map.mouseEventToContainerPoint(e) };
    zTrace = [ll(e)]; drawDraft();
  }, true);
  el.addEventListener('pointermove', e => {
    if (!zPen || e.pointerId !== zPen.id) return;
    e.preventDefault();
    const pt = map.mouseEventToContainerPoint(e);
    if (pt.distanceTo(zPen.last) < 5) return;
    zPen.last = pt; zTrace.push(ll(e)); drawDraft();
  }, true);
  const end = e => {
    if (!zPen || e.pointerId !== zPen.id) return;
    zPen = null;
    const px = zTrace.map(p => map.latLngToContainerPoint(p)), xs = px.map(p => p.x), ys = px.map(p => p.y);
    if (zTrace.length < 6 || Math.max(...xs) - Math.min(...xs) < 25 || Math.max(...ys) - Math.min(...ys) < 25) {
      zTrace = []; drawDraft(); toast('Trait trop petit : dessinez le tour complet de la zone'); return;
    }
    zTrace = zThin(zTrace); zDone = true;
    map.getContainer().classList.remove('drawing');
    drawDraft(); zBar();
  };
  el.addEventListener('pointerup', end, true);
  el.addEventListener('pointercancel', end, true);
})();
// ouvre la fiche d'une zone (depuis la liste, la carte ou la discussion)
function zShowZone(id) {
  const z = Eq.zones.find(x => x.id === id);
  if (!z) return toast('Cette zone n’existe plus');
  if (!$('carte').classList.contains('on')) tab('carte');
  setView('map'); map.closePopup();
  zView = 'zone'; zOpenId = id;
  if (!zShow) { zShow = true; store('msp-zshow', '1'); }
  zOpen(true); drawEqZones();
  const k = (z.rayon || 0) / 111.2, w = k / Math.cos((z.lat || 0) * Math.PI / 180);
  map.fitBounds(z.pts ? L.latLngBounds(z.pts) : [[z.lat - k, z.lon - w], [z.lat + k, z.lon + w]],
    mobile() ? { paddingTopLeft: [20, 60], paddingBottomRight: [20, map.getSize().y * .6] } : { paddingTopLeft: [480, 40], paddingBottomRight: [40, 40] });
}
function zBar() {
  $('zbar').hidden = !zTrace;
  if (!zTrace) return;
  const lvl = `<span class="tag z-${zDraft.lvl}">${NIVEAUX[zDraft.lvl]}</span>`;
  const n = zTrace.length;
  if (zMode === 'points') {
    $('zbar').innerHTML = zDone
      ? `<div class="zbar-t"><b>✓ Zone fermée ${lvl}</b><span>${n} points. Elle vous convient ?</span></div>
        <div class="zbar-b"><button type="button" data-ztrace="cancel">Annuler</button><button type="button" data-ztrace="reopen">↶ Modifier</button>
        <button type="button" class="primary" data-ztrace="done">✓ Enregistrer</button></div>`
      : `<div class="zbar-t"><b>📍 Point par point ${lvl}</b><span>${n === 0 ? 'Touchez la carte pour poser le premier point. Vous pouvez déplacer et zoomer la carte entre deux points.'
          : n < 3 ? `${n} point${n > 1 ? 's' : ''} posé${n > 1 ? 's' : ''}, encore ${3 - n} au moins.` : `${n} points. Touchez le point vert ou « Terminer » pour fermer la zone.`}</span></div>
        <div class="zbar-b"><button type="button" data-ztrace="cancel">Annuler</button>
        <button type="button" data-ztrace="undo" ${n ? '' : 'disabled'}>↶ Retour</button>
        <button type="button" class="primary" data-ztrace="close" ${n > 2 ? '' : 'disabled'}>✓ Terminer</button></div>`;
    return;
  }
  $('zbar').innerHTML = zDone
    ? `<div class="zbar-t"><b>✓ Zone dessinée ${lvl}</b><span>Elle vous convient ?</span></div>
      <div class="zbar-b"><button type="button" data-ztrace="cancel">Annuler</button><button type="button" data-ztrace="redo">↺ Recommencer</button>
      <button type="button" class="primary" data-ztrace="done">✓ Enregistrer</button></div>`
    : zPan
    ? `<div class="zbar-t"><b>✋ Déplacez ou zoomez la carte</b><span>puis reprenez le dessin.</span></div>
      <div class="zbar-b"><button type="button" data-ztrace="cancel">Annuler</button><button type="button" class="primary" data-ztrace="draw">✏️ Reprendre le dessin</button></div>`
    : `<div class="zbar-t"><b>✏️ Dessinez le contour ${lvl}</b><span>D’un seul trait, au doigt ou à la souris, comme avec un crayon. La zone se ferme toute seule quand vous lâchez.</span></div>
      <div class="zbar-b"><button type="button" data-ztrace="cancel">Annuler</button><button type="button" data-ztrace="pan">✋ Déplacer la carte</button></div>`;
}
// commentaires d'une zone
const zComm = id => Eq.msgs.filter(m => m.zone_id === id);
const zFresh = id => zComm(id).some(m => m.user_id !== Eq.me?.id && m.cree > lastSeen());
let zView = 'liste', zOpenId = null;
function zPanel() {
  const el = $('zpanel');
  if (el.hidden) return;
  const a = document.activeElement;
  if (a && el.contains(a) && a.matches('input[type=search],input[type=text],textarea') && a.value) return; // ne pas effacer la frappe
  const close = '<button type="button" class="icon-btn" data-zclose aria-label="Fermer">✕</button>';
  const back = '<button type="button" class="zback" data-zview="liste">‹ Toutes les zones</button>';
  if (!Eq.me) { el.innerHTML = `<header><b>Nos zones</b>${close}</header><p>Chacun trace sur la carte où il aimerait s’installer, et le site montre où vos envies se recoupent. Les zones sont partagées : connectez-vous d’abord.</p><button class="primary" data-tab="equipe">Se connecter</button>`; return; }
  const z = zView === 'zone' && Eq.zones.find(x => x.id === zOpenId);
  if (zView === 'zone' && !z) zView = 'liste';

  if (zView === 'ajout') {
    const ctr = zDraft.centre, cercle = zDraft.kind === 'cercle';
    el.innerHTML = `<header>${back}${close}</header>
      <h3>Nouvelle zone</h3>
      <p class="zstep"><span>1</span>Votre envie pour cet endroit</p>
      <div class="seg zlvl" role="group" aria-label="Envie">${Object.entries(NIVEAUX).map(([k, v]) => `<button type="button" class="z-${k}" data-zlvl="${k}" aria-pressed="${zDraft.lvl === k}">${v}</button>`).join('')}</div>
      <p class="zstep"><span>2</span>Sa forme</p>
      <div class="zkind" role="group" aria-label="Forme">
        <button type="button" data-zkind="cercle" aria-pressed="${cercle}"><b>◯ Cercle</b><small>autour d’une commune</small></button>
        <button type="button" data-zkind="forme" aria-pressed="${zDraft.kind === 'forme'}"><b>✏️ À main levée</b><small>d’un seul trait</small></button>
        <button type="button" data-zkind="points" aria-pressed="${zDraft.kind === 'points'}"><b>📍 Point par point</b><small>coin par coin</small></button></div>
      ${cercle ? `<p class="zstep"><span>3</span>Le centre et la taille</p>
        <div class="zadd">
          <input type="search" id="zQ" placeholder="Chercher une commune…" autocomplete="off" aria-label="Centre de la zone">
          <ul id="zSug" hidden></ul>
          <p class="zctr">${ctr ? `Centre : <b>${esc(ctr.nom)}</b> <button type="button" class="link" data-zctr0>changer</button>` : '… ou <b>touchez la carte</b> à l’endroit voulu.'}</p>
          <label class="field">Rayon : <output id="zROut">${zDraft.rayon} km</output><input type="range" id="zR" min="5" max="60" step="5" value="${zDraft.rayon}"></label>
          <input type="text" id="zNom" maxlength="80" value="${esc(zDraft.nom || '')}" placeholder="Nom (facultatif) : « Autour d’Annecy »…" aria-label="Nom de la zone">
          <button type="button" class="primary big" data-zsave ${ctr ? '' : 'disabled'}>${ctr ? 'Enregistrer la zone' : 'Choisissez d’abord un centre'}</button>
        </div>`
      : `<p class="zstep"><span>3</span>Le tracé</p>
        <div class="zadd">
          <input type="text" id="zNom" maxlength="80" value="${esc(zDraft.nom || '')}" placeholder="Nom (facultatif) : « Vallée de l’Arve »…" aria-label="Nom de la zone">
          ${zDraft.kind === 'points'
            ? `<p class="sub">Le panneau se range, puis chaque toucher sur la carte pose un coin de la zone. « ↶ Retour » retire le dernier point ; touchez le premier point (en vert) ou « Terminer » pour fermer. Vous pouvez déplacer et zoomer la carte entre deux points.</p>
          <button type="button" class="primary big" data-ztrace="start">📍 Commencer à poser les points</button>`
            : `<p class="sub">Cadrez d’abord la carte sur la région voulue. Ensuite, le panneau se range et vous dessinez le tour de la zone d’un seul trait, au doigt ou à la souris. Vous pourrez recommencer avant d’enregistrer.</p>
          <button type="button" class="primary big" data-ztrace="start">✏️ Commencer à dessiner</button>`}
        </div>`}`;
    return;
  }

  if (z) {
    const mine = z.user_id === Eq.me.id, cm = zComm(z.id), n = DATA.communes.filter(c => inZone(c, z)).length;
    el.innerHTML = `<header>${back}${close}</header>
      <h3 class="zh">${dot(z.user_id)}${esc(z.nom)}</h3>
      <p class="sub">Tracée par <b>${esc(mem(z.user_id).nom)}</b> le ${frDate(z.cree)} · <span class="tag z-${z.niveau}">${NIVEAUX[z.niveau]}</span><br>
        ${z.pts ? 'forme dessinée' : `cercle de ${z.rayon} km`} · ${plur(n, 'commune candidate', 'communes candidates')} dedans</p>
      ${mine ? `<div class="seg zlvl" role="group" aria-label="Changer l’envie">${Object.entries(NIVEAUX).map(([k, v]) => `<button type="button" class="z-${k}" data-zsetlvl="${k}" aria-pressed="${z.niveau === k}">${v}</button>`).join('')}</div>` : ''}
      <div class="actions"><button type="button" data-zfit="${z.id}">Voir sur la carte</button>${mine ? `<button type="button" class="danger" data-zdel="${z.id}">Supprimer</button>` : ''}</div>
      <h4>💬 Commentaires ${cm.length ? `<small>${cm.length}</small>` : ''}</h4>
      ${cm.length ? `<ul class="eq-comm">${cm.map(x => `<li class="${x.user_id !== Eq.me.id && x.cree > lastSeen() ? 'new' : ''}">${dot(x.user_id)}<span><b>${esc(mem(x.user_id).nom)}</b> <small class="meta">${when(x.cree)}</small>${rich(x.txt)}</span>
        ${x.user_id === Eq.me.id ? `<button type="button" class="link" data-uncomment="${x.id}" aria-label="Supprimer mon commentaire">×</button>` : ''}</li>`).join('')}</ul>`
        : `<p class="sub">Pas encore de commentaire. ${mine ? 'Expliquez pourquoi cette zone vous plaît (ou non) !' : `Qu’en pensez-vous ?`}</p>`}
      <form class="eq-form" data-zcomment="${z.id}"><input id="zcText" maxlength="2000" placeholder="Commenter cette zone…" aria-label="Commentaire sur la zone" autocomplete="off"><button class="primary">Envoyer</button></form>`;
    return;
  }

  const byMember = [...Eq.membres.values()].map(m => [m, Eq.zones.filter(x => x.user_id === m.id)]).filter(([, zs]) => zs.length);
  el.innerHTML = `<header><b>Nos zones</b>${close}</header>
    <p class="sub">Chacun trace où il aimerait s’installer. Là où vos zones se recoupent, la couleur fonce. Touchez une zone sur la carte ou dans la liste pour la commenter.</p>
    <button type="button" class="primary big" data-zview="ajout">＋ Ajouter une zone</button>
    <h4>Les zones de chacun</h4>
    ${byMember.length ? `<ul class="zlist">${byMember.map(([m, zs]) => zs.map(x => { const k = zComm(x.id).length; return `<li><button type="button" data-zshow="${x.id}">${dot(m.id)}<span class="zl-n">${esc(x.nom)}</span>
      <span class="tag z-${x.niveau}">${NIVEAUX[x.niveau]}</span>${k ? `<span class="tag msg${zFresh(x.id) ? ' new' : ''}">💬 ${k}</span>` : ''}<span class="chev">›</span></button></li>`; }).join('')).join('')}</ul>`
      : '<p class="sub">Personne n’a encore tracé de zone. Lancez-vous !</p>'}
    ${Eq.zones.length ? '<button type="button" data-chip-go="zones" class="big">Voir les communes dans nos zones</button>' : ''}
    <details class="zset"><summary>Réglages</summary>
      <label class="check"><input type="checkbox" id="zShow" ${zShow ? 'checked' : ''}> Afficher les zones sur la carte</label>
      <label class="field">La puce « Dans nos zones » garde les communes
        <select id="zNeed"><option value="tous">dans les zones de tous ceux qui en ont tracé</option><option value="2">dans les zones d’au moins 2 personnes</option><option value="1">dans la zone d’au moins 1 personne</option></select></label>
      <label class="check"><input type="checkbox" id="zScore" ${zScore ? 'checked' : ''}> Les zones comptent dans le score : +5 par personne qui adore (+10 au plus), −15 en zone « surtout pas »</label>
    </details>`;
  $('zNeed').value = zNeed;
}
function zOpen(open = $('zpanel').hidden) {
  if (open && $('zpanel').hidden && zView === 'zone' && !zOpenId) zView = 'liste';
  $('zpanel').hidden = !open;
  if (open && !mobile()) closePanel();
  $('intro').hidden = true;
  document.querySelector('.zbtn')?.setAttribute('aria-pressed', open);
  if (open) zPanel();
  drawDraft(); drawEqZones();
}
async function zSave(z) {
  try { await Eq.addZone(z); toast('Zone enregistrée'); zDraft.centre = null; zDraft.nom = ''; zView = 'liste'; }
  catch { toast('Zone non enregistrée, réessayez'); }
  zPanel(); drawDraft(); drawEqZones();
}
// bouton « Nos zones » sur la carte
L.Control.Zones = L.Control.extend({
  options: { position: 'topleft' },
  onAdd() {
    const b = L.DomUtil.create('button', 'zbtn');
    b.type = 'button'; b.setAttribute('aria-pressed', 'false');
    b.innerHTML = '<svg aria-hidden="true"><use href="#i-pen"/></svg>Nos zones';
    L.DomEvent.disableClickPropagation(b);
    L.DomEvent.on(b, 'click', e => { L.DomEvent.preventDefault(e); zOpen(); });
    return b;
  },
});
if (Eq.enabled) new L.Control.Zones().addTo(map);
let dotHit = 0; // un point de commune vient d'être touché : pas de bulle des zones
map.on('click', e => {
  if (zPicking()) return zClick(e.latlng);
  if (!Eq.me || !zShow || Date.now() - dotHit < 300) return;
  const here = Eq.zones.filter(z => inZone({ p: [e.latlng.lat, e.latlng.lng] }, z));
  if (!here.length) return;
  const box = document.createElement('div');
  box.className = 'zpop';
  box.innerHTML = `<b>${here.length > 1 ? `${here.length} zones ici` : 'Zone'}</b>` + here.map(z => { const k = zComm(z.id).length; return `<button type="button" data-zid="${z.id}">${dot(z.user_id)}<span>${esc(z.nom)}<small>${NIVEAUX[z.niveau]}${k ? ` · 💬 ${k}` : ''}</small></span>›</button>`; }).join('');
  box.addEventListener('click', ev => { const b = ev.target.closest('[data-zid]'); if (b) zShowZone(+b.dataset.zid); });
  L.popup({ closeButton: false, className: 'zpopup', maxWidth: 260 }).setLatLng(e.latlng).setContent(box).openOn(map);
});

// ---------- filtres et liste ----------
const chips = { reco: false, fav: false, suivi: false, frr: false, chu: false, athle: false, eq: false, accord: false, msg: false, zones: false };
// communes aimées par tous les membres (au moins deux)
const QUICK = ['reco', 'fav', 'suivi', 'eq', 'accord', 'msg']; // filtres rapides qui remplacent tous les autres
const CHIP_LABEL = { reco: '★ Pistes suggérées', fav: '♥ Favoris', suivi: '✎ Suivies', eq: '♥ Équipe', accord: '♥ Tous d’accord', msg: '💬 Discutées' };
const accord = code => Eq.membres.size > 1 && teamFavs(code).length === Eq.membres.size;
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[-'’ ]+/g, ' ');
const T_NOLIMIT = 50; // curseur tout à droite : pas de limite de temps jusqu'à l'hôpital
const tLimit = () => +$('tMax').value >= T_NOLIMIT ? Infinity : +$('tMax').value;
const DEFAULTS = { tMax: '40', mgZ: 'ZIP,ZAC', mkZ: '', pop: '0-100000', dep: '', noMsp: true };
let shown = 40, rows = [], selected = null;

function filtered() {
  const q = norm($('q').value.trim());
  if (q) return DATA.communes.filter(c => norm(c.n).includes(q) || c.cp.startsWith(q));
  if (QUICK.some(k => chips[k])) return DATA.communes.filter(c =>
    (chips.reco && picks.has(c.code)) || (chips.fav && favs.has(c.code)) || (chips.suivi && notes[c.code]) ||
    (chips.eq && teamFavs(c.code).length) || (chips.accord && accord(c.code)) || (chips.msg && Eq.comm.has(c.code)));
  const tMax = tLimit(), zones = $('mgZ').value.split(','), dep = $('dep').value, noMsp = $('noMsp').checked;
  const kine = $('mkZ').value ? $('mkZ').value.split(',').map(Number) : null;
  const [lo, hi] = $('pop').value.split('-').map(Number), pmax = +$('prixMax').value || Infinity;
  const hMax = +$('hMax').value < 120 && ready().length ? +$('hMax').value : null;
  return DATA.communes.filter(c =>
    (!hMax || teamMax(c) <= hMax) && (!chips.athle || ex(c).cl?.ath10 > 0) && (!chips.zones || inOurZones(c)) &&
    (chips.chu ? (c.chu ? c.chu[1] : 999) : hopMin(c)) <= tMax && zones.includes(c.mg) && c.pop >= lo && c.pop < hi &&
    (pmax === Infinity || (prix(c, 'm')?.p ?? Infinity) <= pmax) &&
    (!dep || c.d === dep) && !(noMsp && c.msp.length) && !(chips.frr && !c.frr) && (!kine || kine.includes(c.mk)));
}

const radius = b => (b == null ? 3.5 : [4, 5, 6, 7][b]) + Math.max(0, Math.min(4, map.getZoom() - 8.5));

const tip = (c, s) => `<b>${esc(c.n)}</b> · ${s}/100<br><span class="tt-sub">${c.mg ?? '?'} · CH ${min(c.ch)} · ${nf(c.pop)} hab.${noteOf(c.code).st ? ' · ' + STATUTS[noteOf(c.code).st] : ''}</span>`;

function drawMap() {
  const mode = $('colorBy').value, zone = $('zone').value;
  dots.clearLayers(); marks.clearLayers(); swatches(mode);
  const byImportance = rows.map(r => ({ ...r, b: bucket(r.c, mode, r.s) })).sort((a, b) => (a.b ?? -1) - (b.b ?? -1) || a.s - b.s);
  for (const { c, s, b } of $('lDots').checked ? byImportance : []) {
    const out = noteOf(c.code).st === 'ecarte';
    const style = zone
      ? { radius: radius(scBucket(s)) - 1.5, weight: 1.5, color: '#10222b', fillColor: '#fff', fillOpacity: out ? .4 : 1 }
      : { radius: radius(b), weight: 1.2, color: '#fff', fillColor: b == null ? NONE : RAMP[b], fillOpacity: out ? .3 : .93 };
    L.circleMarker(c.p, style).bindTooltip(tip(c, s)).on('click', e => { dotHit = Date.now(); zPicking() ? zClick(e.latlng, c) : select(c); }).addTo(dots);
    const fav = favs.has(c.code), pick = picks.has(c.code), tf = Eq.me ? teamFavs(c.code).filter(a => a.user_id !== Eq.me.id) : [];
    if (fav || pick || tf.length) L.marker(c.p, { icon: fav ? divIcon('fav-icon', '♥', 20) : tf.length ? divIcon('fav-icon team', `<span style="color:${esc(mem(tf[0].user_id).couleur)}">♥</span>`, 20) : divIcon('star-icon', '★', 22), zIndexOffset: 1000, alt: c.n })
      .bindTooltip(tip(c, s) + (tf.length ? `<br>♥ ${tf.map(a => esc(mem(a.user_id).nom)).join(', ')}` : '')).on('click', e => { dotHit = Date.now(); zPicking() ? zClick(e.latlng, c) : select(c); }).addTo(marks);
  }
}

function drawList() {
  const emptyText = chips.fav ? 'Aucun favori pour l’instant. Touchez ♥ sur une commune.'
    : chips.suivi ? 'Aucune commune suivie. Ouvrez une fiche et choisissez « À étudier », « À appeler »…'
    : chips.accord ? 'Aucune commune n’est encore aimée par tous les membres.'
    : chips.eq ? 'Personne dans l’équipe n’a encore mis de favori.'
    : chips.msg ? 'L’équipe n’a encore parlé d’aucune commune. Écrivez un commentaire en bas d’une fiche.'
    : chips.zones && !Eq.zones.length ? 'Personne n’a encore tracé de zone : touchez « Nos zones » sur la carte.'
    : chips.zones ? 'Aucune commune ne correspond dans vos zones. Élargissez les filtres ou le réglage de « Nos zones ».'
    : 'Aucune commune ne correspond. Élargissez les filtres.';
  const quickOn = QUICK.some(k => chips[k]) && !$('q').value.trim();
  const emptyBtn = quickOn ? ' <button type="button" class="primary" data-unquick>Retirer le filtre</button>' : '';
  $('list').innerHTML = rows.slice(0, shown).map(({ c, s }) => `<li data-row="${c.code}" class="${selected === c.code ? 'sel' : ''}${noteOf(c.code).st === 'ecarte' ? ' dim' : ''}">
    <button class="row" data-code="${c.code}">
      <span class="sc b${scBucket(s)}" title="Score sur 100">${s}</span>
      <span><strong>${picks.has(c.code) ? '★ ' : ''}${esc(c.n)}</strong>
        <span class="meta">${DEPS[c.d]} · ${nf(c.pop)} hab.</span>
        <span class="tags">${Eq.me ? (Eq.avis.get(c.code) || []).filter(a => a.fav).map(a => dot(a.user_id)).join('') : ''}${msgTag(c.code)}${stTag(c.code)}<span class="tag ${c.mg === 'ZIP' ? 'zip' : ''}">${c.mg ?? '?'}</span>${c.frr ? '<span class="tag frr">FRR</span>' : ''}
          <span class="tag">CH ${min(c.ch)}</span><span class="tag">CHU ${min(c.chu)}</span>${prix(c, 'm') ? `<span class="tag" title="Prix médian des maisons">${dec(prix(c, 'm').p / 1000)} k€/m²</span>` : ''}${teamMax(c) != null ? `<span class="tag team" title="Trajet le plus long parmi vos domiciles">Équipe ≤ ${hm(teamMax(c))}</span>` : ''}${$('sort').value === 'ste' && ste(c) ? `<span class="tag team" title="En voiture, sans trafic">St-Étienne ${hm(ste(c)[0])}</span>` : ''}</span>
      </span>
    </button>${heart(c.code)}</li>`).join('') || `<li class="empty">${emptyText}${emptyBtn}</li>`;
  $('more').hidden = rows.length <= shown;
  if (rows.length > shown) $('more').textContent = `Afficher plus (${nf(rows.length - shown)} restantes)`;
}

// filtres modifiés, affichés en étiquettes qu'on peut retirer d'un clic
let unfilters = [];
function activeFilters() {
  const out = [], text = id => $(id).selectedOptions[0].text, set = (id, v) => () => { $(id).value = v; };
  if ($('mgZ').value !== DEFAULTS.mgZ) out.push([`Médecins : ${text('mgZ')}`, set('mgZ', DEFAULTS.mgZ)]);
  if ($('mkZ').value) out.push([`Kinés : ${text('mkZ')}`, set('mkZ', '')]);
  if ($('tMax').value !== DEFAULTS.tMax) out.push([tLimit() === Infinity ? `${chips.chu ? 'CHU' : 'Hôpital'} : sans limite` : `${chips.chu ? 'CHU' : 'Hôpital'} ≤ ${$('tMax').value} min`, set('tMax', DEFAULTS.tMax)]);
  if ($('pop').value !== DEFAULTS.pop) out.push([text('pop'), set('pop', DEFAULTS.pop)]);
  if ($('dep').value) out.push([text('dep'), set('dep', '')]);
  if (!$('noMsp').checked) out.push(['Avec maisons de santé existantes', () => { $('noMsp').checked = true; }]);
  for (const [id, label] of [['pMg', 'médecins'], ['pMk', 'kinés'], ['pIde', 'infirmiers']])
    if ($(id).checked !== P_DEF[id]) out.push([`Score ${P_DEF[id] ? 'sans' : 'avec'} les ${label}`, () => { $(id).checked = P_DEF[id]; }]);
  if ($('prixMax').value) out.push([`Maison ≤ ${text('prixMax')}`, set('prixMax', '')]);
  if (+$('hMax').value < 120 && ready().length) out.push([`≤ ${$('hMax').value} min de chacun`, () => { $('hMax').value = 120; drawHomes(); }]);
  return out;
}
function resetAll() {
  for (const [k, v] of Object.entries(DEFAULTS)) k === 'noMsp' ? ($(k).checked = v) : ($(k).value = v);
  for (const [k, v] of Object.entries(P_DEF)) $(k).checked = v;
  $('prixMax').value = '';
  $('hMax').value = 120; drawHomes();
  Object.keys(chips).forEach(k => { chips[k] = false; });
  $('q').value = '';
  render();
  if (selected) select(byCode.get(selected));
}

function render(keepPage) {
  if (keepPage !== true) shown = 40;
  $('tOut').textContent = tLimit() === Infinity ? 'sans limite' : `${$('tMax').value} min au plus`;
  $('tLab').textContent = chips.chu ? 'CHU' : 'Hôpital (CH ou CHU)';
  const sort = $('sort').value;
  const key = { score: r => -r.s, hop: r => hopMin(r.c), chu: r => r.c.chu ? r.c.chu[1] : 999, pop: r => -r.c.pop, name: () => 0,
    prixm: r => prix(r.c, 'm')?.p ?? 1e9, prixt: r => prix(r.c, 't')?.p ?? 1e9,
    equipe: r => teamMax(r.c) ?? 0, ste: r => ste(r.c)?.[0] ?? 999, athle: r => -(ex(r.c).cl?.ath10 ?? 0) }[sort];
  rows = filtered().map(c => ({ c, s: sc(c) }));
  rows.sort(sort === 'name' ? (a, b) => a.c.n.localeCompare(b.c.n, 'fr') : (a, b) => key(a) - key(b) || b.s - a.s);

  const q = $('q').value.trim(), overridden = q || QUICK.some(k => chips[k]);
  const note = q ? ' · recherche dans toutes les communes' : overridden ? ' · autres filtres ignorés' : '';
  $('count').textContent = `${nf(rows.length)} commune${rows.length > 1 ? 's' : ''}${note}`;
  const changed = Object.entries(DEFAULTS).filter(([k, v]) => !['mgZ', 'mkZ'].includes(k) && (k === 'noMsp' ? $(k).checked : $(k).value) !== v).length +
    Object.entries(P_DEF).filter(([k, v]) => $(k).checked !== v).length + ($('prixMax').value ? 1 : 0) +
    (+$('hMax').value < 120 && ready().length ? 1 : 0);
  $('nFiltres').textContent = changed;
  $('nFiltres').hidden = !changed;
  const quick = QUICK.filter(k => chips[k]);
  unfilters = q ? [] : quick.length ? quick.map(k => [`Seulement ${CHIP_LABEL[k]}`, () => { chips[k] = false; }]) : activeFilters();
  $('active').innerHTML = unfilters.map(([label], i) => `<button type="button" data-unfilter="${i}" title="Retirer ce filtre">${esc(label)}</button>`).join('') +
    (unfilters.length > 1 ? '<button type="button" class="clear" data-unfilter="all">Tout effacer</button>' : '');
  $('active').hidden = !unfilters.length;
  $('cmpN').textContent = favs.size;
  $('cmpN').dataset.n = favs.size;
  const st = $('panel').querySelector('.stepper');
  if (st && selected) st.innerHTML = stepper(rows.findIndex(r => r.c.code === selected));
  document.querySelectorAll('[data-chip]').forEach(b => b.setAttribute('aria-pressed', chips[b.dataset.chip]));
  drawList();
  drawMap();
}

// ---------- fiche d'une commune ----------
// communes candidates à moins de 15 km à vol d'oiseau
function nearby(c, n = 5) {
  const [la, lo] = c.p, k = Math.cos(la * Math.PI / 180);
  return DATA.communes.filter(o => o !== c)
    .map(o => ({ o, d: Math.hypot(o.p[0] - la, (o.p[1] - lo) * k) * 111.2 }))
    .filter(x => x.d <= 15).sort((a, b) => a.d - b.d).slice(0, n);
}

// prix médians de la commune (ou du secteur s'il y a trop peu de ventes), comparés au département
function immo(c) {
  if (!PX[c.code]) return '';
  const ref = PREF[c.d] || {};
  const vs = (t, x) => {
    if (!x || !ref[t]) return '';
    const d = Math.round((x.p / ref[t] - 1) * 100);
    return `<span class="vs ${d <= 0 ? 'lo' : 'hi'}">${d > 0 ? '+' : ''}${d} % par rapport au département</span>`;
  };
  const src = x => x ? `${nf(x.n)} vente${x.n > 1 ? 's' : ''}${x.z ? `, communes à ${x.z} km comprises` : ''}` : 'trop peu de ventes';
  const tile = (label, t, extra) => {
    const x = prix(c, t);
    return `<div class="tile">${label}<b>${m2(x)}</b>${x && extra ? `<span class="extra">${extra(x)}</span>` : ''}${vs(t, x)}<span class="src">${src(x)}</span></div>`;
  };
  const sign = v => `${v > 0 ? '+' : ''}${v} %`;
  return `<h3>Immobilier <small class="h-sub">ventes ${PYEARS}</small></h3><div class="tiles immo">
      ${tile('Maison', 'm', x => `≈ ${eur(x.v)} pour ${x.s} m²${x.e != null ? `<br>${sign(x.e)} entre 2021-22 et 2024-25` : ''}`)}
      ${tile('Appartement', 'a')}
      ${tile('Local professionnel', 'l', () => 'commerce, bureau, atelier')}
      ${tile('Terrain à bâtir', 't', x => `≈ ${eur(x.v)} pour ${nf(x.s)} m²`)}
    </div>
    <p class="sub">Prix médians des ventes enregistrées chez les notaires (DVF). Peu de locaux professionnels se vendent : leur prix varie beaucoup. Pour une location ou des locaux communaux, voir la mairie.</p>`;
}

// ---------- rubriques complémentaires de la fiche ----------
const AGE = window.EXTRA?.age || {}, AGE_AN = window.EXTRA?.ageAnnee ?? '';
const medianOf = xs => { const s = xs.filter(x => x != null).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };
const REV_DEP = {};
for (const d of Object.keys(DEPS)) REV_DEP[d] = medianOf(DATA.communes.filter(c => c.d === d).map(c => EX[c.code]?.r?.med));
const AURA = ['01', '07', '26', '38', '42', '43', '69', '73', '74'];
const plur = (n, one, many) => `${nf(n)} ${n > 1 ? many : one}`;

function equipe(c) {
  const st = ste(c);
  const steTile = STE ? `<div class="tile t-ste">Jusqu’à ${esc(STE.nom)}<b>${st ? hm(st[0]) : '—'}</b>${st ? `${nf(st[1])} km · ` : ''}<a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&origin=${c.p}&destination=${STE.p}" title="Itinéraire Google Maps, avec le trafic">itinéraire</a></div>` : '';
  return `<h3>Trajets en voiture <small class="h-sub">sans trafic</small></h3><div class="tiles">${steTile}${homes.map(h =>
    `<div class="tile">Depuis ${esc(h.nom)}<b>${h.t ? hm(h.t[c.code]) : 'calcul…'}</b></div>`).join('')}</div>
    ${homes.length ? '' : '<p class="sub">Ajoutez la commune de chaque associé dans « Plus de filtres » pour voir aussi le trajet depuis chez vous.</p>'}`;
}

function soignants(c) {
  const s = ex(c).s;
  if (!s) return '';
  const age = AGE[c.d] || {}, row = (label, here, around, a) => `<tr><th scope="row">${label}</th><td>${nf(here)}</td><td>${nf(around)}</td>
    <td>${a ? `${a.p60} %` : '—'}</td></tr>`;
  const old = c.amg ? Math.round((1 - c.amg60 / c.amg) * 100) : null;
  return `<h3>Soignants déjà installés</h3>
    <table class="mini"><thead><tr><th></th><th>Dans la commune</th><th>À 10 km</th><th title="Part des libéraux de 60 ans et plus dans le département (Ameli ${AGE_AN})">60 ans et + (dép.)</th></tr></thead><tbody>
      ${row('Généralistes', s.mg, s.mg10, age.mg)}${row('Kinés', s.mk, s.mk10, age.mk)}${row('Podologues', s.po, s.po10, age.po)}${row('Infirmiers', s.ide, s.ide10, age.ide)}
    </tbody></table>
    <p class="sub">${old != null && old >= 1 ? `Ici, ${old} % de l’accès aux généralistes repose sur des médecins de 60 ans et plus. ` : ''}Dans le département, ${age.mk ? `${age.mk.p55} % des kinés libéraux ont 55 ans ou plus et ${age.mk.m40} % moins de 40 ans` : 'âge des kinés non disponible'}.
    Spécialistes dans la commune : ${s.mpr ? plur(s.mpr, 'médecin MPR', 'médecins MPR') : 'aucun médecin MPR'}, ${s.rhu ? plur(s.rhu, 'rhumatologue', 'rhumatologues') : 'aucun rhumatologue'}, ${s.orth ? plur(s.orth, 'chirurgien orthopédiste', 'chirurgiens orthopédistes') : 'aucun chirurgien orthopédiste'}.</p>`;
}

function sport(c) {
  const x = ex(c), cl = x.cl, e = x.e;
  if (!cl) return '';
  const athV = cl.athV?.length ? cl.athV.map(([n, k, d]) => `${esc(n)}${k > 1 ? ` (${k})` : ''} · ${dec(d)} km`).join(' ; ') : '';
  return `<h3>Course à pied et sport</h3>
    <div class="tiles">
      <div class="tile t-run">Clubs d’athlétisme (FFA)<b>${nf(cl.ath)} ici · ${nf(cl.ath10)} à 10 km</b>${athV ? `<span class="extra">${athV}</span>` : 'aucun à 10 km'}</div>
      <div class="tile t-run">Triathlon · course d’orientation<b>${nf(cl.tri10)} · ${nf(cl.co)}</b>clubs triathlon à 10 km · clubs CO ici</div>
      <div class="tile">Tous sports confondus<b>${plur(cl.tot, 'club', 'clubs')} ici</b>${nf(cl.tot10)} à 10 km</div>
      <div class="tile">Équipements à 10 km<b>${plur(e.ath10, 'piste d’athlé', 'pistes d’athlé')}</b>${plur(e.parc10, 'parcours sportif', 'parcours sportifs')}, ${plur(e.fit10, 'salle de remise en forme', 'salles de remise en forme')}, ${plur(e.pisc10, 'piscine', 'piscines')}</div>
    </div>
    ${x.run?.length ? `<p class="sub"><b>Pistes et parcours à moins de 15 km :</b></p><ul class="runs">${x.run.map(([nom, type, ville, d]) =>
      `<li><b>${esc(type)}</b> · ${esc(nom)}, ${esc(ville)} <span class="meta">· ${dec(d)} km</span></li>`).join('')}</ul>` : ''}
    <div class="actions" style="margin-top:6px">
      <a class="btn" target="_blank" rel="noopener" href="https://www.athle.fr/trouver-un-club/${c.d}/">Clubs FFA du département</a>
      <a class="btn" target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent(`club course à pied trail running ${c.n} ${c.cp}`)}">Clubs running et trail autour</a>
    </div>
    <p class="sub">Clubs affiliés aux fédérations en 2023 (ministère des Sports) ; les groupes de running sans fédération n’y figurent pas.</p>`;
}

function vie(c) {
  const x = ex(c), v = x.v, p = x.p, r = x.r;
  if (!v) return '';
  const refRev = REV_DEP[c.d];
  return `<h3>Vivre sur place</h3><div class="tiles">
      <div class="tile">Écoles<b>${v.ec ? plur(v.ec, 'école', 'écoles') : 'Aucune'}</b>${v.col ? plur(v.col, 'collège', 'collèges') + ' dans la commune' : `collège à ${dec(v.colD)} km`}<br>lycée ${v.lyc ? 'dans la commune' : v.lycD != null ? `à ${dec(v.lycD)} km` : '—'}</div>
      <div class="tile">Gare la plus proche<b>${v.gare ? `${dec(v.gare[1])} km` : '—'}</b>${v.gare ? `${esc(v.gare[0].toLowerCase().replace(/(^|[\s-])\S/g, m => m.toUpperCase()))}, gare ${v.gare[2]}` : ''}</div>
      <div class="tile">Commerces<b>${v.sup ? plur(v.sup, 'supermarché', 'supermarchés') : `Supermarché à ${dec(v.supD)} km`}</b>${plur(v.boul, 'boulangerie', 'boulangeries')}</div>
      <div class="tile">Population (2022)<b>${p ? `${p.p60} % de 60 ans et +` : '—'}</b>${p ? `dont ${p.p75} % de 75 ans et + · ${p.p014} % de moins de 15 ans<br>${p.evo == null ? '' : `${p.evo > 0 ? '+' : ''}${dec(p.evo)} % par an depuis 2016`}` : ''}</div>
      <div class="tile">Niveau de vie médian (2021)<b>${r?.med ? eur(r.med) : '—'}</b>${r?.med && refRev ? `${r.med >= refRev ? 'au-dessus' : 'en dessous'} des communes de la carte du département (${eur(refRev)})` : ''}${r?.pauv != null ? `<br>taux de pauvreté ${dec(r.pauv)} %` : ''}</div>
      <div class="tile ${x.m ? 't-mont' : ''}">Montagne<b>${x.m ? (x.m === 'totalité' ? 'Zone de montagne' : 'En partie en montagne') : 'Non'}</b>${x.m ? 'routes parfois enneigées : trajets d’hiver plus longs. Fond « Relief et cols » dans les calques.' : 'hors loi Montagne'}</div>
    </div>
    ${x.cpts?.length ? `<p class="sub"><b>CPTS les plus proches</b> (siège) : ${x.cpts.map(([n, v2, d]) => `${esc(n)} à ${esc(v2.toLowerCase().replace(/(^|[\s-])\S/g, m => m.toUpperCase()))}, ${dec(d)} km`).join(' ; ')}. La CPTS est l’interlocuteur pour savoir si un projet existe déjà.</p>` : ''}`;
}

// simulateur des aides publiques, d'après les montants de la page « Métiers et aides »
function aides(c) {
  return `<details class="simu" id="simu"><summary>Estimer les aides pour notre équipe</summary>
    <div class="simu-in">
      <label class="field">Médecins (1re installation)<input type="number" min="0" max="10" value="2" data-simu="mg"></label>
      <label class="field">Kinés<input type="number" min="0" max="10" value="1" data-simu="mk"></label>
      <label class="field">Infirmiers<input type="number" min="0" max="10" value="0" data-simu="ide"></label>
      <label class="field">Bénéfice annuel par associé<input type="number" min="0" step="5000" value="60000" data-simu="ben"></label>
    </div>
    <div id="simuOut">${simu(c, { mg: 2, mk: 1, ide: 0, ben: 60000 })}</div></details>`;
}
function simu(c, n) {
  const lines = [], add = (label, v, note) => lines.push([label, v, note]);
  add('Aide de l’ARS au démarrage de la maison de santé', 50000, 'au plus, une seule fois, si le projet de santé est validé');
  if (c.mg === 'ZIP' || c.mg === 'ZAC') add(`Aide à la 1re installation : ${n.mg} médecin${n.mg > 1 ? 's' : ''} en ${c.mg}`, n.mg * (c.mg === 'ZIP' ? 10000 : 5000), `${c.mg === 'ZIP' ? '10 000' : '5 000'} € chacun`);
  if (c.mk === 1) add(`Contrat d’aide kiné (zone très sous-dotée) × ${n.mk}`, n.mk * 34000, '34 000 € (49 000 € en reprise de cabinet)');
  if (c.ide === 1) add(`Contrat d’aide infirmier (zone très sous-dotée) × ${n.ide}`, n.ide * 27500, 'jusqu’à 27 500 € (37 500 € selon le contrat)');
  const total = lines.reduce((s, l) => s + l[1], 0);
  const people = n.mg + n.mk + n.ide;
  const frr = c.frr && c.frr !== 'part' && c.frr !== 'bpart';
  const frrPart = c.frr === 'part' || c.frr === 'bpart';
  return `<table class="mini"><tbody>${lines.map(([l, v, note]) => `<tr><td>${l}<br><span class="meta">${note}</span></td><td class="num">${eur(v)}</td></tr>`).join('')}
      <tr class="tot"><td>Total des aides directes</td><td class="num">${eur(total)}</td></tr></tbody></table>
    ${frr || frrPart ? `<p class="sub"><b>Impôts (FRR${c.frr === 'plus' ? '+' : ''})</b> : bénéfices non imposés 5 ans, puis imposés à 25, 50 et 75 % : environ <b>${eur(n.ben * 6.5)}</b> de bénéfice exonéré par associé sur 8 ans, soit ${eur(n.ben * 6.5 * people)} pour ${plur(people, 'associé', 'associés')}${frrPart ? ' (commune classée en partie : selon l’adresse du cabinet)' : ''}. L’impôt économisé dépend de la tranche de chacun.</p>` : '<p class="sub">Commune non classée FRR : pas d’exonération d’impôt sur les bénéfices.</p>'}
    <p class="sub">${AURA.includes(c.d) ? 'La Région peut aussi financer l’immobilier (jusqu’à 250 000 € en zone déficitaire, à confirmer).' : 'Hors Auvergne-Rhône-Alpes : les montants régionaux peuvent différer, voir l’ARS concernée.'} Estimation indicative, à faire confirmer par l’ARS et la CPAM.</p>`;
}

// liens vers les annonces (locaux, terrains, maisons)
function annonces(c) {
  const loc = encodeURIComponent(`${c.n}_${c.cp}`), g = q => `https://www.google.com/search?q=${encodeURIComponent(`${q} ${c.n} ${c.cp}`)}`;
  return `<h3>Locaux et terrains à vendre ou à louer</h3><div class="actions" style="margin-top:6px">
      <a class="btn" target="_blank" rel="noopener" href="https://www.leboncoin.fr/recherche?category=13&locations=${loc}">Bureaux et commerces</a>
      <a class="btn" target="_blank" rel="noopener" href="https://www.leboncoin.fr/recherche?category=9&locations=${loc}&real_estate_type=3">Terrains</a>
      <a class="btn" target="_blank" rel="noopener" href="https://www.leboncoin.fr/recherche?category=9&locations=${loc}&real_estate_type=1">Maisons</a>
      <a class="btn" target="_blank" rel="noopener" href="${g('local professionnel médical à louer')}">Local médical (recherche web)</a>
    </div>`;
}

// page imprimable pour la visite : questions à poser et place pour noter
function visite(c) {
  const qs = ['Y a-t-il déjà un projet de maison ou de pôle de santé (mairie, communauté de communes, CPTS) ?',
    'Des locaux sont-ils disponibles ou prévus ? Surface, loyer, accessibilité, parking ?',
    'La commune ou l’intercommunalité peut-elle aider (locaux, travaux, exonération de CFE et de taxe foncière) ?',
    'Combien de généralistes, kinés et infirmiers exercent vraiment ? Départs à la retraite prévus ?',
    'Logement pour les soignants et leur famille ? Écoles, crèche, emploi des conjoints ?',
    'Délai d’attente actuel pour un médecin traitant, un kiné ?',
    'Liens avec l’hôpital, le laboratoire, la pharmacie, l’EHPAD, les clubs de sport ?'];
  return `<section class="print-only visit"><h3>Visite du ……/……/………… · avec ……………………………</h3>
    <ol>${qs.map(q => `<li>${q}<div class="lines"></div></li>`).join('')}</ol>
    <h3>Impressions générales</h3><div class="lines big"></div></section>`;
}

// ---------- ce que pense l'équipe d'une commune ----------
function eqBox(c) {
  if (!Eq.enabled) return '';
  if (!Eq.me) return `<h3>L’équipe</h3><p class="sub">Connectez-vous pour voir les favoris, notes et commentaires des autres. <button type="button" data-tab="equipe">Se connecter</button></p>`;
  const o = others(c.code), ago = iso => frDate(iso);
  const cm = Eq.comm.get(c.code) || [], zs = zonesAt(c.code);
  return `<h3>L’équipe <small class="h-sub">${Eq.membres.size} membres</small></h3>
    ${Eq.zones.length ? (zs.length ? `<p class="zline">◎ Dans les zones : ${zs.map(z => `<span>${dot(z.user_id)}${esc(z.nom)} <span class="tag z-${z.niveau}">${NIVEAUX[z.niveau]}</span></span>`).join(' ')}</p>`
      : '<p class="sub">◎ Dans aucune des zones tracées par l’équipe.</p>') : ''}
    ${o.length ? `<ul class="eq-list">${o.map(a => `<li>${dot(a.user_id)}<b>${esc(mem(a.user_id).nom)}</b> ${a.fav ? '<span class="heart-key">♥</span>' : ''} ${stars(a.etoiles)}
        ${a.statut ? `<span class="tag st st-${a.statut}">${STATUTS[a.statut]}</span>` : ''}${a.txt ? `<div class="eq-note">${esc(a.txt)}</div>` : ''}<small class="meta">${ago(a.maj)}</small></li>`).join('')}</ul>`
      : '<p class="sub">Les autres n’ont encore rien noté ici.</p>'}
    <h4 id="eqComm">💬 Discussion sur ${esc(c.n)}${cm.length ? ` <small class="h-sub">${cm.length} message${cm.length > 1 ? 's' : ''}</small>` : ''}</h4>
    <ul class="eq-comm">${cm.map(x => `<li>${dot(x.user_id)}<span><b>${esc(mem(x.user_id).nom)}</b> <small class="meta">${when(x.cree)}</small>${rich(x.txt)}</span>
      ${x.user_id === Eq.me.id ? `<button type="button" class="link" data-uncomment="${x.id}" aria-label="Supprimer mon commentaire">×</button>` : ''}</li>`).join('')}</ul>
    <form class="eq-form" data-comment="${c.code}"><input id="eqText" maxlength="2000" placeholder="Écrire à l’équipe sur ${esc(c.n)}…" aria-label="Commentaire" autocomplete="off"><button class="primary">Envoyer</button></form>`;
}
const rateBtns = code => { const e = noteOf(code).e || 0; return [1, 2, 3, 4, 5].map(i =>
  `<button type="button" data-star="${i}" class="${i <= e ? 'on' : ''}" aria-label="${i} sur 5">★</button>`).join('') + (e ? '<button type="button" class="link" data-star="0">effacer</button>' : ''); };
const noteAtTxt = code => { const at = noteOf(code).at; return `${Eq.me ? 'partagé avec l’équipe' : 'gardé dans ce navigateur'}${at ? ` · modifié le ${frDate(at)}` : ''}`; };
function drawEqBox() {
  const box = $('eqBox');
  if (!box || !selected || document.activeElement?.id === 'eqText' && $('eqText').value) return;
  box.innerHTML = eqBox(byCode.get(selected));
}

// ---------- discussion : fil général, sujets, réponses et commentaires des communes ----------
const SUJETS = ['Financement', 'Statut juridique', 'Locaux', 'Visites prévues', 'Organisation'];
const lastSeen = () => stored('msp-vu') || '1970';
const unread = () => Eq.me ? Eq.msgs.filter(m => m.user_id !== Eq.me.id && m.cree > lastSeen()) : [];
function msgBadge() { const n = unread().length; $('msgN').textContent = n; $('msgN').hidden = !n; }
// tout est lu : on retient la date du dernier message (date du serveur, pas de l'ordinateur)
function markSeen() { store('msp-vu', Eq.msgs.reduce((t, m) => m.cree > t ? m.cree : t, lastSeen())); msgBadge(); }
const msgTag = code => {
  const cm = Eq.me && Eq.comm.get(code);
  if (!cm) return '';
  const fresh = cm.some(m => m.user_id !== Eq.me.id && m.cree > lastSeen());
  return `<span class="tag msg${fresh ? ' new' : ''}" title="${fresh ? 'Nouveaux messages' : 'Messages de l’équipe'}">💬 ${cm.length}</span>`;
};
// « #Nom-de-commune » dans un message devient un lien vers sa fiche
const byName = new Map();
for (const c of DATA.communes) { const k = norm(c.n); if (!byName.has(k)) byName.set(k, c); }
const rich = s => esc(s).replace(/#([\p{L}\p{N}][\p{L}\p{N}'’_-]*)/gu, (m, w) => {
  const c = byName.get(norm(w.replace(/_/g, ' ')).trim());
  return c ? `<button type="button" class="link" data-code="${c.code}">${esc(c.n)}</button>` : m;
});
const when = iso => {
  const d = new Date(iso), t = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? `aujourd’hui à ${t}` : `${frDate(iso)} à ${t}`;
};
const ctxTag = m => m.zone_id ? `<button type="button" class="tag place zone" data-zshow="${m.zone_id}">◎ ${esc(Eq.zones.find(z => z.id === m.zone_id)?.nom ?? 'zone')}</button>` : m.code ? `<button type="button" class="tag place" data-code="${m.code}">📍 ${esc(byCode.get(m.code)?.n ?? m.code)}</button>`
  : `<span class="tag">${esc(m.sujet || 'Général')}</span>`;
let discF = 'tout', discReply = null, discSeen = null;
const discKeep = (f, m) => f === 'tout' || (f === 'general' && !m.code && !m.sujet && !m.zone_id) || (f === 'communes' && !!m.code) || (f === 'zones' && !!m.zone_id) || f === 's:' + m.sujet;
function discTab() {
  const el = $('discussion');
  if (!Eq.enabled) { el.innerHTML = '<h2>Discussion</h2><p>La base commune n’est pas encore branchée.</p>'; return; }
  if (!Eq.me) { el.innerHTML = '<h2>Discussion</h2><p>Connectez-vous pour lire et écrire à l’équipe.</p><div class="actions"><button class="primary" data-tab="equipe">Se connecter</button></div>'; return; }
  const a = document.activeElement;
  if (a && el.contains(a) && a.value) return; // quelqu'un écrit : on ne redessine pas
  const seen = discSeen ?? lastSeen(), ids = new Set(Eq.msgs.map(m => m.id));
  const tops = Eq.msgs.filter(m => !m.parent || !ids.has(m.parent));
  const replies = id => Eq.msgs.filter(m => m.parent === id);
  const last = m => replies(m.id).reduce((t, x) => x.cree > t ? x.cree : t, m.cree);
  const sujets = [...new Set([...SUJETS, ...Eq.msgs.map(m => m.sujet).filter(Boolean)])];
  const filters = [['tout', 'Tout'], ['general', 'Général'], ['communes', 'Communes'], ['zones', 'Zones'], ...sujets.map(s => ['s:' + s, s])]
    .map(([k, l]) => [k, l, tops.filter(m => discKeep(k, m)).length]).filter(([k, , n]) => n || k === 'tout' || k === discF);
  const threads = tops.filter(m => discKeep(discF, m)).sort((x, y) => last(y).localeCompare(last(x)));
  const li = (m, reply) => `<li class="msg${m.cree > seen && m.user_id !== Eq.me.id ? ' new' : ''}" id="m${m.id}">${dot(m.user_id)}<div class="msg-b">
      <div class="msg-h"><b>${esc(mem(m.user_id).nom)}</b>${reply ? '' : ctxTag(m)}<small class="meta">${when(m.cree)}</small></div>
      <div class="msg-t">${rich(m.txt)}</div>
      <div class="msg-a">${reply ? '' : `<button type="button" class="link" data-reply="${m.id}">Répondre</button>`}${m.user_id === Eq.me.id ? `<button type="button" class="link" data-uncomment="${m.id}">Supprimer</button>` : ''}</div>
      ${reply ? '' : `${replies(m.id).length ? `<ul class="disc sub-disc">${replies(m.id).map(r => li(r, true)).join('')}</ul>` : ''}
        ${discReply === m.id ? `<form class="eq-form" data-replyto="${m.id}"><input id="dRep" maxlength="2000" placeholder="Votre réponse…" aria-label="Réponse" autocomplete="off"><button class="primary">Répondre</button></form>` : ''}`}
    </div></li>`;
  const defSujet = discF.startsWith('s:') ? discF.slice(2) : '';
  el.innerHTML = `<h2>Discussion</h2>
    <p class="sub">Pour tout ce qui ne concerne pas qu’une commune : financement, statuts, visites… Les commentaires laissés dans les fiches arrivent aussi ici. Écrivez <b>#Nom-de-la-commune</b> (avec des tirets) pour faire un lien vers sa fiche.</p>
    <form class="disc-new" data-disc>
      <div class="disc-row"><label class="field">Sujet<select id="dSujet"><option value="">Général</option>${sujets.map(s => `<option ${s === defSujet ? 'selected' : ''}>${esc(s)}</option>`).join('')}<option value="+">Nouveau sujet…</option></select></label>
        <input id="dSujetNew" maxlength="60" placeholder="Nom du nouveau sujet" aria-label="Nom du nouveau sujet" hidden></div>
      <textarea id="dTxt" maxlength="2000" rows="3" placeholder="Écrire à l’équipe…" aria-label="Message"></textarea>
      <div class="actions"><button class="primary">Envoyer</button></div>
    </form>
    <div class="chips disc-f" role="group" aria-label="Afficher">${filters.map(([k, l, n]) => `<button type="button" class="chip" data-discf="${esc(k)}" aria-pressed="${discF === k}">${esc(l)} <small>${n}</small></button>`).join('')}</div>
    <ul class="disc">${threads.map(m => li(m, false)).join('') || '<li class="empty">Aucun message ici pour l’instant.</li>'}</ul>`;
}

// ---------- onglet Équipe : connexion et vue d'ensemble ----------
function equipeTab() {
  const el = $('equipe');
  if (!Eq.enabled) { el.innerHTML = '<h2>Équipe</h2><p>La base commune n’est pas encore branchée.</p>'; return; }
  if (!Eq.me) {
    el.innerHTML = '<h2>Se connecter à l’équipe</h2><p>Touchez votre prénom, puis entrez votre code PIN.</p><p class="sub">Chargement…</p>';
    Eq.profils().then(ps => {
      if (Eq.me || !$('equipe').classList.contains('on')) return;
      el.innerHTML = `<h2>Se connecter à l’équipe</h2><p>Touchez votre prénom, puis entrez votre code PIN pour voir les favoris et notes des autres et partager les vôtres.</p>
        <div class="profils" role="group" aria-label="Qui êtes-vous ?">${ps.map(p => `<button type="button" class="profil" data-profil="${esc(p.nom)}" style="--c:${esc(p.couleur)}"><span class="who big" style="background:${esc(p.couleur)}">${esc(p.nom[0])}</span>${esc(p.nom)}</button>`).join('')}</div>
        <form class="login" id="loginForm" hidden><input type="hidden" id="lgNom">
          <label class="field">Code PIN de <b id="lgWho"></b><input id="lgPin" type="password" inputmode="numeric" autocomplete="current-password" required></label>
          <button class="primary">Se connecter</button><p class="sub" id="lgErr" role="alert"></p></form>`;
    }).catch(() => { el.innerHTML = '<h2>Se connecter à l’équipe</h2><p>Connexion à la base impossible pour l’instant. Réessayez plus tard.</p>'; });
    return;
  }
  if (Eq.mustChange()) {
    el.innerHTML = `<h2>Choisissez votre code PIN</h2><p>Bienvenue ${esc(Eq.me.nom)} ! Le PIN provisoire doit être remplacé par le vôtre : 6 chiffres ou plus, à retenir.</p>
      <form class="login" id="pinForm"><label class="field">Nouveau PIN<input id="npin1" type="password" inputmode="numeric" autocomplete="new-password" minlength="6" required></label>
        <label class="field">Répétez le PIN<input id="npin2" type="password" inputmode="numeric" autocomplete="new-password" minlength="6" required></label>
        <button class="primary">Enregistrer</button><p class="sub" id="npErr" role="alert"></p></form>`;
    return;
  }
  const codes = [...Eq.avis.keys()].filter(c => byCode.has(c));
  const members = [...Eq.membres.values()];
  const rowsEq = codes.map(code => {
    const list = Eq.avis.get(code), favN = list.filter(a => a.fav).length, rated = list.filter(a => a.etoiles);
    return { code, list, favN, avg: rated.length ? rated.reduce((s, a) => s + a.etoiles, 0) / rated.length : 0 };
  }).filter(r => r.favN || r.avg).sort((a, b) => b.favN - a.favN || b.avg - a.avg);
  const cell = (list, id) => { const a = list.find(x => x.user_id === id); return a ? `${a.fav ? '<span class="heart-key">♥</span> ' : ''}${stars(a.etoiles)}${a.statut ? `<br><span class="tag st st-${a.statut}">${STATUTS[a.statut]}</span>` : ''}` : '<span class="meta">—</span>'; };
  const recent = [...[...Eq.avis.values()].flat().filter(a => a.txt || a.fav || a.etoiles).map(a => ({ t: a.maj, u: a.user_id, code: a.code, txt: a.txt, a })),
    ...Eq.msgs.map(x => ({ t: x.cree, u: x.user_id, code: x.code, m: x, txt: x.txt, c: true }))].sort((a, b) => b.t.localeCompare(a.t)).slice(0, 15);
  el.innerHTML = `<h2>L’équipe</h2><p>Connecté en tant que <b>${esc(Eq.me.nom)}</b> ${dot(Eq.me.id)} <button type="button" data-logout>Se déconnecter</button></p>
    <div class="actions"><button data-chip-go="accord" class="primary">♥ Communes aimées par tous</button><button data-chip-go="eq">♥ Favoris de l’équipe sur la carte</button></div>
    <h3>Favoris et notes de chacun</h3>
    ${rowsEq.length ? `<div class="scroll"><table class="compare"><thead><tr><th>Commune</th>${members.map(m => `<th>${dot(m.id)} ${esc(m.nom)}</th>`).join('')}</tr></thead><tbody>
      ${rowsEq.map(r => { const c = byCode.get(r.code); return `<tr class="${accord(r.code) ? 'best' : ''}"><th scope="row"><button class="link" data-code="${c.code}">${esc(c.n)}</button><br><span class="meta">${DEPS[c.d]}${accord(r.code) ? ' · tout le monde aime' : ''}</span></th>${members.map(m => `<td>${cell(r.list, m.id)}</td>`).join('')}</tr>`; }).join('')}
      </tbody></table></div>` : '<p>Personne n’a encore mis de favori. Touchez ♥ sur une commune.</p>'}
    <h3>Activité récente</h3>
    <ul class="eq-comm">${recent.map(r => `<li>${dot(r.u)}<span><b>${esc(mem(r.u).nom)}</b> · ${r.m ? ctxTag(r.m) : `<button class="link" data-code="${r.code}">${esc(byCode.get(r.code)?.n ?? r.code)}</button>`} <small class="meta">${frDate(r.t)}</small><br>${r.c ? '💬 ' : ''}${r.a ? `${r.a.fav ? '♥ ' : ''}${stars(r.a.etoiles)} ` : ''}${r.c ? rich(r.txt) : esc(r.txt)}</span></li>`).join('') || '<li>Rien pour l’instant.</li>'}</ul>
    <div class="actions"><button class="primary" data-tab="discussion">💬 Toute la discussion</button><button data-zopen>◎ Nos zones sur la carte</button></div>`;
}
function acct() {
  const b = $('acct');
  b.hidden = !Eq.enabled;
  b.textContent = Eq.me ? Eq.me.nom : 'Se connecter';
  b.style.setProperty('--c', Eq.me?.couleur || '#fff');
  b.classList.toggle('on', !!Eq.me);
  document.querySelectorAll('[data-chip="eq"],[data-chip="accord"],[data-chip="msg"],[data-chip="zones"]').forEach(x => { x.hidden = !Eq.me; });
  msgBadge();
}
Eq.onChange = () => {
  acct();
  if (!Eq.me) { chips.eq = chips.accord = chips.msg = chips.zones = false; }
  if (typeof rows === 'undefined') return;
  applyMine();
  if ($('comparer').classList.contains('on')) compare();
  refresh(); drawEqBox(); drawEqZones(); zPanel();
  if ($('equipe').classList.contains('on')) equipeTab();
  if ($('discussion').classList.contains('on')) { discTab(); markSeen(); }
};
document.addEventListener('visibilitychange', () => { if (!document.hidden && Eq.me) Eq.refresh().catch(() => {}); });
setInterval(() => { if (!document.hidden && Eq.me) Eq.refresh().catch(() => {}); }, 60000);

const stepper = i => `<button class="icon-btn" data-step="-1" aria-label="Commune précédente de la liste" ${i <= 0 ? 'disabled' : ''}>‹</button>
  <span>${i >= 0 ? `${nf(i + 1)} sur ${nf(rows.length)} dans la liste` : 'hors de la liste filtrée'}</span>
  <button class="icon-btn" data-step="1" aria-label="Commune suivante de la liste" ${i < 0 || i >= rows.length - 1 ? 'disabled' : ''}>›</button>
  <span><kbd>↑</kbd> <kbd>↓</kbd></span>`;

function select(c, { move = false } = {}) {
  if (!$('zpanel').hidden && !zTrace) zOpen(false);
  selected = c.code;
  const p = score(c, pros()), a = auto(c), pick = picks.get(c.code), n = noteOf(c.code), adj = zoneAdj(c), s = sc(c);
  const nMsg = Eq.me ? (Eq.comm.get(c.code) || []).length : 0;
  const i = rows.findIndex(r => r.c.code === c.code);
  const hl = x => x ? `${x[1]} min — ${esc(hopName(x[0]))}` : '—';
  const route = (x, label) => x ? `<a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&origin=${c.p}&destination=${DATA.hopitaux[x[0]].p}" title="Itinéraire Google Maps, avec le trafic">Trajet ${label}</a>` : '';
  const bar = (label, v) => `<span>${label}</span><span class="bar"><i style="width:${v}%"></i></span><span>${v}</span>`;
  const near = nearby(c);
  $('panel').innerHTML = `<div class="phead">
      <div><h2>${pick ? '★ ' : ''}${esc(c.n)}</h2><p class="sub">${esc(c.cp)} · ${DEPS[c.d]} · ${nf(c.pop)} habitants<br>${esc(c.epci)}</p>
        <div class="stepper">${stepper(i)}</div>
        ${Eq.enabled ? `<button type="button" class="disc-btn" data-jump="eqComm">💬 ${nMsg ? `${nMsg} message${nMsg > 1 ? 's' : ''}` : 'Discuter'}</button>` : ''}</div>
      ${heart(c.code)}<button class="icon-btn" data-close aria-label="Fermer la fiche" title="Fermer (Échap)">✕</button>
    </div>
    <div class="pbody">
      <nav class="toc" aria-label="Aller à">${[['s-top', 'Résumé'], ['s-avis', 'Mon avis'], ...(Eq.enabled ? [['eqBox', 'Équipe']] : []), ['s-pc', 'Pour et contre'], ['s-trajet', 'Trajets'], ['s-sante', 'Soignants'], ['s-vie', 'Vivre'], ['s-immo', 'Immobilier'], ['simu', 'Aides']]
        .map(([id, l]) => `<button type="button" data-jump="${id}">${l}</button>`).join('')}</nav>
      <div class="scorebox" id="s-top">
        <div class="ring" style="--v:${s};--ringc:${RAMP[scBucket(s)]}" role="img" aria-label="Score ${s} sur 100"><span><b>${s}<small>/100</small></b></span></div>
        <div class="bars">${bar('Besoin', p.besoin)}${bar('Hôpital', p.hop)}${bar('Bassin', p.bassin)}${bar('Place libre', p.libre)}</div>
      </div>
      ${adj ? `<p class="sub">${adj > 0 ? `+${adj} points : dans une zone que l’équipe adore` : '−15 points : dans une zone « surtout pas »'} (réglage dans « Nos zones »).</p>` : ''}
      <div class="tiles">
        <div class="tile t-ch">CH le plus proche<b>${min(c.ch)}</b>${c.ch ? esc(hopName(c.ch[0])) : ''}</div>
        <div class="tile t-chu">CHU le plus proche<b>${min(c.chu)}</b>${c.chu ? esc(hopName(c.chu[0])) : ''}</div>
        <div class="tile t-zip">Zonage médecins<b>${c.mg ?? '—'}</b>${c.mg === 'ZIP' ? 'prioritaire' : c.mg === 'ZAC' ? 'complémentaire' : 'hors zonage'}</div>
        <div class="tile ${c.frr ? 't-frr' : ''}">Exonération d'impôt<b>${c.frr ? (c.frr === 'plus' ? 'FRR+' : 'FRR') : 'Non'}</b>${c.frr ? esc(FRR[c.frr]) : 'pas classée FRR'}</div>
      </div>
      <section class="suivi" id="s-avis" aria-label="Mon avis">
        <h3>Mon avis ${heart(c.code)}<span class="rate" id="myRate" role="group" aria-label="Ma note sur 5">${rateBtns(c.code)}</span></h3>
        <p class="sub" id="noteAt">${noteAtTxt(c.code)}</p>
        <div class="seg" role="group" aria-label="Statut">${Object.entries(STATUTS).map(([k, v]) =>
          `<button type="button" class="st-${k}" data-st="${k}" aria-pressed="${n.st === k}">${v}</button>`).join('')}</div>
        <textarea id="noteTxt" data-code="${c.code}" placeholder="Notes : contact à la mairie, locaux vus, loyer, impressions de visite…" aria-label="Notes sur ${esc(c.n)}">${esc(n.txt)}</textarea>
      </section>
      ${Eq.enabled ? `<section id="eqBox" class="eq" aria-label="L’équipe">${eqBox(c)}</section>` : ''}
      ${pick ? `<div class="note"><b>Piste suggérée : ${esc(pick.titre)}</b>${list('pros', pick.pros)}${list('cons', pick.cons)}<b>À demander :</b> ${esc(pick.ask)}</div>` : ''}
      <h3 id="s-pc">Avantages</h3>${list('pros', a.pro)}
      <h3>Inconvénients</h3>${list('cons', a.con)}
      <div id="s-trajet">${equipe(c)}</div>
      <div id="s-sante">${soignants(c)}${sport(c)}</div>
      <div id="s-vie">${vie(c)}</div>
      <div id="s-immo">${immo(c)}${annonces(c)}</div>
      ${aides(c)}
      ${near.length ? `<h3>Autres communes candidates autour</h3><ul class="near">${near.map(({ o, d }) => {
        const s = sc(o);
        return `<li><button data-code="${o.code}"><span class="sc b${scBucket(s)}">${s}</span><span class="grow"><strong>${esc(o.n)}</strong>
          <span class="meta">· ${dec(d)} km · ${o.mg ?? '?'}${o.msp.length ? ' · maison de santé' : ''}</span></span>${favs.has(o.code) ? '<span class="heart-key">♥</span>' : ''}${stTag(o.code)}</button></li>`;
      }).join('')}</ul>` : ''}
      <details><summary>Tous les chiffres</summary><dl>
        <dt>CH</dt><dd>${hl(c.ch)}</dd>
        <dt>CHU</dt><dd>${hl(c.chu)}</dd>
        <dt>Médecins</dt><dd>${MG[c.mg] ?? 'Non renseigné'}</dd>
        <dt>Kinés</dt><dd>${MK[c.mk] ?? 'Non renseigné'}</dd>
        <dt>Infirmiers</dt><dd>${IDE[c.ide] ?? 'Non renseigné'}</dd>
        <dt>FRR</dt><dd>${FRR[c.frr] ?? 'Non classée'}</dd>
        <dt>Généralistes</dt><dd>${dec(c.amg)} consultations/an/hab. (moy. ${dec(DATA.ref.amg)})</dd>
        <dt>Accès kinés</dt><dd>${c.amk == null ? '—' : Math.round(c.amk)} ETP/100 000 (moy. ${Math.round(DATA.ref.amk)})</dd>
        <dt>Accès infirmiers</dt><dd>${c.aide == null ? '—' : Math.round(c.aide)} ETP/100 000 (moy. ${Math.round(DATA.ref.aide)})</dd>
        <dt>Bassin 8 km</dt><dd>${nf(c.bassin)} habitants</dd>
        <dt>Pharmacies</dt><dd>${c.ph}</dd>
        <dt>Maisons de santé</dt><dd>${c.msp.length ? esc(c.msp.join(', ')) : c.mspNear ? `Aucune ici. Plus proche : environ ${c.mspNear[1]} km (${esc(c.mspNear[2])})` : '—'}</dd>
        <dt>Territoire de santé</dt><dd>${esc(c.tvs) || '—'}</dd>
      </dl></details>
      <h3>Pour aller plus loin</h3>
      <div class="actions" style="margin-top:6px">
        <a class="btn" target="_blank" rel="noopener" href="https://www.insee.fr/fr/statistiques/2011101?geo=COM-${c.code}" title="Âges, logements, emploi : dossier complet de l'Insee">Dossier Insee</a>
        <a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${c.p}">Google Maps</a>
      </div>
      ${visite(c)}
    </div>
    <div class="pfoot">${route(c.ch, 'CH')}${route(c.chu, 'CHU')}
      <button class="btn" data-copylink="${c.code}">Copier le lien</button>
      <button class="btn" data-print title="Fiche complète avec les questions à poser et de la place pour noter">Fiche de visite</button></div>`;
  $('panel').hidden = false;
  $('panel').querySelector('.pbody').scrollTop = 0;
  $('carte').classList.add('has-panel');
  ring.setLatLng(c.p).addTo(map);
  if (move) {
    // on décale le centre pour que la commune ne soit pas cachée par la fiche
    const zoom = Math.max(map.getZoom(), 10.5), offset = mobile() ? L.point(0, map.getSize().y * 0.3) : L.point(200, 0);
    map.setView(map.unproject(map.project(c.p, zoom).add(offset), zoom), zoom);
  }
  document.querySelectorAll('#list li').forEach(li => li.classList.toggle('sel', li.dataset.row === c.code));
  history.replaceState(null, '', '#c=' + c.code);
}

function closePanel() {
  selected = null;
  $('panel').hidden = true;
  $('carte').classList.remove('has-panel');
  ring.remove();
  document.querySelectorAll('#list li.sel').forEach(li => li.classList.remove('sel'));
  history.replaceState(null, '', location.pathname + location.search);
}

function setView(view) {
  $('carte').classList.toggle('view-map', view === 'map');
  $('carte').classList.toggle('view-list', view === 'list');
  $('switch').textContent = view === 'map' ? 'Voir la liste' : 'Voir la carte';
}

// depuis l'onglet Équipe, la fiche s'ouvre par-dessus l'onglet, sans passer à la carte
const panelHome = $('panel').parentNode;
function panelOut(on) {
  const p = $('panel');
  if (on === p.classList.contains('eq')) return;
  p.classList.toggle('eq', on);
  (on ? document.querySelector('main') : panelHome).append(p);
}

function goTo(code) {
  const c = byCode.get(code);
  if (!c) return;
  if ($('equipe').classList.contains('on')) { panelOut(true); select(c); return; }
  tab('carte');
  setView('map');
  select(c, { move: true });
}

// passer à la commune précédente ou suivante de la liste
function step(d) {
  if (!rows.length) return;
  let i = rows.findIndex(r => r.c.code === selected);
  i = i < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, i + d));
  if (i >= shown) { shown = Math.ceil((i + 1) / 40) * 40; drawList(); }
  select(rows[i].c, { move: true });
  document.querySelector(`#list li[data-row="${rows[i].c.code}"]`)?.scrollIntoView({ block: 'nearest' });
}

// redessine liste et carte sans perdre la position de défilement
function refresh() {
  const top = document.querySelector('aside').scrollTop;
  render(true);
  document.querySelector('aside').scrollTop = top;
}

function tab(name) {
  if (Eq.me && Eq.mustChange()) name = 'equipe'; // PIN provisoire : rien d'autre avant d'en choisir un
  document.querySelectorAll('.tab').forEach(s => s.classList.toggle('on', s.id === name));
  document.querySelectorAll('#tabs button,#moreMenu button').forEach(b => {
    b.classList.toggle('on', b.dataset.tab === name);
    b.toggleAttribute('aria-current', b.dataset.tab === name);
  });
  document.querySelector('[data-navmore]').classList.toggle('on', ['metiers', 'methode'].includes(name));
  $('moreMenu').hidden = true;
  if (name !== 'equipe' && $('panel').classList.contains('eq')) {
    panelOut(false);
    if (name !== 'carte' || !selected) closePanel();
    else setTimeout(() => select(byCode.get(selected), { move: true }));
  }
  if (name !== 'discussion') discSeen = null;
  if (name === 'carte') map.invalidateSize();
  else $(name).scrollTop = 0;
  if (name === 'comparer') compare();
  if (name === 'reco') pages();
  if (name === 'equipe') equipeTab();
  if (name === 'discussion') { discSeen = lastSeen(); discReply = null; discTab(); markSeen(); }
}

function setStatus(code, st) {
  const same = noteOf(code).st === st;
  setNote(code, { st: same ? '' : st });
  document.querySelectorAll('#panel [data-st]').forEach(b => b.setAttribute('aria-pressed', !same && b.dataset.st === st));
  const at = noteOf(code).at;
  if ($('noteAt')) $('noteAt').textContent = noteAtTxt(code);
  toast(same ? 'Statut retiré' : `${byCode.get(code).n} : ${STATUTS[st].toLowerCase()}`);
  refresh();
}

function toggleFav(code) {
  const added = !favs.has(code);
  added ? favs.add(code) : favs.delete(code);
  saveFavs();
  pushMine(code);
  toast(`${byCode.get(code).n} ${added ? 'ajoutée aux' : 'retirée des'} favoris`);
  refresh();
  document.querySelectorAll(`[data-fav="${code}"]`).forEach(b => {
    b.setAttribute('aria-pressed', added);
    b.setAttribute('aria-label', added ? 'Retirer des favoris' : 'Ajouter aux favoris');
  });
  if ($('comparer').classList.contains('on')) compare();
}

// ---------- comparaison des favoris ----------
function compare() {
  const set = [...favs].map(code => byCode.get(code));
  const tools = `<div class="actions no-print">
      <button data-export title="Favoris, statuts et notes dans un fichier, pour les garder ou les passer à un autre navigateur">Sauvegarder favoris et notes</button>
      <button data-import>Restaurer une sauvegarde</button></div>`;
  if (!set.length) {
    $('comparer').innerHTML = `<h2>Comparer vos favoris</h2><p>Aucune commune en favori. Touchez ♥ sur la carte, dans la liste ou dans « Pistes suggérées », puis revenez ici pour les comparer côte à côte.</p>
      <div class="actions"><button class="primary" data-tab="reco">Voir les pistes suggérées</button><button data-tab="carte">Retour à la carte</button></div>
      <h2>Vous avez une sauvegarde ?</h2>${tools}`;
    return;
  }
  const best = (values, dir) => {
    const nums = values.filter(v => v != null);
    if (set.length < 2 || new Set(nums).size < 2) return () => false;
    const target = dir === 'max' ? Math.max(...nums) : Math.min(...nums);
    return v => v === target;
  };
  const row = (label, html, value, dir) => {
    const isBest = value ? best(set.map(value), dir) : () => false;
    return `<tr><th scope="row">${label}</th>${set.map(c => `<td class="${value && isBest(value(c)) ? 'best' : ''}">${html(c)}</td>`).join('')}</tr>`;
  };
  set.sort((a, b) => sc(b) - sc(a));
  $('comparer').innerHTML = `<h2>Comparer vos favoris</h2>
    <p>${set.length} commune${set.length > 1 ? 's' : ''}, de la meilleure note à la moins bonne. En vert, la meilleure valeur de chaque ligne.</p>
    <div class="actions no-print" style="margin-bottom:12px"><button class="primary" data-share>Copier le lien à envoyer aux potes</button>
      <button data-csv title="Fichier .csv lisible dans Excel, LibreOffice ou Google Sheets">Exporter en tableur</button>
      <button data-print>Imprimer</button></div>
    <p id="shareBox" hidden><input id="share" readonly aria-label="Lien de partage"></p>
    <div class="scroll"><table class="compare">
      <thead><tr><th>Commune</th>${set.map(c => `<th scope="col"><button class="link" data-code="${c.code}">${esc(c.n)}</button> ${heart(c.code)}<br><span class="meta">${DEPS[c.d]} · ${nf(c.pop)} hab.</span></th>`).join('')}</tr></thead>
      <tbody>
        ${row('Score', c => `<b>${sc(c)}</b>/100<span class="bar"><i style="width:${sc(c)}%"></i></span>`, sc, 'max')}
        ${row('Où on en est', c => stTag(c.code) || '<span class="meta">Pas de statut</span>')}
        ${row('CH le plus proche', c => `${min(c.ch)}<br><span class="meta">${c.ch ? esc(hopName(c.ch[0])) : ''}</span>`, c => c.ch?.[1], 'min')}
        ${row('CHU le plus proche', c => `${min(c.chu)}<br><span class="meta">${c.chu ? esc(hopName(c.chu[0])) : ''}</span>`, c => c.chu?.[1], 'min')}
        ${row('Médecins', c => c.mg ?? '—')}
        ${row('Kinés', c => MK[c.mk] ?? '—')}
        ${row('Infirmiers', c => IDE[c.ide] ?? '—')}
        ${row('Classement FRR', c => FRR[c.frr] ?? 'Non')}
        ${row('Accès aux généralistes', c => `${dec(c.amg)}<br><span class="meta">plus bas = plus de besoin</span>`, c => c.amg, 'min')}
        ${row('Population à 8 km', c => nf(c.bassin), c => c.bassin, 'max')}
        ${row('Maison de santé', c => c.msp.length ? 'Déjà sur place' : c.mspNear ? `à ${c.mspNear[1]} km (${esc(c.mspNear[2])})` : '—')}
        ${row('Pharmacies', c => c.ph)}
        ${STE ? row(`Jusqu’à ${STE.nom}`, c => ste(c) ? `${hm(ste(c)[0])}<br><span class="meta">${nf(ste(c)[1])} km</span>` : '—', c => ste(c)?.[0], 'min') : ''}
        ${homes.length ? row('Trajet le plus long de l’équipe', c => hm(teamMax(c)), c => teamMax(c), 'min') : ''}
        ${row('Kinés à 10 km', c => nf(ex(c).s?.mk10 ?? 0), c => ex(c).s?.mk10, 'min')}
        ${row('Généralistes à 10 km', c => nf(ex(c).s?.mg10 ?? 0))}
        ${row('Clubs d’athlé à 10 km', c => nf(ex(c).cl?.ath10 ?? 0), c => ex(c).cl?.ath10, 'max')}
        ${row('Pistes d’athlé à 10 km', c => nf(ex(c).e?.ath10 ?? 0), c => ex(c).e?.ath10, 'max')}
        ${row('Gare', c => ex(c).v?.gare ? `${dec(ex(c).v.gare[1])} km` : '—', c => ex(c).v?.gare?.[1], 'min')}
        ${row('Collège', c => ex(c).v?.col ? 'Sur place' : ex(c).v ? `à ${dec(ex(c).v.colD)} km` : '—')}
        ${row('60 ans et plus', c => ex(c).p ? `${ex(c).p.p60} %` : '—')}
        ${row('Niveau de vie médian', c => ex(c).r?.med ? eur(ex(c).r.med) : '—')}
        ${row('Montagne', c => ex(c).m ? (ex(c).m === 'totalité' ? 'Oui' : 'En partie') : 'Non')}
        ${row('Maison (prix médian)', c => prix(c, 'm') ? `${m2(prix(c, 'm'))}<br><span class="meta">≈ ${eur(prix(c, 'm').v)} pour ${prix(c, 'm').s} m²</span>` : '—', c => prix(c, 'm')?.p, 'min')}
        ${row('Appartement', c => m2(prix(c, 'a')), c => prix(c, 'a')?.p, 'min')}
        ${row('Local professionnel', c => m2(prix(c, 'l')), c => prix(c, 'l')?.p, 'min')}
        ${row('Terrain à bâtir', c => prix(c, 't') ? `${m2(prix(c, 't'))}<br><span class="meta">≈ ${eur(prix(c, 't').v)} pour ${nf(prix(c, 't').s)} m²</span>` : '—', c => prix(c, 't')?.p, 'min')}
        ${row('Piste suggérée', c => picks.has(c.code) ? esc(picks.get(c.code).titre) : '<span class="meta">Pas analysée à la main</span>')}
        ${row('Vos notes', c => noteOf(c.code).txt ? `<div class="notes-cell">${esc(noteOf(c.code).txt)}</div>` : '<span class="meta">—</span>')}
      </tbody></table></div>
    <h2 class="no-print">Garder vos notes en lieu sûr</h2>
    <p class="no-print">Favoris, statuts et notes restent dans ce navigateur. Sauvegardez-les dans un fichier pour les retrouver sur un autre ordinateur ou les passer à un associé.</p>${tools}`;
}

// ---------- exports et sauvegarde ----------
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const today = () => new Date().toISOString().slice(0, 10);
function exportCsv() {
  const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Commune', 'Code postal', 'Département', 'Habitants', 'Score', 'CH le plus proche', 'Minutes CH', 'CHU le plus proche', 'Minutes CHU',
    'Zonage médecins', 'Zonage kinés', 'Zonage infirmiers', 'FRR', 'Maison de santé',
    'Maison €/m²', 'Appartement €/m²', 'Local pro €/m²', 'Terrain à bâtir €/m²',
    'Généralistes ici', 'Kinés ici', 'Kinés à 10 km', 'Podologues à 10 km', 'Clubs athlé à 10 km', 'Pistes athlé à 10 km',
    'Gare (km)', 'Collège (km, 0 = sur place)', '60 ans et + (%)', 'Niveau de vie médian (€)', 'Montagne', 'Saint-Étienne (min)', 'Saint-Étienne (km)', 'Trajet max équipe (min)', 'Statut', 'Notes'];
  const lines = [...favs].map(code => byCode.get(code)).sort((a, b) => sc(b) - sc(a)).map(c => [
    c.n, c.cp, DEPS[c.d], c.pop, sc(c), c.ch && hopName(c.ch[0]), c.ch?.[1], c.chu && hopName(c.chu[0]), c.chu?.[1],
    c.mg, MK[c.mk], IDE[c.ide], FRR[c.frr] ?? 'Non', c.msp.length ? c.msp.join(', ') : c.mspNear ? `à ${c.mspNear[1]} km (${c.mspNear[2]})` : '',
    ...['m', 'a', 'l', 't'].map(t => prix(c, t)?.p),
    ex(c).s?.mg, ex(c).s?.mk, ex(c).s?.mk10, ex(c).s?.po10, ex(c).cl?.ath10, ex(c).e?.ath10,
    ex(c).v?.gare?.[1], ex(c).v ? (ex(c).v.col ? 0 : ex(c).v.colD) : '', ex(c).p?.p60, ex(c).r?.med, ex(c).m ?? 'non', ste(c)?.[0], ste(c)?.[1], teamMax(c) ?? '', STATUTS[noteOf(c.code).st], noteOf(c.code).txt]);
  download(`maison-de-sante-favoris-${today()}.csv`, '﻿' + [head, ...lines].map(l => l.map(cell).join(';')).join('\r\n'), 'text/csv;charset=utf-8');
  toast('Tableau exporté');
}
function exportData() {
  download(`maison-de-sante-sauvegarde-${today()}.json`, JSON.stringify({ favs: [...favs], notes, date: today() }, null, 2), 'application/json');
  toast('Sauvegarde téléchargée');
}
async function importData(file) {
  try {
    const data = JSON.parse(await file.text());
    let n = 0;
    (data.favs || []).filter(c => byCode.has(c)).forEach(c => { favs.add(c); n++; });
    for (const [code, v] of Object.entries(data.notes || {})) {
      if (!byCode.has(code) || !v || typeof v !== 'object') continue;
      const st = STATUTS[v.st] ? v.st : undefined, txt = typeof v.txt === 'string' && v.txt ? v.txt : undefined;
      if (!st && !txt && !v.e) continue;
      notes[code] = { st, txt, e: Number.isInteger(v.e) && v.e >= 1 && v.e <= 5 ? v.e : undefined, at: typeof v.at === 'string' ? v.at : today() };
      n++;
    }
    saveFavs(); saveNotes(); render(); compare();
    if (Eq.me) new Set([...favs, ...Object.keys(notes)]).forEach(pushMine);
    if (selected) select(byCode.get(selected));
    toast(n ? 'Sauvegarde restaurée' : 'Rien à restaurer dans ce fichier');
  } catch {
    toast('Fichier illisible : choisissez une sauvegarde .json de ce site');
  }
}

function share() {
  const url = `${location.origin}${location.pathname}#favs=${[...favs].join(',')}`;
  const fallback = () => { $('shareBox').hidden = false; $('share').value = url; $('share').select(); };
  navigator.clipboard ? navigator.clipboard.writeText(url).then(() => toast('Lien copié'), fallback) : fallback();
}

// ---------- pages de texte ----------
function pages() {
  const card = p => {
    const c = byCode.get(p.code), s = sc(c);
    return `<article class="card">
      <header><span class="sc b${scBucket(s)}">${s}</span><div><h3>${esc(c.n)}</h3><span class="meta">${DEPS[c.d]} · ${nf(c.pop)} hab.</span></div>${heart(c.code)}</header>
      <p class="sub">${esc(p.titre)}</p>
      <span class="tags">${stTag(c.code)}<span class="tag ${c.mg === 'ZIP' ? 'zip' : ''}">${c.mg}</span>${c.frr ? '<span class="tag frr">FRR</span>' : ''}<span class="tag">CH ${min(c.ch)}</span><span class="tag">CHU ${min(c.chu)}</span></span>
      ${list('pros', p.pros)}${list('cons', p.cons)}<p><b>À demander :</b> ${esc(p.ask)}</p>
      <div class="actions"><button data-code="${c.code}">Voir sur la carte</button></div></article>`;
  };
  const frrTop = DATA.communes.filter(c => c.frr && c.mg === 'ZIP' && !c.msp.length && !picks.has(c.code))
    .map(c => ({ c, s: sc(c) })).sort((a, b) => b.s - a.s).slice(0, 8);
  const cards = (g, nouveaux) => `<div class="cards">${PICKS.filter(p => p.g === g && NOUVEAUX.includes(byCode.get(p.code).d) === nouveaux).map(card).join('')}</div>`;
  const table = list => `<div class="scroll"><table><thead><tr><th>Commune</th><th>Score</th><th>Département</th><th>CH</th><th>CHU</th><th>Favori</th></tr></thead><tbody>
      ${list.map(({ c, s }) => `<tr><td><button class="link" data-code="${c.code}">${esc(c.n)}</button></td><td>${s}</td><td>${DEPS[c.d]}</td><td>${min(c.ch)}</td><td>${min(c.chu)}</td><td>${heart(c.code)}</td></tr>`).join('')}
    </tbody></table></div>`;
  const followed = Object.values(notes).filter(n => n.st && n.st !== 'ecarte').length;
  $('reco').innerHTML = `<div class="hero"><div class="hero-t"><h1>Pistes suggérées pour notre maison de santé</h1><p>Communes étudiées une à une, avec ce qu’il faut demander à la mairie avant d’aller plus loin.</p></div>
      <div class="stats"><div><b>${PICKS.length}</b>communes analysées</div><div><b>${nf(DATA.communes.length)}</b>sur la carte</div><div><b>${favs.size}</b>favori${favs.size > 1 ? 's' : ''}</div><div><b>${followed}</b>en cours de suivi</div></div></div>
    <h2>Les pistes à appeler en premier</h2>
    <p>Zone prioritaire pour les médecins, pas de maison de santé recensée dans la commune, et mes recherches web n’y ont repéré ni maison ni pôle de santé. Une recherche web ne remplace pas un appel à la mairie. L'ordre ci-dessous tient compte de ces vérifications, pas seulement du score.</p>
    <h3 class="region">Ain, Ardèche, Drôme, Isère, Loire, Rhône et Savoies</h3>
    ${cards('A', false)}
    <h3 class="region">Bourgogne, Haute-Loire, Lozère, Vaucluse et Alpes du Sud</h3>
    <p>Recherches plus rapides que pour les premières communes : ne rien avoir trouvé ne prouve pas qu’il n’existe rien. En Côte-d’Or et Saône-et-Loire, les zonages kinés et infirmiers manquent.</p>
    ${cards('A', true)}
    <h2>Bons chiffres, mais quelqu'un est déjà là</h2>
    <p>À envisager si vous préférez rejoindre ou renforcer une structure plutôt qu'en créer une.</p>
    <h3 class="region">Ain, Ardèche, Drôme, Isère, Loire, Rhône et Savoies</h3>
    ${cards('B', false)}
    <h3 class="region">Bourgogne, Haute-Loire, Lozère, Vaucluse et Alpes du Sud</h3>
    ${cards('B', true)}
    <h2>Prioritaires et classées FRR : l'avantage fiscal en plus</h2>
    <p>Sélection automatique (ZIP, FRR, pas de maison de santé dans la commune). Je n'ai <b>pas</b> vérifié ces communes par des recherches web, et leur CHU est souvent loin.</p>
    ${table(frrTop)}
    <h2>Deux autres communes à regarder</h2>
    <p>En zone complémentaire (ZAC) pour les médecins, sans maison de santé dans la commune :</p>
    <div class="actions"><button data-code="74123">Faverges-Seythenex</button><button data-code="74037">Boëge</button></div>`;

  $('metiers').innerHTML = `<h2>Monter la maison de santé</h2>
    <ul><li>Équipe minimale : <b>2 médecins généralistes et 1 professionnel paramédical</b> (<a href="${SRC.msp}" target="_blank" rel="noopener">ARS</a>), réunis autour d'un projet de santé validé par l'ARS.</li>
    <li>Aide au démarrage de l'ARS : jusqu'à 50 000 €, une seule fois. Investissement de la Région : plafond de 250 000 € en zone déficitaire (à confirmer pour 2026).</li>
    <li>Ensuite, l'Assurance maladie verse une rémunération annuelle après signature de l'accord conventionnel interprofessionnel (ACI).</li></ul>
    <h2>Par métier</h2>
    <div class="scroll"><table><thead><tr><th>Métier</th><th>Zonage</th><th>Ce qui change pour vous</th></tr></thead><tbody>
    <tr><td>Médecins généralistes</td><td>ZIP / ZAC / hors zonage (2026)</td><td>Primo-installation : 10 000 € en ZIP, 5 000 € en ZAC. En ZIP : forfait médecin traitant +10 %, majoré pour un primo-installé (50 %, 30 %, 10 % sur 3 ans). Cabinet secondaire : 3 000 € en ZIP. CESP pour les étudiants : 1 200 € brut/mois.</td></tr>
    <tr><td>Kinés</td><td>4 niveaux (en vigueur depuis nov. 2024)</td><td>Très sous-dotée : contrat d'aide jusqu'à 49 000 € (reprise de cabinet) ou 34 000 €. Non prioritaire : conventionnement limité. Zonage arrêté pour 2 ans, donc susceptible de changer : vérifiez auprès de la CPAM, ainsi que les conditions propres aux jeunes diplômés.</td></tr>
    <tr><td>Infirmiers</td><td>5 niveaux (2026)</td><td>Très sous-dotée : aides à l'installation jusqu'à 27 500 € ou 37 500 € sur 5 ans selon le contrat. Zones sur-dotées : installation libérale très limitée.</td></tr>
    <tr><td>Podologues</td><td>Aucun zonage trouvé chez l'ARS</td><td>Regardez surtout le bassin de population, la part de personnes âgées et la concurrence locale (non calculée ici).</td></tr>
    <tr><td>Médecin du sport</td><td>Pas de zonage propre</td><td>S'il exerce aussi comme généraliste, le zonage médecins peut s'appliquer et il pourrait compter parmi les deux généralistes : à confirmer avec l'ARS et l'Ordre. Les secteurs de montagne et de stations sont à regarder.</td></tr>
    <tr><td>Neurologue, psychiatre</td><td>Pas de zonage trouvé</td><td>Ils ne remplacent pas les deux généralistes. Avis de bon sens, non chiffré : privilégiez un bon lien avec l'hôpital (filtre « CHU à portée ») et un grand bassin ; un neurologue devra aussi penser à l'accès au matériel (EEG, EMG).</td></tr>
    </tbody></table></div>
    <p class="sub">Attention : ces montants et la subvention régionale viennent des pages d’<b>Auvergne-Rhône-Alpes</b>. En Bourgogne-Franche-Comté, PACA et Occitanie, les aides régionales peuvent différer : voyez l’ARS concernée.</p>
    <p class="sub">Montants indicatifs lus sur les pages <a href="${SRC.aides}" target="_blank" rel="noopener">aides de l'ARS</a> et <a href="${SRC.paps}" target="_blank" rel="noopener">PAPS</a> : ils peuvent changer.</p>
    <h2>Impôts : France Ruralités Revitalisation (FRR)</h2>
    <p>L'ouverture d'un cabinet libéral dans une commune classée peut être exonérée d'impôt sur les bénéfices (<a href="${SRC.frr}" target="_blank" rel="noopener">Service-Public, fiche F31139</a>).</p>
    <ul><li>Création ou reprise entre le 1er juillet 2024 et le 31 décembre 2029 (à partir de 2025 en FRR+).</li>
    <li>Exonération totale pendant 5 ans, puis 25 %, 50 % et 75 % des bénéfices imposés les 6e, 7e et 8e années.</li>
    <li>Déclaration contrôlée obligatoire en FRR : le régime micro est exclu (il est admis en FRR+).</li>
    <li>Si plus de 25 % de l'activité se fait hors zone, cette part est imposée.</li>
    <li>Plafond d'aides de 300 000 € sur 3 ans ; pas de cumul avec d'autres zonages fiscaux, choix à faire dans les 6 mois.</li>
    <li>La cotisation foncière (CFE) et la taxe foncière ne sont exonérées que si la commune ou l'intercommunalité l'a voté.</li></ul>
    <p>La carte utilise la <a href="${SRC.frrList}" target="_blank" rel="noopener">liste officielle de juillet 2025</a>. Un changement plus récent n'y figurerait pas : faites confirmer par le service des impôts ou un expert-comptable.</p>
    <h2>La suite, dans l'ordre</h2>
    <ol><li>Fixer le noyau de l'équipe et qui s'installe quand.</li><li>Choisir 3 ou 4 communes ici et les visiter.</li>
    <li>Appeler la mairie, la communauté de communes et la CPTS : projet existant ? locaux ? logement ?</li>
    <li>Contacter l'ARS (délégation du département) et la CPAM pour confirmer zonages et aides.</li><li>Rédiger le projet de santé, puis chercher les financements.</li></ol>`;

  $('methode').innerHTML = `<h2>D'où viennent les données</h2>
    <ul><li><a href="${SRC.zonages}" target="_blank" rel="noopener">ARS Auvergne-Rhône-Alpes</a> : médecins 2026, kinés 2024, infirmiers 2026.</li>
    <li><a href="${SRC.zBfc}" target="_blank" rel="noopener">Bourgogne-Franche-Comté</a> : médecins novembre 2025. Aucune liste trouvée pour les kinés et les infirmiers (quelques communes de Saône-et-Loire rattachées à Auvergne-Rhône-Alpes sont renseignées).</li>
    <li><a href="${SRC.zPaca}" target="_blank" rel="noopener">PACA</a> : médecins janvier 2026, kinés juin 2025, infirmiers arrêté d’août 2020 (le plus récent trouvé). Les arrêtés kinés et infirmiers sont des documents scannés, lus par reconnaissance de texte : à confirmer pour la commune qui vous intéresse.</li>
    <li><a href="${SRC.zOcc}" target="_blank" rel="noopener">Occitanie</a> (Lozère) : médecins octobre 2026, kinés et infirmiers 2025.</li>
    <li><a href="${SRC.apl}" target="_blank" rel="noopener">Accessibilité potentielle localisée (DREES)</a> 2024 : généralistes, kinés, infirmiers.</li>
    <li><a href="${SRC.finess}" target="_blank" rel="noopener">Répertoire FINESS</a> (novembre 2026) : hôpitaux, maisons de santé, pharmacies.</li>
    <li><a href="${SRC.frrList}" target="_blank" rel="noopener">Communes classées FRR et FRR+</a> (DGCL, juillet 2025).</li>
    <li><a href="https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres-geolocalisees" target="_blank" rel="noopener">Demandes de valeurs foncières (DVF)</a>, ventes ${PYEARS} : prix médians au m² des maisons, appartements, locaux professionnels et terrains à bâtir. Seules les ventes d'un seul bien sont gardées (une maison avec ou sans garage, un local, un terrain à bâtir nu), et les prix aberrants sont écartés. Quand une commune a trop peu de ventes, le calcul inclut les communes à 5 puis 10 km : la fiche le précise. La surface d'un local est celle déclarée, sans l'état du bâtiment.</li>
    <li><a href="https://www.insee.fr/fr/statistiques/8217525" target="_blank" rel="noopener">Base permanente des équipements 2025 (Insee)</a> : soignants libéraux installés (par adresse d’exercice), écoles, collèges, lycées, gares, supermarchés, équipements sportifs.</li>
    <li><a href="https://www.data.gouv.fr/datasets/donnees-geocodees-issues-du-recensement-des-licences-et-clubs-aupres-des-federations-sportives-agreees-par-le-ministere-charge-des-sports" target="_blank" rel="noopener">Clubs par fédération et par commune, 2023 (INJEP)</a> et <a href="https://equipements.sports.gouv.fr/" target="_blank" rel="noopener">Data ES (ministère des Sports)</a> pour les noms des pistes et parcours. Les clubs sans fédération n’y figurent pas.</li>
    <li><a href="https://data.ameli.fr/" target="_blank" rel="noopener">Ameli, démographie des libéraux ${AGE_AN}</a> : âge des généralistes, kinés, podologues et infirmiers, par département (pas de chiffre public par commune).</li>
    <li>Insee : recensement 2022 (âges de la population) et Filosofi 2021 (niveau de vie) ; Cerema : communes soumises à la loi Montagne ; FINESS : sièges des CPTS.</li>
    <li>Trajets depuis vos domiciles : calculés à la demande par le service public de démonstration OSRM (routes OpenStreetMap, sans trafic). Seules les coordonnées du centre de la commune choisie lui sont envoyées ; la liste reste dans votre navigateur. Les trajets jusqu’à Saint-Étienne (hôtel de ville) sont calculés à l’avance de la même façon.</li>
    <li>Les distances « à 10 km » et « à moins de 15 km » sont à vol d’oiseau.</li>
    <li>geo.api.gouv.fr pour les communes ; temps en voiture calculés avec OSRM sur les routes OpenStreetMap, <b>sans trafic, neige ni cols fermés</b>.</li></ul>
    <h2>Quelles communes sont sur la carte</h2>
    <p>Dans l’Ain, les Alpes-de-Haute-Provence, les Hautes-Alpes, l’Ardèche, la Côte-d’Or, la Drôme, l’Isère, la Loire, la Haute-Loire, la Lozère, le Rhône, la Saône-et-Loire, la Savoie, la Haute-Savoie et le Vaucluse : communes de 800 à 15 000 habitants, hors Métropole de Lyon et communes très denses, sans limite de distance à un hôpital de référence (liste choisie par moi, y compris des hôpitaux situés juste en dehors de la zone). Par défaut, la carte n’affiche que celles à 40 minutes au plus ; le curseur « Hôpital » tout à droite (« sans limite ») montre aussi les 21 communes plus éloignées, jusqu’à 1 h 25 (Die, Barcelonnette, Le Bourg-d’Oisans, Lamastre…). Les hôpitaux suisses ne sont pas comptés. L’hôpital de Voiron, rattaché au CHU de Grenoble, est compté comme CH. En montagne et en Lozère, beaucoup de villages ont moins de 800 habitants et n’apparaissent donc pas.</p>
    <h2>Le score</h2>
    <p>45 % besoin de soignants (zonages et accès aux généralistes ; les médecins comptent double), 20 % proximité hospitalière, 15 % population à moins de 8 km à vol d'oiseau, 20 % « place libre », c'est-à-dire la distance à la maison de santé la plus proche. Par défaut, le besoin compte les médecins et les kinés ; les infirmiers s'ajoutent en cochant la case dans « Plus de filtres ». Un zonage kiné ou infirmier inconnu compte pour une note moyenne. Il est réduit de 10 % sans pharmacie. Le classement FRR n'entre pas dans le score : il a son propre filtre. C'est un outil de tri, pas un verdict.</p>
    <h2>Vos favoris et vos notes</h2>
    <p>Sans connexion, favoris, étoiles, statuts (« À appeler », « Visitée »…) et notes restent dans votre navigateur. Une fois connecté à l’équipe, ils sont partagés avec les autres membres, comme les messages et les zones. Pour partager vos favoris, utilisez le lien proposé dans « Comparer » ; pour tout garder ou le passer à un associé, utilisez « Sauvegarder favoris et notes » sur la même page.</p>
    <h2>Raccourcis clavier</h2>
    <ul><li><kbd>/</kbd> chercher une commune</li><li><kbd>↑</kbd> <kbd>↓</kbd> commune précédente ou suivante de la liste</li><li><kbd>F</kbd> ajouter ou retirer la commune ouverte des favoris</li><li><kbd>Échap</kbd> fermer la fiche</li></ul>
    <h2>Ce que la carte ne dit pas</h2>
    <ul><li>Les projets en cours et certaines maisons médicales n'apparaissent pas dans FINESS (exemple : Thoiry). Une fiche FINESS peut aussi être périmée.</li>
    <li>Loyers, logements et locaux réellement disponibles, écoles, transports, emploi des conjoints.</li>
    <li>La concurrence pour les podologues et les spécialistes.</li></ul>`;
}

// ---------- démarrage ----------
for (const [k, v] of Object.entries(DEPS).sort((a, b) => a[0].localeCompare(b[0]))) $('dep').add(new Option(v, k));
pages();
layers.lChu.addTo(map);
layers.lCh.addTo(map);
for (const [id, layer] of Object.entries(layers)) $(id).addEventListener('change', e => e.target.checked ? layer.addTo(map) : layer.remove());
['pMg', 'pMk', 'pIde', 'mgZ', 'mkZ', 'pop', 'dep', 'noMsp', 'sort', 'prixMax'].forEach(id => $(id).addEventListener('change', () => {
  render();
  if (selected && id.startsWith('p') && id !== 'pop') select(byCode.get(selected));
}));
$('colorBy').addEventListener('change', drawMap);
$('lDots').addEventListener('change', drawMap);
$('zone').addEventListener('change', drawZones);
$('tMax').addEventListener('input', render);
$('q').addEventListener('input', render);
$('q').addEventListener('keydown', e => { if (e.key === 'Enter' && rows.length) goTo(rows[0].c.code); });
$('more').addEventListener('click', () => { shown += 40; drawList(); });

// recherche de la commune d'un associé (geo.api.gouv.fr)
let homeTimer, homeSug = [];
$('homeQ').addEventListener('input', () => {
  clearTimeout(homeTimer);
  const q = $('homeQ').value.trim();
  if (q.length < 2) { $('homeSug').hidden = true; return; }
  homeTimer = setTimeout(async () => {
    try {
      const isCp = /^\d{5}$/.test(q);
      const res = await fetch(`https://geo.api.gouv.fr/communes?${isCp ? 'codePostal' : 'nom'}=${encodeURIComponent(q)}&fields=nom,code,centre,departement&boost=population&limit=6`);
      homeSug = (await res.json()).filter(v => v.centre);
      $('homeSug').innerHTML = homeSug.map((v, i) => `<li><button type="button" data-homeadd="${i}">${esc(v.nom)} <small>${esc(v.departement?.nom ?? '')}</small></button></li>`).join('') || '<li class="sub">Aucune commune trouvée</li>';
      $('homeSug').hidden = false;
    } catch { $('homeSug').hidden = true; }
  }, 250);
});
$('hMax').addEventListener('input', () => { drawHomes(); render(); });
$('dep').addEventListener('change', fitResults);
$('base').addEventListener('change', e => setBase(e.target.value));
$('importFile').addEventListener('change', e => { if (e.target.files[0]) importData(e.target.files[0]); e.target.value = ''; });

// notes : enregistrées pendant la frappe, liste mise à jour en quittant le champ
let noteTimer;
$('panel').addEventListener('input', e => {
  if (e.target.id !== 'noteTxt') return;
  clearTimeout(noteTimer);
  const code = e.target.dataset.code, txt = e.target.value.trim();
  noteTimer = setTimeout(() => {
    setNote(code, { txt });
    if ($('noteAt')) $('noteAt').textContent = noteAtTxt(code);
  }, 350);
});
$('panel').addEventListener('input', e => {
  if (!e.target.dataset.simu || !selected) return;
  const n = {};
  $('panel').querySelectorAll('[data-simu]').forEach(i => { n[i.dataset.simu] = Math.max(0, +i.value || 0); });
  $('simuOut').innerHTML = simu(byCode.get(selected), n);
});
$('panel').addEventListener('change', e => { if (e.target.id === 'noteTxt') { clearTimeout(noteTimer); setNote(e.target.dataset.code, { txt: e.target.value.trim() }); refresh(); } });
$('switch').addEventListener('click', () => { setView($('carte').classList.contains('view-map') ? 'list' : 'map'); map.invalidateSize(); });
map.on('zoomend', drawMap);
// vue d'ensemble : hôpitaux plus petits pour laisser voir les communes
const sizeHospitals = () => map.getContainer().classList.toggle('far', map.getZoom() < 8.5);
map.on('zoomend', sizeHospitals);
sizeHospitals();
map.on('moveend', drawCities);
$('lVilles').addEventListener('change', drawCities);
drawCities();

// survol d'un résultat : on le repère sur la carte
$('list').addEventListener('mouseover', e => {
  const li = e.target.closest('li[data-row]');
  if (li && !mobile()) ring.setLatLng(byCode.get(li.dataset.row).p).addTo(map);
});
$('list').addEventListener('mouseleave', () => selected ? ring.setLatLng(byCode.get(selected).p).addTo(map) : ring.remove());

// aller à une rubrique de la fiche
function jump(id) {
  const el = $(id), body = $('panel').querySelector('.pbody');
  if (!el || !body) return;
  if (el.tagName === 'DETAILS') el.open = true;
  const top = el.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - (body.querySelector('.toc')?.offsetHeight ?? 0) - 6;
  body.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  if (id === 'eqComm' && $('eqText')) setTimeout(() => $('eqText').focus({ preventScroll: true }), 350);
}

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b?.closest('#moreMenu,[data-navmore]')) $('moreMenu').hidden = true;
  if (!b) return;
  if (b.dataset.fav) toggleFav(b.dataset.fav);
  else if (b.dataset.star != null && selected) { const v = +b.dataset.star; setNote(selected, { e: v === noteOf(selected).e ? 0 : v }); $('myRate').innerHTML = rateBtns(selected); $('noteAt').textContent = noteAtTxt(selected); drawEqBox(); }
  else if ('navmore' in b.dataset) { $('moreMenu').hidden = !$('moreMenu').hidden; b.setAttribute('aria-expanded', !$('moreMenu').hidden); }
  else if (b.dataset.jump) jump(b.dataset.jump);
  else if (b.dataset.discf) { discF = b.dataset.discf; discReply = null; discTab(); }
  else if (b.dataset.reply) { discReply = discReply === +b.dataset.reply ? null : +b.dataset.reply; discTab(); $('dRep')?.focus(); }
  else if ('zclose' in b.dataset) zOpen(false);
  else if ('zopen' in b.dataset) { tab('carte'); setView('map'); zView = 'liste'; zOpen(true); }
  else if (b.dataset.zview) { zView = b.dataset.zview; if (zView === 'ajout') { zDraft.centre = null; zDraft.nom = ''; } zPanel(); drawDraft(); drawEqZones(); }
  else if (b.dataset.zshow) zShowZone(+b.dataset.zshow);
  else if (b.dataset.zlvl) { zDraft.lvl = b.dataset.zlvl; zDraft.nom = $('zNom')?.value.trim() ?? zDraft.nom; zPanel(); drawDraft(); }
  else if (b.dataset.zkind) { zDraft.kind = b.dataset.zkind; zDraft.nom = $('zNom')?.value.trim() ?? zDraft.nom; zPanel(); drawDraft(); }
  else if ('zctr0' in b.dataset) { zDraft.centre = null; zPanel(); drawDraft(); $('zQ')?.focus(); }
  else if (b.dataset.zsetlvl) Eq.setZone(zOpenId, { niveau: b.dataset.zsetlvl }).then(() => toast('Envie modifiée'), () => toast('Modification impossible'));
  else if (b.dataset.zpick) { const v = zSug[+b.dataset.zpick]; zDraft.nom = $('zNom')?.value.trim() ?? ''; zDraft.centre = { lat: v[1], lon: v[2], nom: v[0] }; $('zQ').value = ''; zPanel(); drawDraft(); zFitDraft(); }
  else if ('zsave' in b.dataset && zDraft.centre) {
    const { lat, lon, nom } = zDraft.centre;
    zSave({ nom: $('zNom').value.trim() || `${zDraft.rayon} km autour de ${nom}`, niveau: zDraft.lvl, lat, lon, rayon: zDraft.rayon });
  }
  else if (b.dataset.ztrace) {
    const a = b.dataset.ztrace;
    if (a === 'start') { zDraft.nom = $('zNom')?.value.trim() || ''; zStartTrace(zDraft.kind === 'points' ? 'points' : 'libre'); }
    else if (a === 'done') zFinish();
    else if (a === 'redo') { zTrace = []; zDone = false; zSetPan(false); drawDraft(); }
    else if (a === 'undo') { zTrace.pop(); zDone = false; drawDraft(); zBar(); }
    else if (a === 'close' && zTrace.length > 2) { zDone = true; drawDraft(); zBar(); }
    else if (a === 'reopen') { zDone = false; drawDraft(); zBar(); }
    else if (a === 'pan') zSetPan(true);
    else if (a === 'draw') zSetPan(false);
    else if (a === 'cancel') { zStopTrace(); $('zpanel').hidden = false; zPanel(); }
  }
  else if (b.dataset.zfit) {
    const z = Eq.zones.find(x => x.id === +b.dataset.zfit);
    if (!z) return;
    const k = z.rayon / 111.2, bounds = z.pts ? L.latLngBounds(z.pts) : L.latLngBounds([z.lat - k, z.lon - k / Math.cos(z.lat * Math.PI / 180)], [z.lat + k, z.lon + k / Math.cos(z.lat * Math.PI / 180)]);
    if (!zShow) { zShow = true; store('msp-zshow', '1'); drawEqZones(); zPanel(); }
    if (mobile()) zOpen(false);
    map.fitBounds(bounds, { padding: [30, 30] });
  }
  else if (b.dataset.zdel) { if (confirm('Supprimer cette zone et ses commentaires ?')) { zView = 'liste'; Eq.delZone(+b.dataset.zdel).then(() => toast('Zone supprimée'), () => toast('Suppression impossible')); } }
  else if ('unquick' in b.dataset) { QUICK.forEach(k => { chips[k] = false; }); render(); }
  else if (b.dataset.profil) {
    $('lgNom').value = b.dataset.profil; $('lgWho').textContent = b.dataset.profil; $('lgErr').textContent = '';
    document.querySelectorAll('.profil').forEach(x => x.setAttribute('aria-pressed', x === b));
    $('loginForm').hidden = false; $('lgPin').value = ''; $('lgPin').focus();
  }
  else if ('logout' in b.dataset) { Eq.logout(); toast('Déconnecté'); }
  else if (b.dataset.uncomment) {
    const n = Eq.msgs.filter(m => m.parent === +b.dataset.uncomment).length;
    if (confirm(n ? `Supprimer ce message et ses ${n} réponse${n > 1 ? 's' : ''} ?` : 'Supprimer ce message ?')) Eq.uncomment(b.dataset.uncomment).catch(() => toast('Suppression impossible'));
  }
  else if (b.dataset.chipGo) { Object.keys(chips).forEach(k => { chips[k] = false; }); chips[b.dataset.chipGo] = true; $('q').value = ''; zOpen(false); tab('carte'); render(); fitResults(); if (!rows.length && mobile()) setView('list'); }
  else if (b.dataset.tab) tab(b.dataset.tab);
  else if (b.dataset.code) goTo(b.dataset.code);
  else if (b.dataset.chip) { chips[b.dataset.chip] = !chips[b.dataset.chip]; $('q').value = ''; render(); if (!rows.length && mobile()) setView('list'); }
  else if (b.dataset.step) step(+b.dataset.step);
  else if (b.dataset.st) setStatus(selected, b.dataset.st);
  else if (b.dataset.unfilter) {
    if (b.dataset.unfilter === 'all') resetAll();
    else { unfilters[+b.dataset.unfilter]?.[1](); render(); if (selected) select(byCode.get(selected)); }
  }
  else if (b.dataset.copylink) {
    const url = `${location.origin}${location.pathname}#c=${b.dataset.copylink}`;
    navigator.clipboard?.writeText(url).then(() => toast('Lien de la fiche copié'), () => prompt('Lien de la fiche :', url)) ?? prompt('Lien de la fiche :', url);
  }
  else if ('close' in b.dataset) closePanel();
  else if ('share' in b.dataset) share();
  else if ('print' in b.dataset) window.print();
  else if ('csv' in b.dataset) exportCsv();
  else if ('export' in b.dataset) exportData();
  else if ('import' in b.dataset) $('importFile').click();
  else if (b.dataset.homeadd) { addHome(homeSug[+b.dataset.homeadd]); $('homeQ').value = ''; $('homeSug').hidden = true; }
  else if (b.dataset.unhome) { homes.splice(+b.dataset.unhome, 1); saveHomes(); drawHomes(); render(); if (selected) select(byCode.get(selected)); }
  else if ('fold' in b.dataset) { $('filtres').open = false; $('filtres').querySelector('summary').focus(); }
  else if ('intro' in b.dataset) { $('intro').hidden = true; store('msp-intro', '1'); }
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  if (e.target.id === 'loginForm') {
    try {
      $('lgErr').textContent = 'Connexion…';
      syncing = true;
      await Eq.login($('lgNom').value.trim(), $('lgPin').value.trim());
      if (Eq.mustChange()) return; // l'onglet Équipe demande maintenant de choisir un PIN
      await syncMine(); syncing = false; await Eq.refresh();
      toast(`Bienvenue ${Eq.me.nom}`);
      tab('carte');
    } catch (err) { syncing = false; if ($('lgErr')) $('lgErr').textContent = err.message; }
  } else if (e.target.id === 'pinForm') {
    const a = $('npin1').value.trim(), b = $('npin2').value.trim();
    if (a !== b) { $('npErr').textContent = 'Les deux PIN sont différents'; return; }
    if (a === Eq.PIN0) { $('npErr').textContent = 'Choisissez un autre PIN que 0000'; return; }
    try { syncing = true; await Eq.setPin(a); await syncMine(); syncing = false; await Eq.refresh(); toast('PIN enregistré'); tab('carte'); }
    catch (err) { syncing = false; $('npErr').textContent = err.message; }
  } else if ('disc' in e.target.dataset) {
    const txt = $('dTxt').value.trim(), v = $('dSujet').value, sujet = v === '+' ? $('dSujetNew').value.trim() : v;
    if (!txt) return;
    if (v === '+' && !sujet) { $('dSujetNew').focus(); return; }
    $('dTxt').value = ''; $('dTxt').blur();
    if (sujet) discF = 's:' + sujet;
    Eq.comment(null, txt, { sujet }).then(() => toast('Message envoyé'), () => { toast('Message non envoyé'); $('dTxt').value = txt; });
  } else if (e.target.dataset.replyto) {
    const m = Eq.msgs.find(x => x.id === +e.target.dataset.replyto), txt = $('dRep').value.trim();
    if (!txt || !m) return;
    $('dRep').value = ''; $('dRep').blur(); discReply = null;
    Eq.comment(m.code, txt, { sujet: m.sujet, parent: m.id, zone: m.zone_id }).catch(() => toast('Réponse non envoyée'));
  } else if (e.target.dataset.zcomment) {
    const txt = $('zcText').value.trim();
    if (!txt) return;
    $('zcText').value = ''; $('zcText').blur();
    Eq.comment(null, txt, { zone: +e.target.dataset.zcomment }).then(() => markSeen(), () => { toast('Commentaire non envoyé'); $('zcText').value = txt; });
  } else if (e.target.dataset.comment) {
    const txt = $('eqText').value.trim();
    if (!txt) return;
    $('eqText').value = ''; $('eqText').blur();
    Eq.comment(e.target.dataset.comment, txt).catch(() => { toast('Commentaire non envoyé'); $('eqText').value = txt; });
  }
});

document.addEventListener('keydown', e => {
  const el = e.target instanceof Element ? e.target : document.body;
  const typing = el.matches('input, textarea, select');
  if (e.key === 'Escape') {
    if (typing) el.blur();
    else if (zTrace) { zStopTrace(); $('zpanel').hidden = false; zPanel(); }
    else if (!$('zpanel').hidden) zOpen(false);
    else if (!$('moreMenu').hidden) $('moreMenu').hidden = true;
    else if (!$('panel').hidden) closePanel();
    return;
  }
  if (zTrace && zMode === 'points' && !typing) { // point par point : Retour arrière ou Ctrl+Z retire, Entrée ferme
    if (e.key === 'Backspace' || (e.key === 'z' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); zTrace.pop(); zDone = false; drawDraft(); zBar(); return; }
    if (e.key === 'Enter' && zTrace.length > 2) { e.preventDefault(); zDone ? zFinish() : (zDone = true, drawDraft(), zBar()); return; }
  }
  if (typing || e.ctrlKey || e.metaKey || e.altKey || !$('carte').classList.contains('on') || el.closest('#map')) return;
  if (e.key === '/') { e.preventDefault(); if (mobile()) setView('list'); $('q').focus(); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); step(e.key === 'ArrowDown' ? 1 : -1); }
  else if ((e.key === 'f' || e.key === 'F') && selected) toggleFav(selected);
});
$('q').addEventListener('keydown', e => { if (e.key === 'ArrowDown' && rows.length) { e.preventDefault(); $('q').blur(); step(selected ? 1 : 0); } });

// ---------- réglages de « Nos zones » et de la discussion ----------
const zSearch = q => {
  const k = norm(q.trim());
  if (k.length < 2) return [];
  const seen = new Set(), out = [];
  for (const [nom, lat, lon] of window.EXTRA?.villes || []) if (norm(nom).startsWith(k) && !seen.has(nom)) { seen.add(nom); out.push([nom, lat, lon]); }
  for (const c of DATA.communes) if (norm(c.n).startsWith(k) && !seen.has(c.n)) { seen.add(c.n); out.push([c.n, c.p[0], c.p[1], DEPS[c.d]]); }
  return out.slice(0, 6);
};
$('zpanel').addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'zQ') {
    zSug = zSearch(t.value);
    $('zSug').innerHTML = zSug.map((v, i) => `<li><button type="button" data-zpick="${i}">${esc(v[0])} <small>${esc(v[3] ?? 'grande ville')}</small></button></li>`).join('') || '<li class="sub">Aucune commune trouvée ici : touchez la carte.</li>';
    $('zSug').hidden = t.value.trim().length < 2;
  } else if (t.id === 'zR') { zDraft.rayon = +t.value; $('zROut').textContent = `${t.value} km`; drawDraft(); }
});
$('zpanel').addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'zShow') { zShow = t.checked; store('msp-zshow', zShow ? '1' : '0'); drawEqZones(); }
  else if (t.id === 'zNeed') { zNeed = t.value; store('msp-zneed', zNeed); render(); }
  else if (t.id === 'zScore') { zScore = t.checked; store('msp-zscore', zScore ? '1' : '0'); render(); if (selected) select(byCode.get(selected)); }
});
$('discussion').addEventListener('change', e => { if (e.target.id === 'dSujet') { $('dSujetNew').hidden = e.target.value !== '+'; if (e.target.value === '+') $('dSujetNew').focus(); } });
$('mSearch').addEventListener('click', () => { setView('list'); $('q').focus(); });

// ---------- téléphone : tirer vers le bas pour actualiser (liste et onglets, jamais sur la carte ni dans la fiche) ----------
(() => {
  const ind = document.createElement('div');
  ind.id = 'ptr'; ind.setAttribute('aria-hidden', 'true'); ind.textContent = '↻';
  document.body.append(ind);
  let y0 = null, d = 0, box = null;
  const reset = () => { ind.style.transform = ''; ind.style.opacity = ''; ind.classList.remove('go'); };
  document.addEventListener('touchstart', e => {
    box = e.target.closest('aside, .tab.doc');
    y0 = mobile() && box && e.touches.length === 1 && box.scrollTop <= 0 && !e.target.closest('input, textarea, select, #map, #panel') ? e.touches[0].clientY : null;
    d = 0;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (y0 == null) return;
    d = e.touches[0].clientY - y0;
    if (box.scrollTop > 0 || d <= 0) { d = 0; reset(); return; }
    const k = Math.min(d, 130);
    ind.style.transform = `translate(-50%, ${k * .55}px) rotate(${k * 2.5}deg)`;
    ind.style.opacity = Math.min(1, k / 60);
    ind.classList.toggle('go', d > 90);
  }, { passive: true });
  document.addEventListener('touchend', () => {
    if (y0 != null && d > 90) { ind.classList.add('load'); location.reload(); } else reset();
    y0 = null;
  });
})();

// impression : tout déplier dans la fiche
window.addEventListener('beforeprint', () => document.querySelectorAll('#panel details').forEach(d => { d.open = true; }));

if (mobile() || innerHeight < 820) $('legend').open = false; // légende repliée quand la place manque
acct();
$('acct').addEventListener('click', () => tab('equipe'));
drawHomes();
render();
if (!stored('msp-intro') && !location.hash) $('intro').hidden = false;

// lien partagé : #favs=code,code ou #c=code
function fromHash() {
  const [key, value] = location.hash.slice(1).split('=');
  if (key === 'c' && byCode.has(value)) goTo(value);
  if (key === 'favs' && value) {
    value.split(',').filter(c => byCode.has(c)).forEach(c => { favs.add(c); pushMine(c); });
    saveFavs();
    history.replaceState(null, '', location.pathname + location.search);
    render();
    tab('comparer');
  }
}
window.addEventListener('hashchange', fromHash);
fromHash();
