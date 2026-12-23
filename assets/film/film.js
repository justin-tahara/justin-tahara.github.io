/* The film table — state, motion and input. See scripts/film/README.md for
   how the models are made. Views: strip (one roll pulled out), table (camera
   back, every roll in reach), photo (one frame opened). */
import * as T from '/assets/vendor/three.film.min.js';
import { loadRolls } from '/assets/film/data.js';
import { buildTable } from '/assets/film/table.js';
import { Strip } from '/assets/film/strip.js';
import { Post } from '/assets/film/post.js';
import { Viewer } from '/assets/film/viewer.js';

const $ = (id) => document.getElementById(id);
const canvas = $('stage'), body = document.body;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = {
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  out: (t) => 1 - (1 - t) ** 4,
  in: (t) => t * t * t,
  pull: (t) => 1 - (1 - t) ** 3,
  wind: (t) => t * t * (3 - 2 * t),
};

function fail(msg) {
  body.dataset.view = 'failed';
  const a = Object.assign(document.createElement('a'), { href: '/', textContent: 'See the galleries' });
  $('notice').replaceChildren(`${msg} `, a);
}

let renderer, post, strip, viewer, table, layout, rolls;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(28, 1, 4, 220);
const S = {
  view: 'loading', roll: -1, target: 0, busy: false, pull: 0, breathe: 0, fadeIn: 0,
  open: -1, openT: 0, dim: 0, pan: new T.Vector2(), mouse: new T.Vector2(), look: new T.Vector2(),
};
let W = 1, H = 1, dpr = 1, dprCap = 2, dirty = true, last = 0, snapAt = 0;
const wake = () => { dirty = true; };

/* ---------- tweens ---------- */
const tweens = new Set();
function tween(ms, fn, e = ease.inOut, delay = 0) {
  const k = calm.matches ? 0.25 : 1;
  return new Promise((done) => { tweens.add({ t: -delay * k, ms: ms * k, fn, e, done }); wake(); });
}
function runTweens(dt) {
  for (const w of [...tweens]) {
    w.t += dt * 1000;
    if (w.t < 0) continue;
    const p = Math.min(1, w.t / w.ms);
    w.fn(w.e(p));
    if (p === 1) { tweens.delete(w); w.done(); }
  }
}

/* ---------- camera ---------- */
const vA = new T.Vector3(), vB = new T.Vector3(), aim = new T.Vector3();
function placeCamera() {
  const near = layout.camera, far = layout.overview, t = S.pull;
  const kn = 1 + S.breathe * 0.1, kf = clamp(1.5 / (W / H), 1, 1.6);
  aim.set(lerp(near.target[0], far.target[0] + S.pan.x, t), lerp(near.target[1], far.target[1] + S.pan.y, t), 0);
  vA.fromArray(near.pos).multiplyScalar(kn);
  vB.fromArray(far.pos).multiplyScalar(kf); vB.x += S.pan.x; vB.y += S.pan.y;
  cam.position.lerpVectors(vA, vB, t);
  const sway = 1 - S.openT;
  cam.position.x += S.look.x * lerp(0.9, 2.2, t) * sway;
  cam.position.y += S.look.y * lerp(0.6, 1.6, t) * sway;
  cam.lookAt(aim);
  cam.updateMatrixWorld();
}

const ray = new T.Raycaster(), ndc = new T.Vector2(), ground = new T.Plane(new T.Vector3(0, 0, 1), -0.38), hit = new T.Vector3();
function pick(x, y) {
  ndc.set(x / W * 2 - 1, 1 - y / H * 2);
  ray.setFromCamera(ndc, cam);
  const c = ray.intersectObjects(table.cans.map((k) => k.body), false)[0];
  if (c) { const i = c.object.userData.can; return i !== S.roll || S.view === 'table' ? { can: i } : {}; }
  if (ray.ray.intersectPlane(ground, hit)) {
    if (S.view === 'table' && Math.abs(hit.y) < 1.8 && hit.x > layout.film.lipX) return { can: S.roll };
    if (S.view === 'strip') { const f = strip.frameAt(hit.x, hit.y); if (f >= 0) return { frame: f }; }
  }
  return {};
}
const project = (v) => { v.project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; };
const cmPerPx = () => 2 * cam.position.length() * Math.tan(T.MathUtils.degToRad(cam.fov / 2)) / H;

