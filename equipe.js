// Base commune de l'équipe (Supabase). Sans URL ci-dessous, le site fonctionne comme avant, en local.
// La clé « publishable » est faite pour être publique : la sécurité vient des règles RLS (outils/supabase.sql).
window.EQ_CONFIG = { url: 'https://procmsvidtezxfnbmwii.supabase.co', key: 'sb_publishable_ozNxra7Y-4otWSKuTjg-wA_FhBl9nHf', domaine: 'msp.test' };

window.Eq = (() => {
  const cfg = window.EQ_CONFIG;
  const Eq = { enabled: !!(cfg.url && cfg.key), me: null, membres: new Map(), avis: new Map(), comm: new Map(), msgs: [], zones: [], onChange: () => {} };
  if (!Eq.enabled) return Eq;

  const KEY = 'msp-session';
  let session = null;
  try { session = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { session = null; }
  const keep = s => { session = s; try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* stockage indisponible */ } };

  const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const tokenCall = async (grant, body) => {
    const r = await fetch(`${cfg.url}/auth/v1/token?grant_type=${grant}`, { method: 'POST', headers: { apikey: cfg.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) throw new Error(r.status === 400 ? 'Prénom ou code PIN incorrect' : 'Connexion impossible pour l’instant');
    keep({ access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in - 60) * 1000, id: j.user.id });
  };
  async function token() {
    if (!session) throw new Error('Non connecté');
    if (Date.now() > session.exp) {
      try { await tokenCall('refresh_token', { refresh_token: session.refresh }); }
      catch (e) { keep(null); Eq.me = null; Eq.onChange(); throw e; }
    }
    return session.access;
  }
  async function api(path, opts = {}) {
    const r = await fetch(`${cfg.url}/rest/v1/${path}`, {
      ...opts, headers: { apikey: cfg.key, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', ...opts.headers },
    });
    if (!r.ok) throw new Error(`Erreur ${r.status}`);
    return r.status === 204 ? null : r.json().catch(() => null);
  }

  // prénoms et couleurs pour l'écran de connexion (la seule chose lisible sans être connecté)
  Eq.profils = async () => {
    const r = await fetch(`${cfg.url}/rest/v1/rpc/liste_membres`, { method: 'POST', headers: { apikey: cfg.key, 'Content-Type': 'application/json' }, body: '{}' });
    if (!r.ok) throw new Error('Liste indisponible');
    return r.json();
  };
  // PIN provisoire 0000 : à la première connexion, on oblige à en choisir un autre
  Eq.PIN0 = '0000';
  Eq.mustChange = () => !!session?.must;
  Eq.login = async (prenom, pin) => {
    await tokenCall('password', { email: `${slug(prenom)}@${cfg.domaine}`, password: String(pin) });
    if (String(pin) === Eq.PIN0) keep({ ...session, must: true });
    await Eq.refresh();
  };
  Eq.setPin = async pin => {
    if (!/^\d{6,}$/.test(pin)) throw new Error('Le PIN doit avoir au moins 6 chiffres');
    const r = await fetch(`${cfg.url}/auth/v1/user`, { method: 'PUT', headers: { apikey: cfg.key, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pin }) });
    if (!r.ok) throw new Error('Changement impossible, choisissez un autre PIN');
    keep({ ...session, must: false });
    Eq.onChange();
  };
  Eq.logout = () => { keep(null); Eq.me = null; Eq.avis.clear(); Eq.comm.clear(); Eq.msgs = []; Eq.zones = []; Eq.onChange(); };

  // charge tout (les données de l'équipe sont petites : quelques centaines de lignes au plus)
  Eq.refresh = async () => {
    if (!session) return false;
    const [m, a, c, z] = await Promise.all([
      api('membres?select=*'), api('avis?select=*&order=maj.desc'), api('commentaires?select=*&order=cree.asc'), api('zones?select=*&order=cree.asc').catch(() => [])]);
    Eq.membres = new Map(m.map(x => [x.id, x]));
    Eq.me = Eq.membres.get(session.id) || { id: session.id, nom: '?', couleur: '#0d4f5c' };
    Eq.avis = new Map();
    for (const x of a) (Eq.avis.get(x.code) || Eq.avis.set(x.code, []).get(x.code)).push(x);
    Eq.msgs = c; // tous les messages : fil général (code vide) et communes
    Eq.comm = new Map();
    for (const x of c) if (x.code) (Eq.comm.get(x.code) || Eq.comm.set(x.code, []).get(x.code)).push(x);
    Eq.zones = z || [];
    Eq.onChange();
    return true;
  };

  // enregistre mon avis sur une commune (supprime la ligne s'il ne reste rien)
  Eq.save = async (code, { fav, etoiles, statut, txt }) => {
    if (!Eq.me) return;
    const vide = !fav && !etoiles && !statut && !txt;
    if (vide) await api(`avis?user_id=eq.${Eq.me.id}&code=eq.${code}`, { method: 'DELETE' });
    else await api('avis?on_conflict=user_id,code', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ user_id: Eq.me.id, code, fav: !!fav, etoiles: etoiles || null, statut: statut || null, txt: txt || '', maj: new Date().toISOString() }) });
    const list = (Eq.avis.get(code) || []).filter(x => x.user_id !== Eq.me.id);
    if (!vide) list.unshift({ user_id: Eq.me.id, code, fav: !!fav, etoiles: etoiles || null, statut: statut || null, txt: txt || '', maj: new Date().toISOString() });
    list.length ? Eq.avis.set(code, list) : Eq.avis.delete(code);
  };
  // message : sur une commune (code) ou dans le fil général (code vide), avec un sujet ou en réponse à un autre
  Eq.comment = async (code, txt, { sujet = null, parent = null, zone = null } = {}) => {
    await api('commentaires', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ user_id: Eq.me.id, code: code || null, txt, sujet: sujet || null, parent: parent || null, zone_id: zone || null }) });
    await Eq.refresh();
  };
  // zones souhaitées : cercle { lat, lon, rayon } ou forme { pts: [[lat, lon], …] }
  Eq.addZone = async z => { await api('zones', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ user_id: Eq.me.id, ...z }) }); await Eq.refresh(); };
  Eq.setZone = async (id, patch) => { await api(`zones?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(patch) }); await Eq.refresh(); };
  Eq.delZone = async id => { await api(`zones?id=eq.${id}`, { method: 'DELETE' }); await Eq.refresh(); };
  Eq.uncomment = async id => { await api(`commentaires?id=eq.${id}`, { method: 'DELETE' }); await Eq.refresh(); };

  if (session) Eq.refresh().catch(() => {});
  return Eq;
})();
