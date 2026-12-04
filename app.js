const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nf = n => n.toLocaleString('fr-FR');
const DEPS = { '01': 'Ain', '07': 'Ardèche', '26': 'Drôme', '38': 'Isère', '42': 'Loire', '69': 'Rhône', '73': 'Savoie', '74': 'Haute-Savoie' };
const MG = { ZIP: 'Zone d\'intervention prioritaire (ZIP)', ZAC: 'Zone d\'action complémentaire (ZAC)', HZ: 'Hors zonage' };
const MK = { 1: 'Très sous-dotée', 2: 'Sous-dotée', 3: 'Intermédiaire', 4: 'Non prioritaire' };
const IDE = { 1: 'Très sous-dotée', 2: 'Sous-dotée', 3: 'Intermédiaire', 4: 'Très dotée', 5: 'Sur-dotée' };
const RAMP = ['#86b6ef', '#3987e5', '#1c5cab', '#0d366b']; // clair = besoin faible, foncé = besoin fort
const byCode = new Map(DATA.communes.map(c => [c.code, c]));
const picks = new Map(PICKS.map(p => [p.code, p]));
const pdfs = new Map(PDF.map(p => [p.code, p]));
const hop = i => DATA.hopitaux[i].n;
const dec = n => n == null ? '—' : n.toFixed(1).replace('.', ',');

