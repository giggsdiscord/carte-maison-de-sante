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
const sc = c => score(c, pros()).s;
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
  if (n.st || n.txt) notes[code] = { ...n, at: new Date().toISOString().slice(0, 10) };
  else delete notes[code];
  saveNotes();
}
const stTag = code => { const st = noteOf(code).st; return st ? `<span class="tag st st-${st}">${STATUTS[st]}</span>` : ''; };
const frDate = iso => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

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
  clair: () => [
    tiles('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 19, attribution: 'Fond © Esri, HERE, Garmin, © OpenStreetMap' }),
    tiles('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 19 }),
  ],
  osm: () => [tiles('https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png', { subdomains: 'abc', maxZoom: 19, attribution: '© OpenStreetMap France' })],
  sat: () => [
    tiles('https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&FORMAT=image/jpeg&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
      { maxZoom: 19, attribution: 'Photographies aériennes © IGN' }),
    tiles('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 19 }),
  ],
};
let baseLayer = null;
function setBase(name) {
  if (!BASES[name]) name = 'clair';
  baseLayer?.remove();
  baseLayer = L.layerGroup(BASES[name]()).addTo(map);
  $('base').value = name;
  store('msp-base', name);
}
setBase(stored('msp-base'));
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
        .on('click', () => byCode.has(code) ? select(byCode.get(code)) : toast(`${name} : hors des communes candidates`));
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

// ---------- filtres et liste ----------
const chips = { reco: false, fav: false, suivi: false, frr: false, chu: false };
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[-'’ ]+/g, ' ');
const DEFAULTS = { tMax: '40', mgZ: 'ZIP,ZAC', mkZ: '', pop: '0-100000', dep: '', noMsp: true };
let shown = 40, rows = [], selected = null;

function filtered() {
  const q = norm($('q').value.trim());
  if (q) return DATA.communes.filter(c => norm(c.n).includes(q) || c.cp.startsWith(q));
  if (chips.reco || chips.fav || chips.suivi) return DATA.communes.filter(c =>
    (chips.reco && picks.has(c.code)) || (chips.fav && favs.has(c.code)) || (chips.suivi && notes[c.code]));
  const tMax = +$('tMax').value, zones = $('mgZ').value.split(','), dep = $('dep').value, noMsp = $('noMsp').checked;
  const kine = $('mkZ').value ? $('mkZ').value.split(',').map(Number) : null;
  const [lo, hi] = $('pop').value.split('-').map(Number), pmax = +$('prixMax').value || Infinity;
  return DATA.communes.filter(c =>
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
    L.circleMarker(c.p, style).bindTooltip(tip(c, s)).on('click', () => select(c)).addTo(dots);
    const fav = favs.has(c.code), pick = picks.has(c.code);
    if (fav || pick) L.marker(c.p, { icon: fav ? divIcon('fav-icon', '♥', 20) : divIcon('star-icon', '★', 22), zIndexOffset: 1000, alt: c.n })
      .bindTooltip(tip(c, s)).on('click', () => select(c)).addTo(marks);
  }
}

function drawList() {
  const emptyText = chips.fav ? 'Aucun favori pour l’instant. Touchez ♥ sur une commune.'
    : chips.suivi ? 'Aucune commune suivie. Ouvrez une fiche et choisissez « À étudier », « À appeler »…'
    : 'Aucune commune ne correspond. Élargissez les filtres.';
  $('list').innerHTML = rows.slice(0, shown).map(({ c, s }) => `<li data-row="${c.code}" class="${selected === c.code ? 'sel' : ''}${noteOf(c.code).st === 'ecarte' ? ' dim' : ''}">
    <button class="row" data-code="${c.code}">
      <span class="sc b${scBucket(s)}" title="Score sur 100">${s}</span>
      <span><strong>${picks.has(c.code) ? '★ ' : ''}${esc(c.n)}</strong>
        <span class="meta">${DEPS[c.d]} · ${nf(c.pop)} hab.</span>
        <span class="tags">${stTag(c.code)}<span class="tag ${c.mg === 'ZIP' ? 'zip' : ''}">${c.mg ?? '?'}</span>${c.frr ? '<span class="tag frr">FRR</span>' : ''}
          <span class="tag">CH ${min(c.ch)}</span><span class="tag">CHU ${min(c.chu)}</span>${prix(c, 'm') ? `<span class="tag" title="Prix médian des maisons">${dec(prix(c, 'm').p / 1000)} k€/m²</span>` : ''}</span>
      </span>
    </button>${heart(c.code)}</li>`).join('') || `<li class="empty">${emptyText}</li>`;
  $('more').hidden = rows.length <= shown;
  if (rows.length > shown) $('more').textContent = `Afficher plus (${nf(rows.length - shown)} restantes)`;
}

// filtres modifiés, affichés en étiquettes qu'on peut retirer d'un clic
let unfilters = [];
function activeFilters() {
  const out = [], text = id => $(id).selectedOptions[0].text, set = (id, v) => () => { $(id).value = v; };
  if ($('mgZ').value !== DEFAULTS.mgZ) out.push([`Médecins : ${text('mgZ')}`, set('mgZ', DEFAULTS.mgZ)]);
  if ($('mkZ').value) out.push([`Kinés : ${text('mkZ')}`, set('mkZ', '')]);
  if ($('tMax').value !== DEFAULTS.tMax) out.push([`${chips.chu ? 'CHU' : 'Hôpital'} ≤ ${$('tMax').value} min`, set('tMax', DEFAULTS.tMax)]);
  if ($('pop').value !== DEFAULTS.pop) out.push([text('pop'), set('pop', DEFAULTS.pop)]);
  if ($('dep').value) out.push([text('dep'), set('dep', '')]);
  if (!$('noMsp').checked) out.push(['Avec maisons de santé existantes', () => { $('noMsp').checked = true; }]);
  for (const [id, label] of [['pMg', 'médecins'], ['pMk', 'kinés'], ['pIde', 'infirmiers']])
    if ($(id).checked !== P_DEF[id]) out.push([`Score ${P_DEF[id] ? 'sans' : 'avec'} les ${label}`, () => { $(id).checked = P_DEF[id]; }]);
  if ($('prixMax').value) out.push([`Maison ≤ ${text('prixMax')}`, set('prixMax', '')]);
  return out;
}
function resetAll() {
  for (const [k, v] of Object.entries(DEFAULTS)) k === 'noMsp' ? ($(k).checked = v) : ($(k).value = v);
  for (const [k, v] of Object.entries(P_DEF)) $(k).checked = v;
  $('prixMax').value = '';
  Object.keys(chips).forEach(k => { chips[k] = false; });
  $('q').value = '';
  render();
  if (selected) select(byCode.get(selected));
}

function render(keepPage) {
  if (keepPage !== true) shown = 40;
  $('tOut').textContent = $('tMax').value;
  const sort = $('sort').value;
  const key = { score: r => -r.s, hop: r => hopMin(r.c), chu: r => r.c.chu ? r.c.chu[1] : 999, pop: r => -r.c.pop, name: () => 0,
    prixm: r => prix(r.c, 'm')?.p ?? 1e9, prixt: r => prix(r.c, 't')?.p ?? 1e9 }[sort];
  rows = filtered().map(c => ({ c, s: sc(c) }));
  rows.sort(sort === 'name' ? (a, b) => a.c.n.localeCompare(b.c.n, 'fr') : (a, b) => key(a) - key(b) || b.s - a.s);

  const q = $('q').value.trim(), overridden = q || chips.reco || chips.fav || chips.suivi;
  const note = q ? ' · recherche dans toutes les communes' : overridden ? ' · autres filtres ignorés' : '';
  $('count').textContent = `${nf(rows.length)} commune${rows.length > 1 ? 's' : ''}${note}`;
  const changed = Object.entries(DEFAULTS).filter(([k, v]) => !['mgZ', 'mkZ'].includes(k) && (k === 'noMsp' ? $(k).checked : $(k).value) !== v).length +
    Object.entries(P_DEF).filter(([k, v]) => $(k).checked !== v).length + ($('prixMax').value ? 1 : 0);
  $('nFiltres').textContent = changed;
  $('nFiltres').hidden = !changed;
  unfilters = overridden ? [] : activeFilters();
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

const stepper = i => `<button class="icon-btn" data-step="-1" aria-label="Commune précédente de la liste" ${i <= 0 ? 'disabled' : ''}>‹</button>
  <span>${i >= 0 ? `${nf(i + 1)} sur ${nf(rows.length)} dans la liste` : 'hors de la liste filtrée'}</span>
  <button class="icon-btn" data-step="1" aria-label="Commune suivante de la liste" ${i < 0 || i >= rows.length - 1 ? 'disabled' : ''}>›</button>
  <span><kbd>↑</kbd> <kbd>↓</kbd></span>`;

function select(c, { move = false } = {}) {
  selected = c.code;
  const p = score(c, pros()), a = auto(c), pick = picks.get(c.code), n = noteOf(c.code);
  const i = rows.findIndex(r => r.c.code === c.code);
  const hl = x => x ? `${x[1]} min — ${esc(hopName(x[0]))}` : '—';
  const route = (x, label) => x ? `<a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&origin=${c.p}&destination=${DATA.hopitaux[x[0]].p}" title="Itinéraire Google Maps, avec le trafic">Trajet ${label}</a>` : '';
  const bar = (label, v) => `<span>${label}</span><span class="bar"><i style="width:${v}%"></i></span><span>${v}</span>`;
  const near = nearby(c);
  $('panel').innerHTML = `<div class="phead">
      <div><h2>${pick ? '★ ' : ''}${esc(c.n)}</h2><p class="sub">${esc(c.cp)} · ${DEPS[c.d]} · ${nf(c.pop)} habitants<br>${esc(c.epci)}</p>
        <div class="stepper">${stepper(i)}</div></div>
      ${heart(c.code)}<button class="icon-btn" data-close aria-label="Fermer la fiche" title="Fermer (Échap)">✕</button>
    </div>
    <div class="pbody">
      <div class="scorebox">
        <div class="ring" style="--v:${p.s};--ringc:${RAMP[scBucket(p.s)]}" role="img" aria-label="Score ${p.s} sur 100"><span><b>${p.s}<small>/100</small></b></span></div>
        <div class="bars">${bar('Besoin', p.besoin)}${bar('Hôpital', p.hop)}${bar('Bassin', p.bassin)}${bar('Place libre', p.libre)}</div>
      </div>
      <div class="tiles">
        <div class="tile t-ch">CH le plus proche<b>${min(c.ch)}</b>${c.ch ? esc(hopName(c.ch[0])) : ''}</div>
        <div class="tile t-chu">CHU le plus proche<b>${min(c.chu)}</b>${c.chu ? esc(hopName(c.chu[0])) : ''}</div>
        <div class="tile t-zip">Zonage médecins<b>${c.mg ?? '—'}</b>${c.mg === 'ZIP' ? 'prioritaire' : c.mg === 'ZAC' ? 'complémentaire' : 'hors zonage'}</div>
        <div class="tile ${c.frr ? 't-frr' : ''}">Exonération d'impôt<b>${c.frr ? (c.frr === 'plus' ? 'FRR+' : 'FRR') : 'Non'}</b>${c.frr ? esc(FRR[c.frr]) : 'pas classée FRR'}</div>
      </div>
      <section class="suivi" aria-label="Notre suivi">
        <h3>Où on en est <small id="noteAt">${n.at ? `modifié le ${frDate(n.at)}` : 'gardé dans ce navigateur'}</small></h3>
        <div class="seg" role="group" aria-label="Statut">${Object.entries(STATUTS).map(([k, v]) =>
          `<button type="button" class="st-${k}" data-st="${k}" aria-pressed="${n.st === k}">${v}</button>`).join('')}</div>
        <textarea id="noteTxt" data-code="${c.code}" placeholder="Notes : contact à la mairie, locaux vus, loyer, impressions de visite…" aria-label="Notes sur ${esc(c.n)}">${esc(n.txt)}</textarea>
      </section>
      ${pick ? `<div class="note"><b>Mon avis : ${esc(pick.titre)}</b>${list('pros', pick.pros)}${list('cons', pick.cons)}<b>À demander :</b> ${esc(pick.ask)}</div>` : ''}
      <h3>Avantages</h3>${list('pros', a.pro)}
      <h3>Inconvénients</h3>${list('cons', a.con)}
      ${immo(c)}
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
    </div>
    <div class="pfoot">${route(c.ch, 'CH')}${route(c.chu, 'CHU')}
      <button class="btn" data-copylink="${c.code}">Copier le lien</button>
      <button class="btn" data-print>Imprimer</button></div>`;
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

function goTo(code) {
  const c = byCode.get(code);
  if (!c) return;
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
  document.querySelectorAll('.tab').forEach(s => s.classList.toggle('on', s.id === name));
  document.querySelectorAll('#tabs button').forEach(b => {
    b.classList.toggle('on', b.dataset.tab === name);
    b.toggleAttribute('aria-current', b.dataset.tab === name);
  });
  if (name === 'carte') map.invalidateSize();
  else $(name).scrollTop = 0;
  if (name === 'comparer') compare();
  if (name === 'reco') pages();
}

function setStatus(code, st) {
  const same = noteOf(code).st === st;
  setNote(code, { st: same ? '' : st });
  document.querySelectorAll('#panel [data-st]').forEach(b => b.setAttribute('aria-pressed', !same && b.dataset.st === st));
  const at = noteOf(code).at;
  if ($('noteAt')) $('noteAt').textContent = at ? `modifié le ${frDate(at)}` : 'gardé dans ce navigateur';
  toast(same ? 'Statut retiré' : `${byCode.get(code).n} : ${STATUTS[st].toLowerCase()}`);
  refresh();
}

function toggleFav(code) {
  const added = !favs.has(code);
  added ? favs.add(code) : favs.delete(code);
  saveFavs();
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
    $('comparer').innerHTML = `<h2>Comparer vos favoris</h2><p>Aucune commune en favori. Touchez ♥ sur la carte, dans la liste ou dans « Mes pistes », puis revenez ici pour les comparer côte à côte.</p>
      <div class="actions"><button class="primary" data-tab="reco">Voir mes pistes</button><button data-tab="carte">Retour à la carte</button></div>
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
        ${row('Maison (prix médian)', c => prix(c, 'm') ? `${m2(prix(c, 'm'))}<br><span class="meta">≈ ${eur(prix(c, 'm').v)} pour ${prix(c, 'm').s} m²</span>` : '—', c => prix(c, 'm')?.p, 'min')}
        ${row('Appartement', c => m2(prix(c, 'a')), c => prix(c, 'a')?.p, 'min')}
        ${row('Local professionnel', c => m2(prix(c, 'l')), c => prix(c, 'l')?.p, 'min')}
        ${row('Terrain à bâtir', c => prix(c, 't') ? `${m2(prix(c, 't'))}<br><span class="meta">≈ ${eur(prix(c, 't').v)} pour ${nf(prix(c, 't').s)} m²</span>` : '—', c => prix(c, 't')?.p, 'min')}
        ${row('Mon avis', c => picks.has(c.code) ? esc(picks.get(c.code).titre) : '<span class="meta">Pas analysée à la main</span>')}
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
    'Maison €/m²', 'Appartement €/m²', 'Local pro €/m²', 'Terrain à bâtir €/m²', 'Statut', 'Notes'];
  const lines = [...favs].map(code => byCode.get(code)).sort((a, b) => sc(b) - sc(a)).map(c => [
    c.n, c.cp, DEPS[c.d], c.pop, sc(c), c.ch && hopName(c.ch[0]), c.ch?.[1], c.chu && hopName(c.chu[0]), c.chu?.[1],
    c.mg, MK[c.mk], IDE[c.ide], FRR[c.frr] ?? 'Non', c.msp.length ? c.msp.join(', ') : c.mspNear ? `à ${c.mspNear[1]} km (${c.mspNear[2]})` : '',
    ...['m', 'a', 'l', 't'].map(t => prix(c, t)?.p), STATUTS[noteOf(c.code).st], noteOf(c.code).txt]);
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
      if (!st && !txt) continue;
      notes[code] = { st, txt, at: typeof v.at === 'string' ? v.at : today() };
      n++;
    }
    saveFavs(); saveNotes(); render(); compare();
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
  $('reco').innerHTML = `<div class="hero"><div class="hero-t"><h1>Mes pistes pour notre maison de santé</h1><p>Communes étudiées une à une, avec ce qu’il faut demander à la mairie avant d’aller plus loin.</p></div>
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
    <li>geo.api.gouv.fr pour les communes ; temps en voiture calculés avec OSRM sur les routes OpenStreetMap, <b>sans trafic, neige ni cols fermés</b>.</li></ul>
    <h2>Quelles communes sont sur la carte</h2>
    <p>Dans l’Ain, les Alpes-de-Haute-Provence, les Hautes-Alpes, l’Ardèche, la Côte-d’Or, la Drôme, l’Isère, la Loire, la Haute-Loire, la Lozère, le Rhône, la Saône-et-Loire, la Savoie, la Haute-Savoie et le Vaucluse : communes de 800 à 15 000 habitants, hors Métropole de Lyon et communes très denses, à 45 minutes au plus d’un hôpital de référence (liste choisie par moi, y compris des hôpitaux situés juste en dehors de la zone). La Mure et Villard-de-Lans, à 46 minutes, figurent aussi sur la carte. Les hôpitaux suisses ne sont pas comptés. L’hôpital de Voiron, rattaché au CHU de Grenoble, est compté comme CH. En montagne et en Lozère, beaucoup de villages ont moins de 800 habitants et n’apparaissent donc pas.</p>
    <h2>Le score</h2>
    <p>45 % besoin de soignants (zonages et accès aux généralistes ; les médecins comptent double), 20 % proximité hospitalière, 15 % population à moins de 8 km à vol d'oiseau, 20 % « place libre », c'est-à-dire la distance à la maison de santé la plus proche. Par défaut, le besoin compte les médecins et les kinés ; les infirmiers s'ajoutent en cochant la case dans « Plus de filtres ». Un zonage kiné ou infirmier inconnu compte pour une note moyenne. Il est réduit de 10 % sans pharmacie. Le classement FRR n'entre pas dans le score : il a son propre filtre. C'est un outil de tri, pas un verdict.</p>
    <h2>Vos favoris et vos notes</h2>
    <p>Favoris, statuts (« À appeler », « Visitée »…) et notes sont enregistrés uniquement dans votre navigateur : rien n’est envoyé en ligne. Pour partager vos favoris, utilisez le lien proposé dans « Comparer » ; pour tout garder ou le passer à un associé, utilisez « Sauvegarder favoris et notes » sur la même page.</p>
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
    const at = noteOf(code).at;
    $('noteAt').textContent = at ? `enregistré le ${frDate(at)}` : 'gardé dans ce navigateur';
  }, 350);
});
$('panel').addEventListener('change', e => { if (e.target.id === 'noteTxt') { clearTimeout(noteTimer); setNote(e.target.dataset.code, { txt: e.target.value.trim() }); refresh(); } });
$('switch').addEventListener('click', () => { setView($('carte').classList.contains('view-map') ? 'list' : 'map'); map.invalidateSize(); });
map.on('zoomend', drawMap);
// vue d'ensemble : hôpitaux plus petits pour laisser voir les communes
const sizeHospitals = () => map.getContainer().classList.toggle('far', map.getZoom() < 8.5);
map.on('zoomend', sizeHospitals);
sizeHospitals();

// survol d'un résultat : on le repère sur la carte
$('list').addEventListener('mouseover', e => {
  const li = e.target.closest('li[data-row]');
  if (li && !mobile()) ring.setLatLng(byCode.get(li.dataset.row).p).addTo(map);
});
$('list').addEventListener('mouseleave', () => selected ? ring.setLatLng(byCode.get(selected).p).addTo(map) : ring.remove());

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.fav) toggleFav(b.dataset.fav);
  else if (b.dataset.tab) tab(b.dataset.tab);
  else if (b.dataset.code) goTo(b.dataset.code);
  else if (b.dataset.chip) { chips[b.dataset.chip] = !chips[b.dataset.chip]; $('q').value = ''; render(); }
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
  else if ('intro' in b.dataset) { $('intro').hidden = true; store('msp-intro', '1'); }
});