/* Screen rect of a frame's picture area, px, y up. */
function frameRect(i) {
  const c = strip.frameCentre(i);
  const [x, y] = project(c.clone()), [x1] = project(c.clone().add(new T.Vector3(1.8, 0, 0))), [, y1] = project(c.clone().add(new T.Vector3(0, 1.2, 0)));
  return { x, y: H - y, w: Math.abs(x1 - x) * 2, h: Math.abs(y1 - y) * 2 };
}

/* ---------- views ---------- */
function setView(v) {
  S.view = v; body.dataset.view = v;
  $('rollsBtn').setAttribute('aria-expanded', String(v === 'table'));
  wake();
}
const writeHash = () => history.replaceState(null, '', `#${rolls[S.roll].slug}/${Math.round(S.target) + 1}`);

let shown = '';
function caption() {
  const r = rolls[S.roll]; if (!r) return;
  const i = clamp(Math.round(strip.pos), 0, r.photos.length - 1), key = `${r.slug}/${i}`;
  if (key === shown) return;
  shown = key;
  const n = (x) => String(x).padStart(2, '0'), place = r.photos[i].place;
  $('count').textContent = `${n(i + 1)} / ${n(r.photos.length)}`;
  $('rollName').textContent = r.title;
  $('place').textContent = place && place !== r.title ? place : '';
  $('gallery').href = `/city/${r.slug}`;
  const s = $('scrub');
  s.setAttribute('aria-valuemax', r.photos.length); s.setAttribute('aria-valuenow', i + 1);
  s.setAttribute('aria-valuetext', `Frame ${i + 1} of ${r.photos.length}`);
}

function hop(can, to, delay = 0) {
  const from = { ...can.at }, d = Math.hypot(to.x - from.x, to.y - from.y);
  const turn = Math.atan2(Math.sin(to.rot - from.rot), Math.cos(to.rot - from.rot)), h = 3.2 + d * 0.16;
  return tween(720 + d * 16, (t) => {
    can.at.x = lerp(from.x, to.x, t); can.at.y = lerp(from.y, to.y, t); can.at.rot = from.rot + turn * t;
    can.at.roll = lerp(from.roll, to.roll, t); can.at.z = 1.27 + Math.sin(Math.PI * t) * h; can.sync();
  }, ease.inOut, delay);
}

function setReveal(v) {
  const can = table.cans[S.roll];
  if (can) { can.spin -= (v - strip.reveal) * strip.length / 0.9; can.sync(); }
  strip.reveal = v; table.band.material.uniforms.uReveal.value = v;
}

/* Wind the current roll in, put it back, fetch another and pull it out. */
async function pickRoll(i, frame) {
  if (S.busy) return;
  if (i === S.roll) { if (S.view === 'table') pullBack(false); return; }
  S.busy = true; strip.hover = -1;
  const old = table.cans[S.roll], next = table.cans[i], roll = rolls[i];
  const dock = { x: layout.dock.x, y: layout.dock.y, rot: 0, roll: 0 };
  body.classList.add('swap');
  const pulled = S.pull;
  if (old) {
    // The whole strip winds home, lamp still on it, before anything else on the table moves.
    if (!pulled) tween(900, (t) => { S.breathe = t; });
    tween(380, (t) => { strip.lamp.value = 1 - t; }, ease.inOut, 620);
    await tween(1050, (t) => setReveal(1 - t), ease.wind);
    await tween(130, () => {});
    hop(old, old.home);
  }
  const land = hop(next, dock, old ? 200 : 0);
  if (pulled) {
    const pan = S.pan.clone();
    setView('moving');
    tween(1500, (t) => { S.pull = pulled * (1 - t); S.pan.copy(pan).multiplyScalar(1 - t); }, ease.inOut, 260);
  }
  await land;
  S.roll = i;
  const start = clamp(frame ?? roll.start, 0, roll.photos.length - 1);
  strip.setRoll(roll, start); S.target = start;
  setView('strip'); caption(); writeHash(); markRolls();
  body.classList.remove('swap');
  $('live').textContent = `${roll.title}, ${roll.photos.length} photographs`;
  if (S.breathe) tween(1100, (t) => { S.breathe = 1 - t; });
  tween(700, (t) => { strip.lamp.value = t; }, ease.out, 520);
  await tween(1300, setReveal, ease.pull);
  S.busy = false;
}

