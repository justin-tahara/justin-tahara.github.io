/* The table: Blender-built props and canisters, lit for one lamp under the
   film and a cool room around it. */
import * as T from '/assets/vendor/three.film.min.js';
import { canisterLabel, boxLabel, printAtlas } from '/assets/film/labels.js';

const TEX = '/assets/film/textures/';
const CAN_Z = 1.27;
const rad = T.MathUtils.degToRad;

/* Softboxes for the metal to reflect; nothing here is ever seen directly. */
function studio(renderer) {
  const s = new T.Scene(), add = (color, k, pos, size) => {
    const m = new T.Mesh(new T.PlaneGeometry(...size), new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k), side: T.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m);
  };
  s.add(new T.Mesh(new T.BoxGeometry(60, 60, 60), new T.MeshBasicMaterial({ color: 0x050506, side: T.BackSide })));
  add('#ffe9cf', 9, [12, 16, 16], [12, 4]);
  add('#cfe0ff', 5, [-20, 8, 8], [3, 18]);
  add('#ffb066', 1.6, [4, -20, 6], [16, 3]);
  for (let i = 0; i < 9; i++) add('#fff4e6', 0.34, [0, 4, 29 - i * 0.2], [24 - i * 2.4, 24 - i * 2.4]);  // overhead, brightest in the middle
  const g = new T.PMREMGenerator(renderer), env = g.fromScene(s, 0.045).texture;
  g.dispose();
  return env;
}

