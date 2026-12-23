/* An opened frame: the scan lifts off the strip and turns the right way up.
   Drawn after the lens pass, straight to the screen, so its colour is exact. */
import * as T from '/assets/vendor/three.film.min.js';

const mix = (a, b, t) => a + (b - a) * t;

export class Viewer {
  constructor(aniso) {
    this.scene = new T.Scene();
    this.cam = new T.OrthographicCamera(0, 1, 1, 0, -10, 10);
    this.aniso = aniso; this.swing = 0; this.token = 0;
    this.u = {
      uA: { value: null }, uB: { value: null }, uMix: { value: 0 }, uCrop: { value: new T.Vector2(1, 1) },
      uAlpha: { value: 0 }, uBend: { value: 0 },
    };
    this.mesh = new T.Mesh(new T.PlaneGeometry(1, 1, 32, 1), new T.ShaderMaterial({
      uniforms: this.u, transparent: true, depthTest: false,
      vertexShader: `uniform float uBend; varying vec2 vUv; varying float vShade;
        void main() { vUv = uv; vec3 p = position; float c = cos(p.x * 3.14159);
          p.y *= 1.0 + uBend * c * 0.05; p.y += uBend * (c - 0.6) * 0.09; vShade = 1.0 - uBend * p.x * 0.35;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform sampler2D uA, uB; uniform float uMix, uAlpha; uniform vec2 uCrop; varying vec2 vUv; varying float vShade;
        void main() { vec2 q = (vUv - 0.5) * uCrop + 0.5; vec3 c = mix(texture2D(uA, q).rgb, texture2D(uB, q).rgb, uMix);
          c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
          gl_FragColor = vec4(c * vShade, uAlpha); }`,
    }));
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.loader = new T.ImageBitmapLoader();
    this.loader.setCrossOrigin('anonymous');
    this.loader.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none' });
  }

  show(photo, tex, big, onLoad) {
    const token = ++this.token;
    this.hi?.dispose(); this.hi = null;
    this.ratio = tex ? tex.image.width / tex.image.height : photo.ratio || 1.5;
    this.u.uA.value = this.u.uB.value = tex; this.u.uMix.value = 0;
    this.ready = !!tex;
    this.loader.load(big ? photo.full : photo.large, (bmp) => {
      if (token !== this.token) { bmp.close?.(); return; }
      const t = new T.Texture(bmp);
      t.flipY = false; t.colorSpace = T.SRGBColorSpace; t.anisotropy = this.aniso; t.minFilter = T.LinearMipmapLinearFilter; t.needsUpdate = true;
      this.hi = t; this.u.uB.value = t; this.ratio = bmp.width / bmp.height;
      if (!this.ready) { this.u.uA.value = t; this.ready = true; }
      onLoad();
    }, undefined, onLoad);
  }

  /* from: {x, y, w, h} of the frame on screen, px, y up. t: 0 on the strip, 1 open. */
  layout(from, W, H, t, dt) {
    const a = this.ratio, rot = a < 1, small = W < 700;
    const h = Math.min(H - (small ? 190 : 170), (W - (small ? 32 : 200)) / a), w = h * a;
    // at t=0 the scan is cropped to the 3:2 gate and, if upright, lying on its side
    const [fw, fh] = rot ? [from.h, from.w] : [from.w, from.h], gate = fw / fh;
    this.u.uCrop.value.set(mix(a > gate ? gate / a : 1, 1, t), mix(a > gate ? 1 : a / gate, 1, t));
    const m = this.mesh;
    m.position.set(mix(from.x, W / 2, t) + this.swing * W * 0.12, mix(from.y, H / 2 + 6, t), 0);
    m.scale.set(mix(fw, w, t), mix(fh, h, t), 1);
    m.rotation.z = rot ? mix(Math.PI / 2, 0, t) : 0;
    this.u.uBend.value = Math.sin(Math.min(1, Math.max(0, t)) * Math.PI) * 0.8;
    this.u.uAlpha.value = this.ready ? Math.min(1, t * 12) * (1 - Math.min(1, Math.abs(this.swing))) : 0;
    this.cam.right = W; this.cam.top = H; this.cam.updateProjectionMatrix();
    if (this.hi && this.u.uMix.value < 1) { this.u.uMix.value = Math.min(1, this.u.uMix.value + dt * 4); return true; }
    return false;
  }

  free() { this.token++; this.hi?.dispose(); this.hi = null; this.ready = false; }
}