function pullBack(out) {
  if (S.busy || S.view !== (out ? 'strip' : 'table')) return;
  S.busy = true;
  strip.hover = -1; setHot(-1);
  const from = S.pull, pan = S.pan.clone();
  setView(out ? 'moving' : 'strip');
  tween(1250, (t) => { S.pull = lerp(from, out ? 1 : 0, t); if (!out) S.pan.copy(pan).multiplyScalar(1 - t); })
    .then(() => { S.busy = false; if (out) setView('table'); });
}

const wantsFull = () => Math.max(W, H) * dpr > 1900;
function openPhoto(i) {
  if (S.busy || S.view !== 'strip') return;
  S.busy = true;
  S.target = i; S.open = i; setView('photo');
  const x = strip.photos[i];
  viewer.show(x.p, x.tex, wantsFull(), wake);
  viewerCaption(); $('viewer').hidden = false; $('vClose').focus({ preventScroll: true });
  tween(820, (t) => { S.openT = S.dim = t; }).then(() => { S.busy = false; });
}
function closePhoto() {
  if (S.busy || S.view !== 'photo') return;
  S.busy = true; $('viewer').hidden = true;
  tween(680, (t) => { S.openT = S.dim = 1 - t; }).then(() => {
    S.open = -1; S.busy = false; viewer.free(); setView('strip'); $('scrub').focus({ preventScroll: true });
  });
}
async function stepPhoto(d) {
  const n = S.open + d;
  if (S.busy || S.view !== 'photo' || !strip.photos[n]) return;
  S.busy = true;
  await tween(190, (t) => { viewer.swing = -d * t; }, ease.in);
  S.open = n; S.target = n;
  const x = strip.photos[n];
  viewer.show(x.p, x.tex, wantsFull(), wake); viewerCaption();
  await tween(360, (t) => { viewer.swing = d * (1 - t); }, ease.out);
  S.busy = false;
}
function viewerCaption() {
  const r = rolls[S.roll], p = r.photos[S.open];
  const text = `${p.place || r.title} — ${S.open + 1} / ${r.photos.length}`;
  $('vCap').textContent = text; $('live').textContent = text;
  $('vPrev').disabled = S.open === 0; $('vNext').disabled = S.open === r.photos.length - 1;
}

