/* The lens: depth of field, bloom off the lamp, vignette and grain. Renders
   the scene to an HDR target, then finishes it in a handful of cheap passes. */
import * as T from '/assets/vendor/three.film.min.js';

const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (uniforms, fs, extra) => new T.ShaderMaterial({
  uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }])),
  vertexShader: VS, fragmentShader: `varying vec2 vUv;\n${fs}`, depthTest: false, depthWrite: false, ...extra,
});

export class Post {
  constructor(renderer) {
    this.r = renderer;
    const opt = { type: T.HalfFloatType, depthBuffer: false };
    this.scene = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 });
    this.scene.depthTexture = new T.DepthTexture(4, 4, T.UnsignedIntType);
    this.dof = new T.WebGLRenderTarget(4, 4, opt);
    this.down = Array.from({ length: 6 }, () => new T.WebGLRenderTarget(4, 4, opt));
    this.up = Array.from({ length: 5 }, () => new T.WebGLRenderTarget(4, 4, opt));

    this.mDof = pass({ tC: null, tD: null, uTexel: new T.Vector2(), uNear: 1, uFar: 100, uFocus: 28, uBlur: 1, uAll: 0, uTilt: 1 }, /* glsl */`
      uniform sampler2D tC, tD; uniform vec2 uTexel; uniform float uNear, uFar, uFocus, uBlur, uAll, uTilt;
      float coc(vec2 uv) {
        float d = texture2D(tD, uv).r, z = uNear * uFar / (uFar - d * (uFar - uNear));
        float c = smoothstep(1.4, 7.0, abs(z - uFocus)) + 0.95 * smoothstep(0.66, 0.92, uv.y) * uTilt;
        return max(min(c, 1.0) * uBlur, uAll);
      }
      void main() {
        float own = coc(vUv), sum = 1.0; vec3 c = min(texture2D(tC, vUv).rgb, 4.0); float cover = own;
        for (int i = 1; i < 40; i++) {
          float f = float(i), r = sqrt(f / 40.0), a = f * 2.39996;
          vec2 uv = vUv + vec2(cos(a), sin(a)) * r * 17.0 * uTexel;
          float k = coc(uv), w = smoothstep(r - 0.12, r + 0.06, k);
          c += min(texture2D(tC, uv).rgb, 4.0) * w; sum += w; cover += k * w;
        }
        gl_FragColor = vec4(c / sum, clamp(max(own, cover / sum), 0.0, 1.0));
      }`);
    this.mDown = pass({ tC: null, uTexel: new T.Vector2(), uFirst: 0 }, /* glsl */`
      uniform sampler2D tC; uniform vec2 uTexel; uniform float uFirst;
      vec3 s(vec2 o) { return min(texture2D(tC, vUv + o * uTexel).rgb, 6.0); }
      void main() {
        vec3 c = s(vec2(0)) * 4.0 + s(vec2(-1, -1)) + s(vec2(1, -1)) + s(vec2(-1, 1)) + s(vec2(1, 1));
        c /= 8.0;
        if (uFirst > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.32, 1.1, l); }
        gl_FragColor = vec4(c, 1.0);
      }`);
    this.mUp = pass({ tC: null, tB: null, uTexel: new T.Vector2() }, /* glsl */`
      uniform sampler2D tC, tB; uniform vec2 uTexel;
      vec3 s(vec2 o) { return texture2D(tB, vUv + o * uTexel).rgb; }
      void main() {
        vec3 b = s(vec2(-2, 0)) + s(vec2(2, 0)) + s(vec2(0, 2)) + s(vec2(0, -2))
          + 2.0 * (s(vec2(-1, 1)) + s(vec2(1, 1)) + s(vec2(-1, -1)) + s(vec2(1, -1)));
        gl_FragColor = vec4(texture2D(tC, vUv).rgb + b / 12.0, 1.0);
      }`);
    this.mOut = pass({ tC: null, tDof: null, tBloom: null, uDim: 0, uAspect: 1.5, uRes: new T.Vector2(), uIn: 0 }, /* glsl */`
      uniform sampler2D tC, tDof, tBloom; uniform float uDim, uAspect, uIn; uniform vec2 uRes;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      // Straight line through the mids so scans keep their colour; only highlights roll off.
      vec3 film(vec3 x) { const float a = 0.62; return mix(x, a + (1.0 - a) * tanh((x - a) / (1.0 - a)), step(a, x)); }
      void main() {
        vec4 soft = texture2D(tDof, vUv);
        vec3 c = mix(texture2D(tC, vUv).rgb, soft.rgb, smoothstep(0.04, 0.3, soft.a));
        c += texture2D(tBloom, vUv).rgb * vec3(0.062, 0.042, 0.03);
        vec2 q = (vUv - 0.5) * vec2(min(uAspect, 1.6) / 1.5, 1.0);
        c *= 1.0 - smoothstep(0.32, 0.95, length(q)) * 0.62;
        c = film(max(c, 0.0)) * mix(1.0, 0.13, uDim) * uIn;
        vec3 o = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        o += (hash(floor(vUv * uRes)) - 0.5) * (0.034 - 0.018 * dot(o, vec3(0.333)));
        gl_FragColor = vec4(o, 1.0);
      }`);
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.mDof);
    this.quad.frustumCulled = false;
    this.qs = new T.Scene(); this.qs.add(this.quad);
    this.qc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  setSize(w, h) {
    this.scene.setSize(w, h);
    this.dof.setSize(w >> 1, h >> 1);
    this.down.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    this.up.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    this.mOut.uniforms.uRes.value.set(w, h);
    this.mOut.uniforms.uAspect.value = w / h;
    this.mDof.uniforms.uTexel.value.set(1 / h * (h / w), 1 / h).multiplyScalar(h / 1000);
  }

  run(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.qs, this.qc); }

  render(scene, cam, { focus, blur, tilt, all, dim, fadeIn }) {
    const { r } = this;
    r.setRenderTarget(this.scene); r.clear(); r.render(scene, cam);
    let u = this.mDof.uniforms;
    u.tC.value = this.scene.texture; u.tD.value = this.scene.depthTexture;
    u.uNear.value = cam.near; u.uFar.value = cam.far; u.uFocus.value = focus; u.uBlur.value = blur; u.uAll.value = all; u.uTilt.value = tilt;
    this.run(this.mDof, this.dof);
    let src = this.scene;
    u = this.mDown.uniforms;
    this.down.forEach((t, i) => {
      u.tC.value = src.texture; u.uTexel.value.set(1 / src.width, 1 / src.height); u.uFirst.value = i === 0 ? 1 : 0;
      this.run(this.mDown, t); src = t;
    });
    u = this.mUp.uniforms;
    for (let i = 4; i >= 0; i--) {
      u.tC.value = this.down[i].texture; u.tB.value = src.texture; u.uTexel.value.set(0.5 / src.width, 0.5 / src.height);
      this.run(this.mUp, this.up[i]); src = this.up[i];
    }
    u = this.mOut.uniforms;
    u.tC.value = this.scene.texture; u.tDof.value = this.dof.texture; u.tBloom.value = this.up[0].texture;
    u.uDim.value = dim; u.uIn.value = fadeIn;
    this.run(this.mOut, null);
  }
}
