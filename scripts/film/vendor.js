// Tree-shaken three.js for /film. Rebuild:
//   npm i --no-save three@0.188.0 esbuild && npx esbuild scripts/film/vendor.js \
//     --bundle --minify --format=esm --legal-comments=inline --outfile=assets/vendor/three.film.min.js
export {
  ACESFilmicToneMapping, NoToneMapping, WebGLRenderer, WebGLRenderTarget, Scene, PerspectiveCamera, OrthographicCamera, Mesh, Group,
  BufferGeometry, BufferAttribute, PlaneGeometry, BoxGeometry, CylinderGeometry, MeshStandardMaterial, MeshPhysicalMaterial,
  MeshBasicMaterial, MeshDepthMaterial, ShaderMaterial, SpotLight, PointLight, DirectionalLight, Color, Vector2, Vector3, Vector4,
  Quaternion, Euler, Plane, Raycaster, CanvasTexture, Texture, TextureLoader, ImageBitmapLoader, DepthTexture, PMREMGenerator,
  HalfFloatType, UnsignedIntType, FloatType, LinearFilter, NearestFilter, LinearMipmapLinearFilter, RepeatWrapping, ClampToEdgeWrapping,
  SRGBColorSpace, LinearSRGBColorSpace, NoColorSpace, PCFSoftShadowMap, PCFShadowMap, DoubleSide, BackSide, AdditiveBlending, NoBlending, MathUtils,
} from 'three';
export { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