/* ---------- roll labels ---------- */
let labels = [], hot = -1;
function buildLabels() {
  labels = rolls.map((r, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.append(r.title, Object.assign(document.createElement('span'), { textContent: r.photos.length }));
    b.setAttribute('aria-label', `${r.title}, ${r.photos.length} photographs`);
    b.onclick = () => pickRoll(i);
    b.onpointerenter = b.onfocus = () => setHot(i);
    b.onpointerleave = b.onblur = () => setHot(-1);
    $('rolls').append(b);
    return b;
  });
}
const markRolls = () => labels.forEach((b, i) => (i === S.roll ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
function setHot(i) { if (hot !== i) { labels[hot]?.classList.remove('on'); hot = i; labels[i]?.classList.add('on'); wake(); } }
function placeLabels() {
  if (S.view !== 'table') return;
  table.cans.forEach((c, i) => {
    const reach = 1.3 * Math.abs(Math.sin(c.at.rot)) + 2.5 * Math.abs(Math.cos(c.at.rot));
    const over = c.at.x > layout.film.lipX && c.at.y > 2.5 && c.at.y - reach < 3;          // would land on the film: sit beside it instead
    const [x, y] = project(over ? vA.set(c.at.x + 2, c.at.y + 1, 0) : vA.set(c.at.x, c.at.y - reach, 0));
    labels[i].style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateX(${over ? 0 : -50}%)`;
  });
}

/* ---------- input ---------- */
const touched = () => $('hint').classList.add('done');
const lastFrame = () => strip.photos.length - 1;
function goTo(i) {
  if (S.busy || S.view !== 'strip') return;
  S.target = clamp(i, 0, lastFrame()); touched(); wake();
}

let drag = null, wheelGate = 0;
function bindInput() {
  addEventListener('wheel', (e) => {
    e.preventDefault();
    const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 18 : 1);
    if (S.view === 'photo') {                         // one frame per flick
      const now = performance.now();
      if (Math.abs(d) > 12 && now > wheelGate) { wheelGate = now + 700; stepPhoto(Math.sign(d)); }
      return;
    }
    if (S.view !== 'strip' || S.busy) return;
    S.target = clamp(S.target + d * 0.0034, -0.3, lastFrame() + 0.3);
    snapAt = performance.now() + 150; touched(); wake();
  }, { passive: false });

  canvas.addEventListener('pointerdown', (e) => {
    if (S.busy || drag) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false, v: 0, t: e.timeStamp };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') { S.mouse.set(e.clientX / W * 2 - 1, 1 - e.clientY / H * 2); wake(); }
    if (!drag) { hoverAt(e.clientX, e.clientY); return; }
    if (e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y, dt = Math.max(1, e.timeStamp - drag.t);
    if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 6) { drag.moved = true; canvas.classList.add('drag'); }
    if (drag.moved) {
      const k = cmPerPx();
      if (S.view === 'strip' && !S.busy) {
        const df = -dx * k / layout.film.pitch;
        S.target = clamp(S.target + df, -0.4, lastFrame() + 0.4); drag.v = lerp(drag.v, df / dt, 0.4); touched();
      } else if (S.view === 'table') {
        const room = clamp(2.2 - W / H, 0.3, 1.6);
        S.pan.x = clamp(S.pan.x - dx * k, -13 * room, 13 * room); S.pan.y = clamp(S.pan.y + dy * k, -5, 5);
      }
      wake();
    }
    drag.x = e.clientX; drag.y = e.clientY; drag.t = e.timeStamp;
  });
  const up = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    canvas.classList.remove('drag');
    const d = drag; drag = null;
    if (d.moved) {
      if (S.view === 'strip') S.target = clamp(Math.round(S.target + (e.timeStamp - d.t > 80 ? 0 : d.v * 190)), 0, lastFrame());
      if (S.view === 'photo' && Math.abs(e.clientX - d.x0) > 40) stepPhoto(e.clientX < d.x0 ? 1 : -1);
      wake(); return;
    }
    if (e.type === 'pointercancel') return;
    if (S.view === 'photo') { closePhoto(); return; }
    const p = pick(e.clientX, e.clientY);
    if (p.can >= 0) pickRoll(p.can);
    else if (p.frame >= 0) { if (Math.abs(p.frame - strip.pos) < 0.5) openPhoto(p.frame); else goTo(p.frame); }
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => { if (!drag) { strip.hover = -1; setHot(-1); wake(); } });

  const scrub = $('scrub');
  const toScrub = (e) => {
    const b = scrub.getBoundingClientRect();
    goTo(Math.round(clamp((e.clientY - b.top) / b.height, 0, 1) * lastFrame()));
  };
  scrub.addEventListener('pointerdown', (e) => { scrub.setPointerCapture(e.pointerId); toScrub(e); });
  scrub.addEventListener('pointermove', (e) => { if (scrub.hasPointerCapture(e.pointerId)) toScrub(e); });

  $('rollsBtn').onclick = () => pullBack(S.view === 'strip');
  $('vClose').onclick = closePhoto; $('vPrev').onclick = () => stepPhoto(-1); $('vNext').onclick = () => stepPhoto(1);
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (S.view === 'photo') {
      if (e.key === 'Escape') closePhoto();
      else if (step) { e.preventDefault(); stepPhoto(step); }
      else if (e.key === 'Tab') {                       // keep focus in the dialog
        const f = [$('vClose'), $('vPrev'), $('vNext')].filter((b) => !b.disabled), at = f.indexOf(document.activeElement);
        e.preventDefault(); f[(at + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      }
      return;
    }
    if (e.key === 'Escape') { pullBack(S.view === 'strip'); return; }
    if (S.view !== 'strip') return;
    if (step) { e.preventDefault(); goTo(Math.round(S.target) + step); }
    else if (e.key === 'Home') goTo(0);
    else if (e.key === 'End') goTo(lastFrame());
    else if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('a, button')) { e.preventDefault(); openPhoto(Math.round(S.target)); }
  });
  addEventListener('hashchange', () => {
    const [i, f] = fromHash();
    if (i < 0 || S.view !== 'strip') return;
    if (i !== S.roll) pickRoll(i, f); else if (f !== undefined) goTo(f);
  });
  addEventListener('resize', resize);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fail('The graphics stopped.'); });
}
function hoverAt(x, y) {
  if (S.busy || (S.view !== 'strip' && S.view !== 'table')) { canvas.classList.remove('hot'); return; }
  const p = pick(x, y), f = p.frame ?? -1;
  if (strip.hover !== f) { strip.hover = f; wake(); }
  setHot(p.can ?? -1);
  canvas.classList.toggle('hot', p.can >= 0 || f >= 0);
}
function fromHash() {
  const [slug, n] = location.hash.slice(1).split('/'), f = parseInt(n, 10);
  return [rolls.findIndex((r) => r.slug === slug), Number.isFinite(f) ? f - 1 : undefined];
}

/* ---------- frame ---------- */
let pinned = '', slow = 0, frames = 0;
function resize() {
  W = innerWidth; H = innerHeight; dpr = Math.min(devicePixelRatio || 1, dprCap);
  renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
  post.setSize(Math.round(W * dpr), Math.round(H * dpr));
  cam.aspect = W / H; cam.updateProjectionMatrix(); wake();
}
function pinText() {                 // keep the captions clear of the strip at any window size
  const key = `${W}x${H}`;
  if (key === pinned) return;
  pinned = key;
  const now = [S.pull, S.breathe];       // measure from where the camera comes to rest
  S.pull = S.breathe = 0; placeCamera();
  const [, a] = project(new T.Vector3(0, 1.9, 0.3)), [, b] = project(new T.Vector3(0, -1.75, 0.3));
  document.documentElement.style.setProperty('--top', `${a.toFixed(0)}px`);
  document.documentElement.style.setProperty('--bot', `${b.toFixed(0)}px`);
  [S.pull, S.breathe] = now; placeCamera();
}

function frame(now) {
  requestAnimationFrame(frame);
  if (!dirty) { last = now; frames = slow = 0; return; }
  const raw = now - last, dt = Math.min(0.05, raw / 1000); last = now;
  dirty = false;
  runTweens(dt);
  let live = tweens.size > 0;

  if (snapAt && now > snapAt && !drag) { S.target = clamp(Math.round(S.target), 0, lastFrame()); snapAt = 0; }
  if (snapAt) live = true;
  const gap = S.target - strip.pos;
  if (Math.abs(gap) > 0.0004) {
    const step = gap * (1 - Math.exp(-dt * (drag ? 22 : 8.5))), can = table.cans[S.roll];
    strip.pos += step;
    if (can) { can.spin += step * layout.film.pitch / 0.9; can.sync(); }
    live = true;
    strip.stream(); caption();
  } else if (strip.pos !== S.target) { strip.pos = S.target; caption(); writeHash(); }

  const k = 1 - Math.exp(-dt * 4), lx = calm.matches ? 0 : S.mouse.x, ly = calm.matches ? 0 : S.mouse.y;
  if (Math.abs(lx - S.look.x) + Math.abs(ly - S.look.y) > 0.002) { S.look.x += (lx - S.look.x) * k; S.look.y += (ly - S.look.y) * k; live = true; }

  table.cans.forEach((c, i) => {
    const goal = i === hot ? 1 : 0;
    if (c.hover === goal) return;
    c.hover = Math.abs(goal - c.hover) > 0.003 ? c.hover + (goal - c.hover) * (1 - Math.exp(-dt * 11)) : goal;
    c.lift = c.hover * (i === S.roll ? 0 : 0.55); c.sync(); live = true;
  });
  if (strip.update(dt, S.openT > 0.02 ? S.open : -1)) live = true;
  table.lamp.intensity = strip.lamp.value * strip.reveal * 13;

  table.key.intensity = 640 * (1 + S.pull * 1.5);      // more room light when choosing a roll

  placeCamera(); placeLabels(); pinText();
  const n = strip.photos.length;
  $('scrub').firstElementChild.style.top = `${n > 1 ? clamp(strip.pos / (n - 1), 0, 1) * 100 : 50}%`;

  post.render(scene, cam, { focus: cam.position.distanceTo(aim) - 0.4, blur: lerp(0.9, 0.14, S.pull), tilt: 1 - S.pull, all: S.dim * 0.7, dim: S.dim, fadeIn: S.fadeIn });
  if (S.openT > 0.001) {
    if (viewer.layout(frameRect(S.open), W, H, S.openT, dt)) live = true;
    renderer.setRenderTarget(null); renderer.render(viewer.scene, viewer.cam);
  }

  // If the machine can't keep up, trade resolution for smoothness.
  if (live && raw < 200) {
    frames++; if (raw > 24) slow++;
    if (frames >= 50) { if (slow > 25 && dpr > 1) { dprCap = Math.max(1, dpr - 0.35); resize(); } frames = slow = 0; }
  }
  if (live) dirty = true;
}

/* ---------- start ---------- */
async function start() {
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  } catch { fail('This table needs WebGL, which this browser has turned off.'); return; }
  renderer.autoClear = false; renderer.setClearColor(0x050403, 1);
  renderer.toneMapping = T.NoToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  try {
    let d;
    [layout, d] = await Promise.all([fetch('/assets/film/layout.json').then((r) => r.json()), loadRolls()]);
    rolls = d.rolls;
    table = await buildTable(renderer, scene, layout, rolls, aniso);
  } catch (e) { console.error(e); fail('The film could not be loaded.'); return; }
  post = new Post(renderer); viewer = new Viewer(aniso);
  strip = new Strip(layout, { maxAniso: aniso, onLoad: wake });
  scene.add(strip.group);
  if (matchMedia('(hover: none)').matches) $('hint').firstChild.data = 'Swipe to explore ';
  buildLabels(); resize(); bindInput(); placeCamera();
  await renderer.compileAsync(scene, cam);
  requestAnimationFrame((t) => { last = t; frame(t); });
  body.classList.add('ready');
  tween(1300, (t) => { S.fadeIn = t; });
  const [i, f] = fromHash();
  S.breathe = 1;
  pickRoll(i < 0 ? 0 : i, i < 0 ? undefined : f);
}
start();

if (location.hostname === 'localhost') window.__film = { S, get layout() { return layout; }, cam, pickRoll, openPhoto, closePhoto, pullBack, wake, get strip() { return strip; }, get table() { return table; }, get renderer() { return renderer; } };
