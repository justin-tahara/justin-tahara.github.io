/* The film itself. Every frame is one 38 mm cell — base, sprocket holes, edge
   print and scan — bent along a shared curve in the vertex shader, so the
   whole strip can slide through the canister's lip as one piece. */
import * as T from '/assets/vendor/three.film.min.js';
import { edgePrint } from '/assets/film/labels.js';

const VERT_PARS = /* glsl */`
  uniform float uS0;
  uniform vec3 uFilm;            // pitch, width, lip x
  varying vec2 vCell; varying float vS; varying vec2 vPlane;
  // Same curve as film_point() in scripts/film/build_scene.py
  vec3 filmPoint(float s, float v) {
    float q = max(s, 0.0), w = sin(0.19 * q + 0.4);
    return vec3(uFilm.z + s, 0.12 * sin(0.2 * q) + v * uFilm.y * 0.5,
                0.24 + 0.30 * w * w + 0.05 * v * v * min(1.0, q / 3.0));
  }`;
const VERT_POS = /* glsl */`
  float fs = uS0 + uv.x * uFilm.x, fv = uv.y * 2.0 - 1.0;
  vec3 transformed = filmPoint(fs, fv);
  vCell = uv; vS = fs; vPlane = transformed.xy;`;

const FRAG_PARS = /* glsl */`
  uniform sampler2D uPhoto, uEdge;
  uniform float uHas, uRot, uRatio, uLit, uLamp, uOpen, uFade, uEnd;
  varying vec2 vCell; varying float vS; varying vec2 vPlane;
  float rbox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  float inside(float d) { return clamp(0.5 - d / max(fwidth(d), 1e-4), 0.0, 1.0); }`;
const FRAG_MAP = /* glsl */`
  if (vS < 0.0 || vS > uEnd) discard;
  vec2 cm = (vCell - 0.5) * vec2(3.8, 3.5);
  vec2 hole = vec2((fract(vCell.x * 8.0) - 0.5) * 0.475, 1.75 - abs(cm.y) - 0.39);
  float solid = 1.0 - inside(rbox(hole, vec2(0.10, 0.14), 0.04));
  if (solid < 0.02) discard;
  float dWin = rbox(cm, vec2(1.8, 1.2), 0.03), win = inside(dWin);

  vec2 pn = uRot > 0.5 ? vec2(cm.y / 2.4, -cm.x / 3.6) : vec2(cm.x / 3.6, cm.y / 2.4);
  float shape = uRot > 0.5 ? 2.0 / 3.0 : 1.5;
  pn *= uRatio > shape ? vec2(shape / uRatio, 1.0) : vec2(1.0, uRatio / shape);
  vec3 photo = texture2D(uPhoto, pn + 0.5).rgb * uHas * uFade;

  float row = cm.y > 0.0 ? (cm.y - 1.51) / 0.24 * 0.5 + 0.5 : (cm.y + 1.75) / 0.24 * 0.5;
  float print = abs(cm.y) > 1.51 ? texture2D(uEdge, vec2(vCell.x, row)).r : 0.0;

  vec3 base = vec3(0.036, 0.0135, 0.0085);
  // Unlit, a frame is only what the room gives it: dim, a little grey.
  float grey = dot(photo, vec3(0.3, 0.6, 0.1));
  diffuseColor.rgb = mix(base, mix(base * 0.55, mix(vec3(grey), photo, 0.76) * 0.6, uHas * uFade), win);
  diffuseColor.rgb *= 1.0 - win * uLit * uLamp;   // lit from below, not by the room
  diffuseColor.a = solid;

  // The lamp sits under the middle of the table; it bleeds through the base.
  vec2 off = max(abs(vPlane - vec2(0.0, 0.12)) - vec2(1.8, 1.2), 0.0);
  float bleed = exp(-length(off) * 2.6) * uLamp;
  float edge = exp(-abs(dWin) * 26.0) * uLit * uLamp;
  vec3 amber = vec3(1.0, 0.34, 0.06);
  vec3 glow = amber * (bleed * 0.34 + edge * 1.25) + amber * print * (0.13 + bleed * 1.1);
  vec3 lampWhite = vec3(1.0, 0.93, 0.82);
  vec3 lit = mix(photo, lampWhite * 0.9, uOpen);
  vec3 shown = photo * vec3(0.15, 0.14, 0.135) + lit * (0.05 * bleed + 0.98 * uLit * uLamp);
  vec3 filmGlow = mix(glow, shown, win);`;

