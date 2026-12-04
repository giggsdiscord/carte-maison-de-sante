// Score indicatif sur 100 : 45 % besoin de soignants, 20 % accès hôpital,
// 15 % taille du bassin de vie, 20 % absence de maison de santé voisine.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

function score(c, pros) {
  const parts = [];
  if (pros.mg) {
    const zone = { ZIP: 100, ZAC: 60, HZ: 10 }[c.mg] ?? 30;
    const apl = c.amg == null ? 50 : clamp((5 - c.amg) / 3.5) * 100;
    parts.push([0.6 * zone + 0.4 * apl, 2]);
  }
  // zonage inconnu : note moyenne, pour ne pas avantager les départements sans liste publiée
  if (pros.mk) parts.push([{ 1: 100, 2: 70, 3: 40, 4: 0 }[c.mk] ?? 50, 1]);
  if (pros.ide) parts.push([{ 1: 100, 2: 75, 3: 50, 4: 25, 5: 0 }[c.ide] ?? 50, 1]);
  const weight = parts.reduce((s, p) => s + p[1], 0);
  const besoin = weight ? parts.reduce((s, p) => s + p[0] * p[1], 0) / weight : 50;

  const t = Math.min(c.ch ? c.ch[1] : 999, c.chu ? c.chu[1] : 999);
  let hop = t <= 15 ? 100 : t <= 30 ? 100 - (t - 15) * 1.33 : t <= 40 ? 80 - (t - 30) * 3 : t <= 45 ? 35 : 10;
  if (c.chu && c.chu[1] <= 40) hop = Math.min(100, hop + 10);

  const bassin = clamp((c.bassin - 3000) / 12000) * 100;
  const libre = c.msp.length ? 0 : c.mspNear ? clamp(c.mspNear[1] / 10) * 100 : 100;

  let s = 0.45 * besoin + 0.2 * hop + 0.15 * bassin + 0.2 * libre;
  if (!c.ph) s *= 0.9; // pas de pharmacie dans la commune
  return { s: Math.round(s), besoin: Math.round(besoin), hop: Math.round(hop), bassin: Math.round(bassin), libre: Math.round(libre) };
}
if (typeof module !== 'undefined') module.exports = score;