// ---------- avantages / inconvénients calculés à partir des données ----------
function auto(c) {
  const pros = [], cons = [];
  if (c.mg === 'ZIP') pros.push('Zone prioritaire médecins : aides à l\'installation les plus élevées');
  else if (c.mg === 'ZAC') pros.push('Zone complémentaire médecins : aides plus limitées');
  else if (c.mg === 'HZ') cons.push('Hors zonage médecins : pas d\'aide liée au zonage');
  if (c.amg != null) {
    if (c.amg < 2.5) pros.push(`Très peu de généralistes accessibles (${dec(c.amg)} contre ${dec(DATA.ref.amg)} en moyenne) : patientèle assurée`);
    else if (c.amg > 4.2) cons.push(`Offre de généralistes déjà supérieure à la moyenne (${dec(c.amg)} contre ${dec(DATA.ref.amg)})`);
    const old = c.amg ? 1 - c.amg60 / c.amg : 0;
    if (old >= 0.3) pros.push(`${Math.round(old * 100)} % de l'accès vient de médecins de plus de 60 ans : patientèles à reprendre (mais charge à prévoir)`);
  }
  if (c.mk === 1 || c.mk === 2) pros.push(`Kinés : zone ${MK[c.mk].toLowerCase()}`);
  if (c.mk === 4) cons.push('Kinés : zone non prioritaire, conventionnement libéral limité');
  if (c.ide === 1 || c.ide === 2) pros.push(`Infirmiers : zone ${IDE[c.ide].toLowerCase()}`);
  if (c.ide === 4) cons.push('Infirmiers : zone très dotée');
  if (c.ide === 5) cons.push('Infirmiers : zone sur-dotée, installation libérale très limitée');

  const t = Math.min(c.ch ? c.ch[1] : 999, c.chu ? c.chu[1] : 999);
  if (t <= 20) pros.push(`Hôpital tout proche (${t} min)`);
  else if (t > 30) cons.push(`Premier hôpital à ${t} min`);
  if (c.chu && c.chu[1] <= 40) pros.push(`CHU à ${c.chu[1]} min`);
  else if (c.chu && c.chu[1] > 60) cons.push(`CHU loin (${c.chu[1]} min)`);

  if (c.bassin >= 15000) pros.push(`Bassin de population important (${nf(c.bassin)} habitants à moins de 8 km)`);
  else if (c.bassin < 6000) cons.push(`Petit bassin (${nf(c.bassin)} habitants à moins de 8 km)`);
  if (c.age >= 1.06) pros.push('Population plus âgée que la moyenne : forte demande de suivi et de domicile');

  if (c.msp.length) cons.push(`Maison de santé déjà présente : ${c.msp.join(', ')}`);
  else if (!c.mspNear || c.mspNear[1] >= 8) pros.push('Aucune maison de santé recensée à moins de 8 km');
  else if (c.mspNear[1] <= 5) cons.push(`Maison de santé à environ ${c.mspNear[1]} km (${c.mspNear[2]})`);
  if (!c.ph) cons.push('Pas de pharmacie recensée dans la commune');
  return { pros, cons };
}
const list = (cls, items) => items.length ? `<ul class="${cls}">${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : '<p class="sub">Rien de notable.</p>';

// ---------- carte ----------
const map = L.map('map', { preferCanvas: true }).setView([45.4, 5.4], 8);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(map);
const dots = L.layerGroup().addTo(map), stars = L.layerGroup().addTo(map);
const icon = (cls, txt, s) => L.divIcon({ className: cls, html: txt, iconSize: [s, s] });
const hopLayer = L.layerGroup(DATA.hopitaux.map(h => L.marker(h.p, { icon: icon('hop-icon', 'H', 17), zIndexOffset: 500 }).bindTooltip(esc(h.n))));
const mspLayer = L.layerGroup(DATA.msp.map(m => L.marker([m[0], m[1]], { icon: icon('msp-icon', '+', 13) }).bindTooltip(esc(m[2]))));

const pros = () => ({ mg: $('pMg').checked, mk: $('pMk').checked, ide: $('pIde').checked });
function bucket(c, mode, s) {
  if (mode === 'score') return s >= 75 ? 3 : s >= 65 ? 2 : s >= 50 ? 1 : 0;
  if (mode === 'mg') return { ZIP: 3, ZAC: 2, HZ: 0 }[c.mg] ?? null;
  if (mode === 'mk') return c.mk ? 4 - c.mk : null;
  return c.ide ? [3, 2, 1, 0, 0][c.ide - 1] : null;
}
const LEGENDS = {
  score: ['Score sur 100', ['moins de 50', '50 à 64', '65 à 74', '75 et plus']],
  mg: ['Zonage médecins', ['Hors zonage', null, 'ZAC', 'ZIP']],
  mk: ['Zonage kinés', ['Non prioritaire', 'Intermédiaire', 'Sous-dotée', 'Très sous-dotée']],
  ide: ['Zonage infirmiers', ['Très dotée / sur-dotée', 'Intermédiaire', 'Sous-dotée', 'Très sous-dotée']],
};
function legend(mode) {
  const [title, labels] = LEGENDS[mode];
  $('legend').innerHTML = `<b>${title}</b>` + labels.map((l, i) => l ? `<span><span class="dot" style="background:${RAMP[i]}"></span>${l}</span>` : '').join('') +
    (mode !== 'score' ? '<span><span class="dot" style="background:var(--none)"></span>Non renseigné</span>' : '') +
    '<span>★ mes recommandations</span>';
}

function filtered() {
  const tMax = +$('tMax').value, chuOnly = $('hType').value === 'chu', zones = $('mgZ').value.split(',');
  const [lo, hi] = $('pop').value.split('-').map(Number), dep = $('dep').value, noMsp = $('noMsp').checked;
  return DATA.communes.filter(c => {
    const t = chuOnly ? (c.chu ? c.chu[1] : 999) : Math.min(c.ch ? c.ch[1] : 999, c.chu ? c.chu[1] : 999);
    return t <= tMax && zones.includes(c.mg) && c.pop >= lo && c.pop < hi && (!dep || c.d === dep) && !(noMsp && c.msp.length);
  });
}
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[-'’ ]+/g, ' ');

function render() {
  $('tOut').textContent = $('tMax').value;
  const q = norm($('q').value.trim()), mode = $('colorBy').value, p = pros();
  const set = q ? DATA.communes.filter(c => norm(c.n).includes(q) || c.cp === q) : filtered();
  const rows = set.map(c => ({ c, s: score(c, p).s })).sort((a, b) => b.s - a.s);
  dots.clearLayers(); stars.clearLayers(); legend(mode);
  for (let i = rows.length - 1; i >= 0; i--) { // les meilleurs au-dessus
    const { c, s } = rows[i], b = bucket(c, mode, s);
    L.circleMarker(c.p, { radius: 6, weight: 1, color: '#fff', fillOpacity: .95, fillColor: b == null ? '#b9bfc4' : RAMP[b] })
      .bindTooltip(`${esc(c.n)} — ${s}/100`).on('click', () => show(c)).addTo(dots);
    if (picks.has(c.code)) L.marker(c.p, { icon: icon('star-icon', '★', 20), zIndexOffset: 1000 })
      .bindTooltip(`★ ${esc(c.n)} — ${s}/100`).on('click', () => show(c)).addTo(stars);
  }
  $('count').textContent = `${nf(rows.length)} commune${rows.length > 1 ? 's' : ''}` + (rows.length > 60 ? ' (les 60 mieux notées ci-dessous)' : '');
  $('list').innerHTML = rows.slice(0, 60).map(({ c, s }) => `<li><button data-code="${c.code}"><span class="sc">${s}</span>
    <span>${picks.has(c.code) ? '★ ' : ''}${esc(c.n)} <small>${DEPS[c.d]} · ${nf(c.pop)} hab. · ${c.mg ?? '?'} · hôpital ${Math.min(c.ch?.[1] ?? 999, c.chu?.[1] ?? 999)} min</small></span></button></li>`).join('');
}

function show(c) {
  const p = score(c, pros()), a = auto(c), pick = picks.get(c.code), pdf = pdfs.get(c.code);
  const hl = x => x ? `${x[1]} min — ${esc(hop(x[0]))}` : '—';
  const near = c.chu && c.ch && c.chu[1] < c.ch[1] ? c.chu : c.ch || c.chu;
  const h = near && DATA.hopitaux[near[0]];
  $('panel').innerHTML = `<button class="close" aria-label="Fermer">✕</button>
    <h2>${pick ? '★ ' : ''}${esc(c.n)}</h2>
    <p class="sub">${esc(c.cp)} · ${DEPS[c.d]} · ${nf(c.pop)} habitants · ${esc(c.epci)}</p>
    <div class="badges"><span class="badge"><b>Score ${p.s}/100</b></span><span class="badge">Besoin ${p.besoin}</span><span class="badge">Hôpital ${p.hop}</span><span class="badge">Bassin ${p.bassin}</span><span class="badge">Pas de concurrence ${p.libre}</span></div>
    ${pick ? `<div class="note"><b>Mon avis : ${esc(pick.titre)}</b>${list('pros', pick.pros)}${list('cons', pick.cons)}<b>À demander :</b> ${esc(pick.ask)}</div>` : ''}
    ${pdf ? `<div class="note"><b>Dans le PDF :</b> ${esc(pdf.v)}</div>` : ''}
    <dl>
      <dt>CH le plus proche</dt><dd>${hl(c.ch)}</dd>
      <dt>CHU le plus proche</dt><dd>${hl(c.chu)}</dd>
      <dt>Médecins</dt><dd>${MG[c.mg] ?? 'Non renseigné'}</dd>
      <dt>Kinés</dt><dd>${MK[c.mk] ?? 'Voir région voisine'}</dd>
      <dt>Infirmiers</dt><dd>${IDE[c.ide] ?? 'Voir région voisine'}</dd>
      <dt>Généralistes</dt><dd>${dec(c.amg)} consultations/an/hab. (moy. ${dec(DATA.ref.amg)})</dd>
      <dt>Kinés (accès)</dt><dd>${c.amk == null ? '—' : Math.round(c.amk)} ETP/100 000 (moy. ${Math.round(DATA.ref.amk)})</dd>
      <dt>Infirmiers (accès)</dt><dd>${c.aide == null ? '—' : Math.round(c.aide)} ETP/100 000 (moy. ${Math.round(DATA.ref.aide)})</dd>
      <dt>Bassin 8 km</dt><dd>${nf(c.bassin)} habitants</dd>
      <dt>Pharmacies</dt><dd>${c.ph}</dd>
      <dt>Maisons de santé</dt><dd>${c.msp.length ? esc(c.msp.join(', ')) : c.mspNear ? `Aucune ici. Plus proche : environ ${c.mspNear[1]} km (${esc(c.mspNear[2])})` : '—'}</dd>
      <dt>Territoire de santé</dt><dd>${esc(c.tvs) || '—'}</dd>
    </dl>
    <h3>Avantages</h3>${list('pros', a.pros)}
    <h3>Inconvénients</h3>${list('cons', a.cons)}
    ${h ? `<p><a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&origin=${c.p}&destination=${h.p}">Vérifier le trajet vers l'hôpital avec le trafic</a></p>` : ''}`;
  $('panel').hidden = false;
  $('panel').scrollTop = 0;
}

function goTo(code) {
  const c = byCode.get(code);
  if (!c) return;
  tab('carte');
  map.setView(c.p, 11);
  show(c);
}
function tab(name) {
  document.querySelectorAll('.tab').forEach(s => s.classList.toggle('on', s.id === name));
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  if (name === 'carte') map.invalidateSize();
  window.scrollTo(0, 0);
}

// ---------- pages de texte ----------
function pages() {
  const card = p => {
    const c = byCode.get(p.code);
    return `<div class="card"><h3>${esc(c.n)} <small>(${c.d})</small></h3><p class="sub">${esc(p.titre)}</p>
      <div class="badges"><span class="badge"><b>${score(c, { mg: 1, mk: 1, ide: 1 }).s}/100</b></span><span class="badge">${nf(c.pop)} hab.</span><span class="badge">${c.mg}</span></div>
      ${list('pros', p.pros)}${list('cons', p.cons)}<p><b>À demander :</b> ${esc(p.ask)}</p><button data-code="${c.code}">Voir sur la carte</button></div>`;
  };
  $('reco').innerHTML = `<h2>Les pistes à appeler en premier</h2>
    <p>Zone prioritaire pour les médecins, pas de maison de santé recensée dans la commune, et mes recherches web n’y ont repéré ni maison ni pôle de santé. Une recherche web ne remplace pas un appel à la mairie. L'ordre ci-dessous tient compte de ces vérifications, pas seulement du score.</p>
    <div class="cards">${PICKS.filter(p => p.g === 'A').map(card).join('')}</div>
    <h2>Bons chiffres, mais quelqu'un est déjà là</h2>
    <p>À envisager si vous préférez rejoindre ou renforcer une structure plutôt qu'en créer une.</p>
    <div class="cards">${PICKS.filter(p => p.g === 'B').map(card).join('')}</div>
    <h2>Issues du PDF et encore intéressantes</h2>
    <p><button data-code="74123">Faverges-Seythenex</button> et <button data-code="74037">Boëge</button> : en zone complémentaire (ZAC), sans maison de santé dans la commune.</p>`;

  $('pdf').innerHTML = `<h2>Le « Guide d'implantation MSP » confronté aux données</h2>
    <div class="note"><b>L'essentiel :</b> la plupart des communes du guide ont déjà une maison de santé, plusieurs sont hors zonage pour les médecins, et certains temps de trajet sont sous-estimés.</div>
    <div class="scroll"><table><thead><tr><th>Commune</th><th>Médecins</th><th>Maison de santé sur place</th><th>Trajets : PDF → calculé</th><th>Verdict</th></tr></thead><tbody>
    ${PDF.map(p => { const c = byCode.get(p.code); return `<tr><td><button data-code="${c.code}">${esc(c.n)}</button></td><td>${c.mg}</td><td>${c.msp.length ? 'Oui' : 'Non'}</td>
      <td>${p.t.map(t => `${esc(t[0])} : ${t[1]} → <b>${t[2]} min</b>`).join('<br>')}</td><td>${esc(p.v)}</td></tr>`; }).join('')}
    </tbody></table></div>
    <h2>Autres points à corriger dans le guide</h2>
    <ul><li>Il cite le contrat CAIM. Les pages 2026 de l'ARS et du portail PAPS présentent à la place une aide à la primo-installation (10 000 € en ZIP, 5 000 € en ZAC).</li>
    <li>La subvention régionale « jusqu'à 250 000 € » figure bien sur le <a href="${SRC.msp}" target="_blank" rel="noopener">site de l'ARS</a> (plafond, zones en déficit). Son ouverture en 2026 reste à confirmer auprès de la Région.</li>
    <li>Le noyau « 2 médecins généralistes + 1 paramédical » est confirmé par l'ARS.</li></ul>`;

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
    <tr><td>Neurologue, psychiatre</td><td>Pas de zonage trouvé</td><td>Ils ne remplacent pas les deux généralistes. Avis de bon sens, non chiffré : privilégiez un bon lien avec l'hôpital (filtre « CHU seulement » si besoin) et un grand bassin ; un neurologue devra aussi penser à l'accès au matériel (EEG, EMG).</td></tr>
    </tbody></table></div>
    <p class="sub">Montants indicatifs lus sur les pages <a href="${SRC.aides}" target="_blank" rel="noopener">aides de l'ARS</a> et <a href="${SRC.paps}" target="_blank" rel="noopener">PAPS</a> : ils peuvent changer.</p>
    <h2>Fiscalité : France Ruralités Revitalisation (FRR)</h2>
    <p>Une activité créée dans une commune classée FRR entre juillet 2024 et fin 2029 peut être exonérée d'impôt sur les bénéfices, totalement les 5 premières années. <b>La carte n'indique pas ce classement</b> : demandez-le au service des impôts pour vos communes favorites (<a href="${SRC.frr}" target="_blank" rel="noopener">entreprendre.service-public.gouv.fr</a>).</p>
    <h2>La suite, dans l'ordre</h2>
    <ol><li>Fixer le noyau de l'équipe et qui s'installe quand.</li><li>Choisir 3 ou 4 communes ici et les visiter.</li>
    <li>Appeler la mairie, la communauté de communes et la CPTS : projet existant ? locaux ? logement ?</li>
    <li>Contacter l'ARS (délégation du département) et la CPAM pour confirmer zonages et aides.</li><li>Rédiger le projet de santé, puis chercher les financements.</li></ol>`;

  $('methode').innerHTML = `<h2>D'où viennent les données</h2>
    <ul><li><a href="${SRC.zonages}" target="_blank" rel="noopener">Zonages ARS Auvergne-Rhône-Alpes</a> : médecins 2026, kinés 2024, infirmiers 2026.</li>
    <li><a href="${SRC.apl}" target="_blank" rel="noopener">Accessibilité potentielle localisée (DREES)</a> 2024 : généralistes, kinés, infirmiers.</li>
    <li><a href="${SRC.finess}" target="_blank" rel="noopener">Répertoire FINESS</a> (novembre 2026) : hôpitaux, maisons de santé, pharmacies.</li>
    <li>geo.api.gouv.fr pour les communes ; temps en voiture calculés avec OSRM sur les routes OpenStreetMap, <b>sans trafic, neige ni cols fermés</b>.</li></ul>
    <h2>Quelles communes sont sur la carte</h2>
    <p>Dans l'Ain, l'Ardèche, la Drôme, l'Isère, la Loire, le Rhône, la Savoie et la Haute-Savoie : communes de 800 à 15 000 habitants, hors Métropole de Lyon et communes très denses, à 45 minutes au plus d'un hôpital de référence (liste choisie par moi, plus le CH de Mâcon). Les communes du PDF sont ajoutées d'office. Les hôpitaux suisses ne sont pas comptés.</p>
    <h2>Le score</h2>
    <p>45 % besoin de soignants (zonages et accès aux généralistes ; les médecins comptent double), 20 % proximité hospitalière, 15 % population à moins de 8 km à vol d'oiseau, 20 % distance à la maison de santé la plus proche. Il est réduit de 10 % sans pharmacie. C'est un outil de tri, pas un verdict.</p>
    <h2>Ce que la carte ne dit pas</h2>
    <ul><li>Les projets en cours et certaines maisons médicales n'apparaissent pas dans FINESS (exemple : Thoiry). Une fiche FINESS peut aussi être périmée.</li>
    <li>Prix de l'immobilier, logement, écoles, transports, emploi des conjoints, classement FRR.</li>
    <li>La concurrence pour les podologues et les spécialistes.</li></ul>`;
}

// ---------- démarrage ----------
for (const [k, v] of Object.entries(DEPS).sort((a, b) => a[0].localeCompare(b[0]))) $('dep').add(new Option(v, k));
pages();
hopLayer.addTo(map);
['pMg', 'pMk', 'pIde', 'hType', 'mgZ', 'pop', 'dep', 'noMsp', 'colorBy'].forEach(id => $(id).addEventListener('change', render));
$('tMax').addEventListener('input', render);
$('q').addEventListener('input', render);
$('lHop').addEventListener('change', e => e.target.checked ? hopLayer.addTo(map) : hopLayer.remove());
$('lMsp').addEventListener('change', e => e.target.checked ? mspLayer.addTo(map) : mspLayer.remove());
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.tab) tab(b.dataset.tab);
  else if (b.dataset.code) goTo(b.dataset.code);
  else if (b.classList.contains('close')) $('panel').hidden = true;
});
if (matchMedia('(max-width:760px)').matches) $('filtres').open = false;
render();