function bend(material, uniforms, fragment) {
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <beginnormal_vertex>', /* glsl */`
        float ns = uS0 + uv.x * uFilm.x, nv = uv.y * 2.0 - 1.0;
        vec3 nds = filmPoint(ns + 0.05, nv) - filmPoint(ns - 0.05, nv);
        vec3 ndv = filmPoint(ns, nv + 0.05) - filmPoint(ns, nv - 0.05);
        vec3 objectNormal = normalize(cross(nds, ndv));`)
      .replace('#include <begin_vertex>', VERT_POS);
    if (!fragment) {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uEnd; varying vec2 vCell; varying float vS; varying vec2 vPlane;')
        .replace('#include <map_fragment>', 'if (vS < 0.0 || vS > uEnd) discard;');
      return;
    }
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <map_fragment>', FRAG_MAP)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 1.0, win * uLit * uLamp);')
      .replace('#include <specularmap_fragment>', '')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n  float sheen = 0.22 * (1.0 - win * uLit * uLamp);\n  material.specularColor *= sheen; material.specularColorBlended *= sheen; material.specularF90 *= sheen;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += filmGlow;');
  };
  material.customProgramCacheKey = () => (fragment ? 'film' : 'film-depth');
  return material;
}

export class Strip {
  constructor(layout, { maxAniso, onLoad }) {
    this.F = layout.film;
    this.length = this.F.endX - this.F.lipX;
    this.group = new T.Group();
    this.onLoad = onLoad;
    this.aniso = maxAniso;
    this.cells = [];
    this.photos = [];
    this.pos = 0;          // frame under the lamp, fractional
    this.reveal = 0;       // 0 wound into the canister, 1 pulled right across
    this.hover = -1;
    this.lamp = { value: 0 };
    this.end = { value: 0 };                 // cm of film outside the lip: its cut end travels with the reveal
    this.geo = new T.PlaneGeometry(1, 1, 20, 6);
    this.loader = new T.ImageBitmapLoader();
    this.loader.setCrossOrigin('anonymous');
    this.loader.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none' });
    this.blank = new T.Texture();
    this.token = 0;
    this.edgeCache = new Map();
    // enough cells to cover the table, recycled as the film moves
    const n = Math.ceil(this.length / this.F.pitch) + 2;
    for (let i = 0; i < n; i++) this.cells.push(this.makeCell());
  }

  makeCell() {
    const u = {
      uS0: { value: 0 }, uFilm: { value: new T.Vector3(this.F.pitch, this.F.width, this.F.lipX) },
      uPhoto: { value: this.blank }, uEdge: { value: this.blank }, uHas: { value: 0 }, uRot: { value: 0 },
      uRatio: { value: 1.5 }, uLit: { value: 0 }, uLamp: this.lamp, uOpen: { value: 0 }, uFade: { value: 0 }, uEnd: this.end,
    };
    const mat = bend(new T.MeshStandardMaterial({ roughness: 0.34, metalness: 0, side: T.DoubleSide, alphaToCoverage: true, envMapIntensity: 0.4 }), u, true);
    const mesh = new T.Mesh(this.geo, mat);
    mesh.customDepthMaterial = bend(new T.MeshDepthMaterial({ side: T.DoubleSide }), u, false);
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
    return { mesh, u, index: null, hover: 0 };
  }

  /* Swap in another roll. Old scans are freed; the browser cache keeps them cheap to revisit. */
  setRoll(roll, start) {
    this.token++;
    for (const p of this.photos) p.tex?.dispose();
    for (const t of this.edgeCache.values()) t.dispose();
    this.edgeCache.clear();
    this.roll = roll;
    this.photos = roll.photos.map((p) => ({ p, tex: null, state: 0, ratio: p.ratio || 1.5, fade: 0 }));
    this.pos = start;
    for (const c of this.cells) c.index = null;
    this.stream();
  }

  /* Load scans nearest the lamp first, a few at a time. */
  stream() {
    const centre = Math.round(this.pos), token = this.token;
    let busy = this.photos.filter((x) => x.state === 1).length;
    const want = this.photos.map((x, i) => [Math.abs(i - centre), i]).filter(([d, i]) => d <= 8 && this.photos[i].state === 0).sort((a, b) => a[0] - b[0]);
    for (const [, i] of want) {
      if (busy >= 4) break;
      busy++;
      const x = this.photos[i];
      x.state = 1;
      this.loader.load(x.p.thumb, (bmp) => {
        if (token !== this.token) { bmp.close?.(); return; }
        const t = new T.Texture(bmp);
        t.flipY = false; t.colorSpace = T.SRGBColorSpace; t.anisotropy = this.aniso;
        t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.needsUpdate = true;
        x.tex = t; x.ratio = bmp.width / bmp.height; x.state = 2;
        for (const c of this.cells) if (c.index === i) c.index = null;
        this.onLoad(); this.stream();
      }, undefined, () => {
        if (token !== this.token) return;
        x.state = 3; this.onLoad(); this.stream();
      });
    }
  }

  edge(i) {
    const n = this.photos.length, key = i < -1 || i > n + 1 ? 'x' : i;
    if (!this.edgeCache.has(key)) {
      const label = key === 'x' ? null : i + 1;
      const t = new T.CanvasTexture(edgePrint(this.roll.title, label === null || label < 0 ? null : label));
      t.anisotropy = this.aniso;
      this.edgeCache.set(key, t);
    }
    return this.edgeCache.get(key);
  }

  /* Where frame i's centre is on the table right now. */
  frameCentre(i) {
    const x = (i - this.pos) * this.F.pitch - (1 - this.reveal) * this.length, s = x - this.F.lipX;
    const w = Math.sin(0.19 * Math.max(s, 0) + 0.4);
    return new T.Vector3(x, 0.12 * Math.sin(0.2 * Math.max(s, 0)), 0.24 + 0.3 * w * w);
  }

  frameAt(x, y) {
    if (x < this.F.lipX || Math.abs(y - 0.1) > this.F.width / 2) return -1;
    const i = Math.round(x / this.F.pitch + this.pos);
    return i >= 0 && i < this.photos.length ? i : -1;
  }

  /* Returns true while something is still easing. */
  update(dt, openIndex) {
    if (!this.roll) return false;
    const { pitch, lipX } = this.F;
    this.end.value = this.reveal * this.length;
    const slide = (1 - this.reveal) * this.length, k = 1 - Math.exp(-dt * 10);
    const first = Math.floor((lipX + slide) / pitch + this.pos - 0.5);
    let moving = false;
    for (const ph of this.photos) if (ph.tex && ph.fade < 1) { ph.fade = Math.min(1, ph.fade + dt * 2.6); moving = true; }
    this.cells.forEach((c, n) => {
      const i = first + n, ph = this.photos[i], u = c.u;
      if (c.index !== i) {
        c.index = i; c.hover = 0;
        u.uEdge.value = this.edge(i);
        u.uHas.value = ph?.tex ? 1 : 0;
        u.uPhoto.value = ph?.tex || this.blank;
        u.uRatio.value = ph?.ratio || 1.5;
        u.uRot.value = ph && ph.ratio < 1 ? 1 : 0;
      }
      const x = (i - this.pos) * pitch - slide;
      u.uS0.value = x - lipX - pitch / 2;
      c.mesh.visible = u.uS0.value < this.end.value && u.uS0.value > -pitch;
      const goal = this.hover === i ? 0.3 : 0;
      if (Math.abs(goal - c.hover) > 0.002) { c.hover += (goal - c.hover) * k; moving = true; } else c.hover = goal;
      const d = Math.min(1, Math.abs(x) / (pitch * 0.62)), near = 1 - d * d * (3 - 2 * d);
      u.uLit.value = ph ? Math.max(near, c.hover) : 0;
      u.uOpen.value = i === openIndex ? 1 : 0;
      u.uFade.value = ph ? ph.fade : 0;
    });
    return moving;
  }
}