export async function buildTable(renderer, scene, layout, rolls, aniso) {
  const tl = new T.TextureLoader();
  const tex = (name, srgb) => tl.loadAsync(`${TEX}${name}.jpg`).then((t) => {
    t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.anisotropy = aniso; return t;
  });
  const [gltf, diff, nor, rough, ao, canShadow, grain, grime] = await Promise.all([
    new T.GLTFLoader().loadAsync('/assets/film/models/table.glb'),
    tex('wood_diff', true), tex('wood_nor'), tex('wood_rough'), tex('table_ao'), tex('can_shadow'), tex('leather_nor'), tex('grime'),
  ]);
  scene.environment = studio(renderer);
  scene.environmentIntensity = 0.26;

  // ---- table top. The props' occlusion is baked in Cycles.
  const W = 72, H = 52;
  grain.wrapS = grain.wrapT = grime.wrapS = grime.wrapT = T.RepeatWrapping;
  for (const t of [diff, nor, rough]) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(W / 30, H / 30); t.offset.set(-W / 60 % 1, -H / 60 % 1); }
  const wood = new T.MeshStandardMaterial({
    map: diff, normalMap: nor, roughnessMap: rough, aoMap: ao, color: new T.Color(0.30, 0.255, 0.235),
    normalScale: new T.Vector2(1.5, 1.5), roughness: 0.95, envMapIntensity: 0.5,
  });
  wood.onBeforeCompile = (sh) => {           // let the bake darken direct light too
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { float o = texture2D(aoMap, vAoMapUv).r; diffuseColor.rgb *= o * o; }`);
  };
  const top = new T.Mesh(new T.PlaneGeometry(W, H), wood);
  top.receiveShadow = true;
  scene.add(top);
  // tall screens can see past the far edge: carry the table on, unlit, into the dark
  const beyond = new T.Mesh(new T.PlaneGeometry(400, 400), new T.MeshBasicMaterial({ color: '#050303' }));
  beyond.position.z = -0.05;
  scene.add(beyond);

  // ---- materials by the names Blender gave them. The grime map breaks up every
  // highlight: nothing handled is evenly shiny.
  const std = (o) => new T.MeshStandardMaterial({ vertexColors: true, ...o });
  const worn = (o) => std({ roughnessMap: grime, ...o });
  const printed = (el) => { const t = new T.CanvasTexture(el); t.flipY = false; t.colorSpace = T.SRGBColorSpace; t.anisotropy = aniso; return t; };
  // Paint rubbed through on the edges that hands touch: curvature finds the edge, the
  // grime map breaks it up, so a black body shows its corners the way a used one does.
  const handled = (m, amount, bare) => { m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float px = max(length(fwidth(vViewPosition)), 1e-5), bend = length(fwidth(normalize(vNormal))) / px;
        float g = texture2D(roughnessMap, vRoughnessMapUv * 2.7).g, g2 = texture2D(roughnessMap, vRoughnessMapUv * 0.6 + 0.37).g;
        float w = smoothstep(4.0, 13.0, bend) * smoothstep(0.86, 0.94, g * 0.55 + g2 * 0.45 + 0.03) * ${amount.toFixed(2)};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${bare}), w); metalnessFactor = mix(metalnessFactor, 0.85, w); roughnessFactor = mix(roughnessFactor, 0.4, w); }`);
  }; m.customProgramCacheKey = () => `handled${amount}`; return m; };
  const mats = {
    enamel: worn({ color: '#0d0d0e', roughness: 0.3, envMapIntensity: 1.6 }),
    plastic: worn({ color: '#19191a', roughness: 0.5, envMapIntensity: 1.7 }),
    felt: std({ color: '#070707', roughness: 1, envMapIntensity: 0.4 }),
    tin: worn({ color: '#a19f9a', metalness: 1, roughness: 0.42, envMapIntensity: 2.2 }),
    tin_in: worn({ color: '#6d6b67', metalness: 1, roughness: 0.62 }),
    card: std({ map: printed(boxLabel()), roughness: 0.58 }),
    leather: std({ color: '#191818', roughness: 0.5, normalMap: grain, normalScale: new T.Vector2(0.65, 0.65), envMapIntensity: 1.4 }),
    paint: handled(worn({ color: '#0e0e0f', roughness: 0.4, envMapIntensity: 1.5 }), 1.0, '0.42, 0.36, 0.27'),
    satin: worn({ color: '#0a0a0b', roughness: 0.5, envMapIntensity: 0.8 }),
    matte: std({ color: '#040404', roughness: 0.85, envMapIntensity: 0.25 }),
    grain: std({ color: '#131313', roughness: 0.55, normalMap: grain, normalScale: new T.Vector2(0.6, 0.6), envMapIntensity: 1.2 }),
    led: std({ color: '#3a0906', roughness: 0.12, envMapIntensity: 2.2 }),
    clear: std({ color: '#5d5a52', roughness: 0.16, envMapIntensity: 1.8 }),
    white: std({ color: '#d9d4c8', roughness: 0.5 }),
    chrome: worn({ color: '#a5a29c', metalness: 1, roughness: 0.42, envMapIntensity: 1.9 }),
    rubber: worn({ color: '#131313', roughness: 0.68 }),
    red: std({ color: '#b3221a', roughness: 0.4 }),
    print: std({ vertexColors: false, map: printed(printAtlas()), transparent: true, roughness: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    coat: new T.MeshStandardMaterial({ color: '#0c0a16', metalness: 1, roughness: 0.3, envMapIntensity: 0.6 }),
    // front element: only its reflections, tinted by the coating, over what's behind
    glass: new T.MeshStandardMaterial({ color: '#2a2436', metalness: 1, roughness: 0.03, envMapIntensity: 3, transparent: true, blending: T.AdditiveBlending, depthWrite: false }),
  };
  const dress = (o) => { o.traverse((m) => { if (m.isMesh) {
    const n = m.material.name; m.material = mats[n] || m.material;
    m.castShadow = !['print', 'glass', 'coat'].includes(n); m.receiveShadow = n !== 'glass'; m.renderOrder = n === 'glass' ? 3 : n === 'print' ? 2 : 0;
  } }); return o; };
  /* A lens is a stack of coated surfaces. Each throws back its own small, tinted image of
     the lights, at its own depth and size, so they slide past each other as the view moves. */
  const optic = (mesh) => {
    const g = mesh.geometry, pos = g.attributes.position, nrm = g.attributes.normal, axis = new T.Vector3(), c = new T.Vector3(), v = new T.Vector3();
    for (let i = 0; i < nrm.count; i++) axis.add(v.fromBufferAttribute(nrm, i));
    axis.normalize();
    let low = Infinity;
    for (let i = 0; i < pos.count; i++) low = Math.min(low, v.fromBufferAttribute(pos, i).dot(axis));
    g.computeBoundingBox(); g.boundingBox.getCenter(c); c.addScaledVector(axis, low - c.dot(axis));
    let r = 0; for (let i = 0; i < pos.count; i++) r = Math.max(r, v.fromBufferAttribute(pos, i).sub(c).cross(axis).length());
    mesh.material = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { uC: { value: c }, uA: { value: axis }, uR: { value: r } },
      vertexShader: 'varying vec3 vP; varying vec3 vE; void main() { vP = position; vE = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vP, vE; uniform vec3 uC, uA; uniform float uR;
        float box(vec3 r, vec3 d, vec2 size, float soft) {      // a softbox in direction d
          vec3 u = normalize(cross(vec3(0.0, 1.0, 0.0), d)), w = cross(d, u); float f = dot(r, d); if (f < 0.05) return 0.0;
          vec2 q = abs(vec2(dot(r, u), dot(r, w)) / f) - size * 0.45;
          return smoothstep(soft, -soft, length(max(q, 0.0)) - min(size.x, size.y) * 0.55);
        }
        vec3 surface(vec3 V, float depth, float curve, float open, vec3 tint) {
          vec3 q = vP - uC - V * depth / max(dot(V, uA), 0.3); q -= uA * dot(q, uA);
          float d = length(q) / uR;
          vec3 r = reflect(-V, normalize(uA + q * curve));
          float L = box(r, normalize(vec3(0.42, 0.26, 0.92)), vec2(0.26, 0.17), 0.075)
                  + box(r, normalize(vec3(-0.75, 0.3, 0.6)), vec2(0.10, 0.5), 0.12) * 0.3
                  + pow(max(dot(r, vec3(0.0, 0.1, 0.99)), 0.0), 6.0) * 0.012;
          return tint * L * smoothstep(open, open - 0.03, d);
        }
        void main() {
          vec3 V = normalize(vE - vP);
          vec3 c = surface(V, 0.0, 0.34, 1.00, vec3(0.24, 0.23, 0.28));
          c += surface(V, 0.5, -0.26, 0.92, vec3(0.03, 0.06, 0.05));
          c += surface(V, 0.9, 0.62, 0.84, vec3(0.13, 0.09, 0.05));
          c += surface(V, 1.6, -0.45, 0.74, vec3(0.085, 0.045, 0.11));
          c += surface(V, 2.4, 0.9, 0.66, vec3(0.07, 0.10, 0.15));
          float rim = length(cross(vP - uC, uA)) / uR;
          c += vec3(0.02, 0.016, 0.028) * smoothstep(0.90, 1.0, rim);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
  };
  const node = (n) => gltf.scene.getObjectByName(n);
  for (const name of Object.keys(layout.props)) for (const n of ['', '_print', '_glass'].map((k) => node(name + k))) if (n) scene.add(dress(n.clone()));
  scene.traverse((m) => { if (m.isMesh && m.material === mats.glass) optic(m); });

  // ---- one canister per roll
  const bodyGeo = (() => { let g; node('can_body').traverse((m) => { if (m.isMesh) g = m.geometry; }); return g; })();
  const caps = dress(node('can_caps')), spool = dress(node('can_spool'));
  const shadowGeo = new T.PlaneGeometry(8, 8);
  const small = Math.max(screen.width, screen.height) < 1000;      // phones: labels at 960 px are plenty
  const cans = rolls.map((roll, i) => {
    const g = new T.Group(), tilt = new T.Group();
    const t = new T.CanvasTexture(canisterLabel(roll.slug, roll.title, layout.rolls[roll.slug], small ? 0.625 : 1));
    t.flipY = false; t.colorSpace = T.SRGBColorSpace; t.anisotropy = aniso;
    const body = new T.Mesh(bodyGeo, new T.MeshPhysicalMaterial({ map: t, vertexColors: true, roughness: 0.46, roughnessMap: grime, metalness: 0.1, clearcoat: 0.7, clearcoatRoughness: 0.2, side: T.DoubleSide, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0 }));
    body.castShadow = body.receiveShadow = true;
    body.userData.can = i;
    const sp = spool.clone();
    tilt.add(body, caps.clone(), sp);
    g.add(tilt);
    const shadow = new T.Mesh(shadowGeo, new T.MeshBasicMaterial({ color: 0, alphaMap: canShadow, transparent: true, depthWrite: false }));
    shadow.renderOrder = 1;
    scene.add(g, shadow);
    // rolls beyond the hand-placed slots line up along the back of the table
    const slot = layout.slots[i] || { pos: [-20 + (i - layout.slots.length) * 5.5, 15.5], rot: (i * 47) % 90 - 45 };
    const home = { x: slot.pos[0], y: slot.pos[1], z: CAN_Z, rot: rad(slot.rot), roll: rad(-((i * 37) % 26)) }     // lip side up, never through the table;
    const can = { roll, group: g, tilt, body, spool: sp, shadow, home, at: { ...home }, lift: 0, hover: 0, spin: 0 };
    can.sync = () => {
      const a = can.at, z = a.z + can.lift;
      g.position.set(a.x, a.y, z); g.rotation.z = a.rot; tilt.rotation.y = a.roll; sp.rotation.y = can.spin;
      shadow.position.set(a.x, a.y, 0.012 + i * 0.0006); shadow.rotation.z = a.rot;
      const h = z - CAN_Z;
      shadow.scale.setScalar(1 + h * 0.09); shadow.material.opacity = 0.95 / (1 + h * 0.75);
      body.material.emissiveIntensity = can.hover * 0.16;
    };
    can.sync();
    return can;
  });

  // soft contact shadow under the film, so it reads as lying on the table
  const { film } = layout, L = film.endX - film.lipX;
  const band = new T.Mesh(new T.PlaneGeometry(L, 5.4), new T.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uReveal: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uReveal;
      void main() { float y = abs(vUv.y - 0.5) * 5.4; gl_FragColor = vec4(0.0, 0.0, 0.0, 0.8 * (1.0 - smoothstep(1.3, 2.6, y)) * smoothstep(uReveal, uReveal - 0.06, vUv.x)); }`,
  }));
  band.position.set(film.lipX + L / 2, 0, 0.01);
  scene.add(band);

  // ---- light
  const key = new T.SpotLight('#ffe8cf', 640, 90, rad(38), 0.7, 2);
  key.position.set(14, 8.5, 31); key.target.position.set(1, 0, 0);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = 12; key.shadow.camera.far = 70;
  key.shadow.bias = -0.0012; key.shadow.normalBias = 0.12; key.shadow.radius = 6;
  const rim = new T.DirectionalLight('#b9ceff', 0.16); rim.position.set(-22, 12, 12);
  const lamp = new T.PointLight('#ff8a35', 0, 16, 1.9); lamp.position.set(0, 0.12, 2.3);
  scene.add(key, key.target, rim, lamp);
  return { cans, band, key, lamp };
}
