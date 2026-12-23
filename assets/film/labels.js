/* Printed matter for the film table: canister labels, the film box, and the
   edge print on the film. All drawn to <canvas> at runtime, so a new roll in
   the manifest gets its own label with no asset to export. Original designs —
   no real film brand's marks. */

const SANS = '"Helvetica Neue", "Arial Narrow", Arial, sans-serif';
const FALLBACKS = [
  { style: 'band', c: ['#e0a21d', '#15120f', '#7a2f25'] },
  { style: 'grid', c: ['#3b5c86', '#13130f', '#c9c6b6'] },
  { style: 'split', c: ['#dcd8cc', '#8a3d1f', '#16140f'] },
];

function canvas(w, h) {
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  return [el, el.getContext('2d')];
}

/* Text running down the canister, spool end first; `x` is the baseline and the
   letters rise towards +x. Shrinks to fit `len`. */
function along(g, text, x, y, len, max, color, { weight = 700, align = 'left', space = 0 } = {}) {
  g.save(); g.translate(x, y); g.rotate(Math.PI / 2);
  g.letterSpacing = `${space}px`; g.font = `${weight} ${max}px ${SANS}`;
  const w = g.measureText(text).width;
  if (w > len) g.font = `${weight} ${Math.floor(max * len / w)}px ${SANS}`;
  g.fillStyle = color; g.textAlign = align; g.fillText(text, align === 'right' ? len : align === 'center' ? len / 2 : 0, 0);
  g.restore();
}

/* Deterministic noise so labels are identical between loads and in Blender. */
function rng(seed) {
  let s = 0;
  for (const ch of seed) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/* Bare-metal contact patches, two rows of six. */
function dxCode(g, x, y, w, h, rand) {
  g.fillStyle = '#0c0b0a'; g.fillRect(x, y, w, h);
  const rows = 6, cw = w / 2, rh = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < 2; c++) if (rand() > 0.42 || c === 0 && r === 0) { g.fillStyle = '#c9c7c1'; g.fillRect(x + c * cw, y + r * rh, cw, rh); }
  }
}

function barcode(g, x, y, w, h, rand, ink) {
  g.fillStyle = ink;
  for (let i = y; i < y + h;) { const b = 2 + Math.floor(rand() * 5); g.fillRect(x, i, w, Math.min(b, y + h - i)); i += b + 2 + Math.floor(rand() * 5); }
}