document.addEventListener('keydown', e => {
  const el = e.target instanceof Element ? e.target : document.body;
  const typing = el.matches('input, textarea, select');
  if (e.key === 'Escape') {
    if (typing) el.blur();
    else if (!$('panel').hidden) closePanel();
    return;
  }
  if (typing || e.ctrlKey || e.metaKey || e.altKey || !$('carte').classList.contains('on') || el.closest('#map')) return;
  if (e.key === '/') { e.preventDefault(); if (mobile()) setView('list'); $('q').focus(); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); step(e.key === 'ArrowDown' ? 1 : -1); }
  else if ((e.key === 'f' || e.key === 'F') && selected) toggleFav(selected);
});
$('q').addEventListener('keydown', e => { if (e.key === 'ArrowDown' && rows.length) { e.preventDefault(); $('q').blur(); step(selected ? 1 : 0); } });

// impression : tout déplier dans la fiche
window.addEventListener('beforeprint', () => document.querySelectorAll('#panel details').forEach(d => { d.open = true; }));

if (mobile()) $('legend').open = false;
render();
if (!stored('msp-intro') && !location.hash) $('intro').hidden = false;

// lien partagé : #favs=code,code ou #c=code
function fromHash() {
  const [key, value] = location.hash.slice(1).split('=');
  if (key === 'c' && byCode.has(value)) goTo(value);
  if (key === 'favs' && value) {
    value.split(',').filter(c => byCode.has(c)).forEach(c => favs.add(c));
    saveFavs();
    history.replaceState(null, '', location.pathname + location.search);
    render();
    tab('comparer');
  }
}
window.addEventListener('hashchange', fromHash);
fromHash();
