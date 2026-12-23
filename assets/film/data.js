/* Rolls for the film table, from the same R2 manifest the main site uses.
   The curation constants mirror assets/js/portfolio.js — keep them in sync. */

const MANIFEST_URL = 'https://images.justintahara.com/manifest.json';
const RATIOS_URL = '/assets/data/photo-ratios.json';

const COVERS = {
  'san-francisco': '000094330016', 'norcal-coast': '8027961_8027961-R1-010-3A',
  'tahoe': '000004160013', 'los-angeles': '35A_0407', 'san-diego': '_16_0163_Original',
  'hawaii': '000058140030', 'vancouver-banff': '000028060014', 'chicago': '000058130009',
  'boston': '000094320002', 'new-york': 'NY-FILM-06', 'tokyo-kanto': '000008950016',
  'kyoto-nara': '1962949_1962949-R5-062-29A', 'nagano': '000008930017',
  'taiwan': '7838965_7838965-R3-039-18', 'europe': '8510935_8510935-R4-036-16A',
};
const ROLL_OVERRIDES = { 'san-francisco/000004160034': 'los-angeles' };
const EXCLUDE = ['san-diego/IMG_2801'];   // the About portrait
const SPECIAL_ROLLS = ['jasmine'];        // has its own section on the main site
const ORDER = [
  'san-francisco', 'norcal-coast', 'tahoe', 'los-angeles', 'san-diego',
  'hawaii', 'vancouver-banff', 'chicago', 'boston', 'new-york',
  'tokyo-kanto', 'kyoto-nara', 'nagano', 'taiwan', 'europe',
];

async function manifest() {
  if (location.hostname === 'localhost') {   // same local-preview hook as the main site
    const r = await fetch('/manifest.json').catch(() => null);
    if (r && r.ok) return r.json();
  }
  const r = await fetch(MANIFEST_URL);
  if (!r.ok) throw new Error(`manifest ${r.status}`);
  return r.json();
}

/* Frame a roll opens on: its curated cover, or the landscape frame nearest it,
   which reads better on the strip. */
function opening(photos, cover) {
  const wide = photos.map((p, i) => [Math.abs(i - cover), i, p.ratio]).filter((x) => x[2] >= 1).sort((a, b) => a[0] - b[0] || b[1] - a[1])[0];
  return wide ? wide[1] : cover;
}

export async function loadRolls() {
  const [m, ratios] = await Promise.all([
    manifest(),
    fetch(RATIOS_URL).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
  ]);
  const by = {};
  for (const [slug, photos] of Object.entries(m.rolls)) {
    for (const p of photos) {
      const key = `${slug}/${p.stem}`, to = ROLL_OVERRIDES[key] || slug;
      if (EXCLUDE.includes(key) || SPECIAL_ROLLS.includes(to)) continue;
      const v = p.variants || {}, r = (p.width && p.height) ? [p.width, p.height] : ratios[key];
      (by[to] = by[to] || []).push({
        stem: p.stem,
        place: p.place || '',
        ratio: r ? r[0] / r[1] : 0,          // 0 = unknown until the scan loads
        thumb: v['800'] || p.original,
        large: v['1600'] || p.original,
        full: v['2560'] || v['1600'] || p.original,
      });
    }
  }
  const slugs = ORDER.filter((s) => by[s]).concat(Object.keys(by).filter((s) => !ORDER.includes(s)).sort());
  return {
    rolls: slugs.map((slug) => ({
      slug, title: (m.titles && m.titles[slug]) || slug, photos: by[slug],
      start: opening(by[slug], Math.max(0, by[slug].findIndex((p) => p.stem === COVERS[slug]))),
    })),
  };
}