/* Handling marks: rubbed ink at the rims, hairlines, a little dust. */
function wear(g, W, H, rand, rim = true) {
  g.lineCap = 'round';
  for (let i = 0; i < 90; i++) {
    const x = rand() * W, y = rand() * H, a = rand() * 7, l = 6 + rand() * 70;
    g.strokeStyle = rand() > 0.45 ? `rgba(255,250,238,${rand() * 0.13})` : `rgba(8,6,4,${rand() * 0.2})`;
    g.lineWidth = 0.6 + rand() * 1.1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(${rand() > 0.5 ? '255,250,240' : '10,8,6'},${rand() * 0.16})`; g.fillRect(rand() * W, rand() * H, 1 + rand() * 2, 1 + rand() * 2); }
  if (rim) for (let i = 0; i < 70; i++) {   // chips down to the tin
    const top = rand() > 0.5, h = 2 + rand() * 7;
    g.fillStyle = `rgba(196,192,184,${0.15 + rand() * 0.4})`; g.fillRect(rand() * W, top ? 14 : H - 14 - h, 2 + rand() * 12, h);
  }
}

/* Label wraps the canister: x runs round the body, y along its axis with the
   spool end up. x 384–1152 faces up; past 1340 it runs out along the
   lip the film leaves by. Every roll is a 36, whatever has been uploaded. */
export const EXPOSURES = 36;
export function canisterLabel(slug, title, spec, scale = 1) {
  const W = 1536, H = 756, [el, g] = canvas(Math.round(W * scale), Math.round(H * scale));
  g.scale(scale, scale);
  const rand = rng(slug);
  const s = spec || FALLBACKS[Math.floor(rand() * FALLBACKS.length)];
  const [a, b, c] = s.c;
  const name = title.toUpperCase();
  const iso = [100, 200, 400, 400, 800][Math.floor(rand() * 5)];
  const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255; };
  const on = (hex) => (lum(hex) > 0.42 ? '#14110e' : '#f1e9d8');
  const box = (x, y, w, h, f) => { g.fillStyle = f; g.fillRect(x, y, w, h); };
  const fine = 'COLOUR NEGATIVE FILM  ·  135-36  ·  24 × 36 mm', T = 62, L = H - 2 * T;
  g.textBaseline = 'alphabetic';
  box(0, 0, W, H, a);

  g.save(); g.translate(110, 0);        // the rolls rest tipped onto their lip: favour that side
  if (s.style === 'band') {
    box(430, 0, 330, H, b);
    along(g, name, 552, T, L, 138, on(b), { weight: 400 });
    along(g, `ISO ${iso}`, 474, T, L, 38, on(b), { weight: 500 }); along(g, '36 EXP', 474, T, L, 38, on(b), { weight: 700, align: 'right' });
    box(1010, 0, 62, H, c);
    along(g, `${title}  ·  36`, 850, T, L, 46, on(a), { weight: 600, align: 'center' });
    along(g, fine, 806, T, L, 19, on(a), { weight: 500, align: 'center' });
    along(g, 'TAHARA', 936, T, L, 40, on(a), { weight: 800, align: 'center', space: 10 });
    along(g, 'DAYLIGHT  ·  PROCESS C-41', 1034, T, L, 22, on(c), { weight: 600, align: 'center', space: 2 });
  } else if (s.style === 'grid') {
    box(0, 0, W, H, b);
    for (let i = 0; i < 9; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) box(404 + j * 84, i * 84, 84, 84, c);
    along(g, name, 640, T, L, 128, on(b), { weight: 800 });
    along(g, fine, 590, T, L, 20, on(b), { weight: 500 });
    box(800, 0, 330, H, a);
    along(g, '36', 856, T, L, 300, on(a), { weight: 800 });
    along(g, 'EXP', 986, T, L, 62, on(a), { weight: 700, align: 'right' }); along(g, '35mm', 930, T, L, 40, on(a), { weight: 500, align: 'right' });
    along(g, `ISO ${iso}/${iso === 100 ? 21 : iso === 200 ? 24 : iso === 400 ? 27 : 30}°`, 870, T, L, 40, on(a), { weight: 600, align: 'right' });
    along(g, 'TAHARA', 1066, T, L, 28, on(a), { weight: 800, align: 'right', space: 6 });
  } else if (s.style === 'split') {
    box(400, 0, 306, H, b);
    along(g, name, 500, T, L, 134, on(b), { weight: 800 });
    along(g, 'FILM FOR COLOUR PRINTS', 446, T, L, 30, on(b), { weight: 500, space: 2 });
    along(g, String(iso), 790, T, L * 0.62, 268, c, { weight: 800 });
    along(g, '36', 890, T, L, 104, c, { weight: 700, align: 'right' }); along(g, 'EXP', 846, T, L, 32, c, { weight: 600, align: 'right' });
    along(g, fine, 738, T, L, 20, c, { weight: 500 });
    box(1040, 0, 46, H, b); along(g, 'TAHARA', 1050, T, L, 34, on(b), { weight: 800, space: 8 });
    along(g, 'C-41', 1050, T, L, 30, on(b), { weight: 600, align: 'right' });
    barcode(g, 1092, 470, 32, 220, rand, c);
  } else { // sun
    g.fillStyle = b; g.beginPath(); g.arc(850, 262, 176, 0, 7); g.fill();
    g.fillStyle = a; for (let i = 0; i < 6; i++) g.fillRect(640, 290 + i * 26, 420, 5 + i * 3);
    box(404, 0, 226, H, c);
    along(g, name, 478, T, L, 116, on(c), { weight: 700 });
    along(g, fine, 434, T, L, 20, on(c), { weight: 500 });
    g.fillStyle = on(a); g.font = `800 150px ${SANS}`; g.fillText('36', 690, 640);
    g.font = `600 40px ${SANS}`; g.fillText('EXP', 872, 566); g.font = `500 30px ${SANS}`; g.fillText(`ISO ${iso}`, 872, 604); g.fillText('35mm', 872, 640);
    g.font = `800 28px ${SANS}`; g.letterSpacing = '7px'; g.fillText('TAHARA', 694, 690); g.letterSpacing = '0px';
  }
  g.restore();
  if (s.style === 'band') box(1342, 0, W - 1342, H, b);
  dxCode(g, 1240, 96, 92, 564, rand);
  along(g, `36   ${name}   ${iso}`, 1384, 84, H - 168, 44, on(s.style === 'grid' || s.style === 'band' ? b : a), { weight: 700 });
  wear(g, W, H, rand);
  return el;
}

/* The film carton: face on the left half, side on the right, an end flap
   bottom left. scripts/film/models.py maps it. */
export function boxLabel() {
  const [el, g] = canvas(1536, 1536), rand = rng('box'), ink = '#15110d', y = '#dc9a1c', red = '#a8321f';
  g.scale(1.5, 1.5);
  g.fillStyle = y; g.fillRect(0, 0, 1024, 1024);
  // face
  g.fillStyle = ink; g.fillRect(0, 0, 512, 300);
  g.fillStyle = y; g.font = `800 236px ${SANS}`; g.fillText('36', 34, 214);
  g.font = `700 40px ${SANS}`; g.fillText('EXP', 322, 86); g.font = `500 32px ${SANS}`; g.fillText('35mm', 322, 130); g.fillText('ISO 400', 322, 170); g.fillText('C-41', 322, 210);
  g.fillStyle = red; g.fillRect(0, 300, 512, 26);
  g.fillStyle = ink; g.font = `800 92px ${SANS}`; g.letterSpacing = '-2px'; g.fillText('TAHARA', 34, 452); g.letterSpacing = '0px';
  g.font = `400 46px ${SANS}`; g.fillText('Colour Negative Film', 38, 520, 430);
  g.font = `500 21px ${SANS}`; ['One roll, thirty-six exposures.', 'Daylight balanced, 5500 K.', 'Develop before the memory fades.'].forEach((t, i) => g.fillText(t, 38, 600 + i * 32));
  g.font = `600 19px ${SANS}`; g.fillText('135-36  ·  24 × 36 mm', 38, 728);
  // side
  g.fillStyle = ink; g.fillRect(512, 0, 512, 300); g.fillStyle = red; g.fillRect(512, 300, 512, 26);
  g.fillStyle = y; g.font = `700 54px ${SANS}`; g.fillText('Load in shade.', 546, 100); g.fillText('Shoot in light.', 546, 166);
  g.fillStyle = ink; g.font = `500 22px ${SANS}`;
  ['Store in a cool, dry place.', 'Protect from X-rays above ISO 800.', 'Process promptly after exposure.', 'Contents: one 135 cassette.'].forEach((t, i) => g.fillText(t, 546, 392 + i * 36));
  g.save(); g.translate(546, 700); g.rotate(-Math.PI / 2); barcode(g, 0, 0, 150, 250, rand, ink); g.restore();
  g.font = `600 18px ${SANS}`; g.fillText('0 36135 40036 5', 556, 726);
  g.strokeStyle = 'rgba(60,34,4,.35)'; g.lineWidth = 2; g.strokeRect(906, 540, 84, 190); g.font = `600 14px ${SANS}`; g.fillText('EXP. DATE', 912, 560); g.font = `600 18px ${SANS}`; g.fillText('12 / 28', 916, 592);
  // end flap, with the tuck seam and thumb notch
  g.fillStyle = y; g.fillRect(0, 768, 512, 256); g.fillStyle = ink; g.fillRect(0, 768, 256, 92);
  g.fillStyle = y; g.font = `800 66px ${SANS}`; g.fillText('36', 18, 838); g.font = `600 22px ${SANS}`; g.fillText('EXP / ISO 400', 100, 836, 146);
  g.fillStyle = ink; g.font = `800 40px ${SANS}`; g.fillText('TAHARA', 18, 930);
  g.strokeStyle = 'rgba(20,10,0,.75)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 1006); g.lineTo(104, 1006); g.arc(128, 1006, 22, Math.PI, 0, true); g.lineTo(256, 1006); g.stroke();
  // rubbed corners where the card shows through
  for (const x of [0, 512, 1024]) { const q = g.createLinearGradient(x - 9, 0, x + 9, 0); q.addColorStop(0, 'rgba(240,226,196,0)'); q.addColorStop(0.5, 'rgba(240,226,196,.6)'); q.addColorStop(1, 'rgba(240,226,196,0)'); g.fillStyle = q; g.fillRect(x - 9, 0, 18, 768); }
  wear(g, 1024, 1024, rand, false);
  return el;
}

/* Everything engraved on the camera, lens, cap and loupe, on one transparent
   sheet. Regions are listed in ATLAS in scripts/film/models.py. */
export function printAtlas() {
  const [el, g] = canvas(2048, 1024), W = '#efece4', AMBER = '#e2932b', RED = '#d8402c', GREEN = '#5fb573', BLUE = '#6aa6d8';
  g.textBaseline = 'middle'; g.textAlign = 'center';
  const t = (s, x, y, size, color = W, weight = 600) => { g.font = `${weight} ${size}px ${SANS}`; g.fillStyle = color; g.fillText(s, x, y); };
  g.letterSpacing = '4px'; t('TAHARA', 512, 134, 236, W, 700); g.letterSpacing = '0px';
  g.save(); g.translate(1152, 128); g.transform(1, 0, -0.1, 1, 0, 0); g.font = `900 134px ${SANS}`; g.strokeStyle = W; g.lineWidth = 6; g.strokeText('JT3', 0, 6, 244); g.restore();
  // shutter speeds, clockwise
  const dial = (cx, r, list, size) => list.forEach(([s, color], i) => {
    const a = i / list.length * Math.PI * 2; g.save(); g.translate(cx + Math.sin(a) * r, 192 - Math.cos(a) * r); g.rotate(a); t(s, 0, 0, size, color || W, 700); g.restore();
  });
  dial(1472, 154, [['A', GREEN], ['X', RED], ['2000'], ['1000'], ['500'], ['250'], ['125'], ['80', RED], ['60'], ['30'], ['15'], ['8'], ['4'], ['2'], ['1'], ['2', AMBER], ['4', AMBER], ['8', AMBER], ['B'], ['T']], 24);
  dial(1856, 166, [['0', RED], ['·'], ['1'], ['·'], ['2'], [''], ['12'], ['25'], ['50'], ['100'], ['200'], ['400'], ['800'], ['1600'], ['3200'], ['6400'], [''], ['2'], ['·'], ['1'], ['·']], 20);
  // lens: aperture, distance and depth-of-field scales. The middle of each strip faces up.
  ['1.4', '2', '2.8', '4', '5.6', '8', '11', '16'].forEach((s, i) => t(s, 1024 + (i - 3.5) * 92, 432, 58, i === 7 ? AMBER : W, 700));
  [['0.45', '1.5'], ['0.5', ''], ['0.6', '2'], ['0.7', ''], ['0.8', '3'], ['1', ''], ['1.2', '4'], ['1.5', '5'], ['2', '7'], ['3', '10'], ['5', '20'], ['∞', '∞']].forEach(([m, f], i) => {
    const x = 1024 + (i - 6) * 104; t(f, x, 510, 40, AMBER, 600); t(m, x, 572, 50, W, 700);
  });
  t('ft', 1024 + 6 * 104, 510, 34, AMBER); t('m', 1024 + 6 * 104, 572, 38);
  // engraved once round the front ring, small, as on the real thing
  g.letterSpacing = '4px';
  t('TAHARA', 470, 640, 38, W, 700); t('50mm  1:1.4', 1024, 640, 34); t('3603601', 1560, 640, 32); g.letterSpacing = '0px';
  // cap face
  g.save(); g.translate(176, 850); g.transform(1, 0, -0.16, 1, 0, 0); g.letterSpacing = '1px'; t('TAHARA', 0, 0, 66, W, 800); g.restore(); g.letterSpacing = '0px';
  g.letterSpacing = '6px'; for (const x of [776, 1624]) t('TAHARA  LOUPE  8×', x, 706, 46); g.letterSpacing = '0px';
  for (let i = 0; i < 140; i++) { const x = 352 + i * 1696 / 140; g.fillStyle = 'rgba(12,11,10,.8)'; g.fillRect(x, i % 5 ? 752 : 740, 2.5, i % 5 ? 32 : 56); }
  for (const [d, color] of [[34, AMBER], [70, BLUE], [118, W]]) for (const k of [-1, 1]) { g.fillStyle = color; g.fillRect(1200 + k * d - 5, 736, 10, 64); }
  g.fillStyle = RED; g.beginPath(); g.arc(1200, 768, 16, 0, 7); g.fill();
  // frame counter window
  g.fillStyle = '#0a0a0a'; g.beginPath(); g.arc(416, 864, 60, 0, 7); g.fill(); g.strokeStyle = '#55524c'; g.lineWidth = 3; g.stroke();
  t('36', 416, 866, 58, W, 700);
  return el;
}

/* Rebate print for one frame cell: top edge on row 0, bottom edge on row 1.
   White on black — the film shader tints and exposes it. */
export function edgePrint(name, n) {
  const W = 1024, H = 128, [el, g] = canvas(W, H);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff'; g.textBaseline = 'middle';
  const num = n === null ? '' : String(n);
  g.font = `600 44px ${SANS}`; g.fillText(num, 120, 34);
  g.font = `600 33px ${SANS}`; g.letterSpacing = '2px'; g.fillText(name.toUpperCase(), 470, 34, 480); g.letterSpacing = '0px';
  if (num) {
    g.font = `600 44px ${SANS}`; g.fillText(num, 300, 98);
    g.beginPath(); g.moveTo(690, 84); g.lineTo(724, 98); g.lineTo(690, 112); g.fill();
    g.fillText(`${num}A`, 740, 98);
  }
  return el;
}
