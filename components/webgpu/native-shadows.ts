import { Compatibility, type DepthTexture, type Object3D, type Texture, type WebGPURenderer } from "three/webgpu";

// These public backend/builder methods are missing or outdated in @types/three 0.183.
type NativeShadowBuilder = {
  generateTextureLoad: (
    texture: Texture, property: string, uv: string,
    level: string | null, depth: string | null, offset: string | null,
  ) => string;
};
type NativeShadowBackend = {
  compatibilityMode: boolean | null;
  hasCompatibility: (name: string) => boolean;
  createNodeBuilder: (object: Object3D, renderer: WebGPURenderer) => NativeShadowBuilder;
};
const configuredBackends = new WeakSet<object>();

/** Select Three's Adreno-safe shadow sampling before any shaders or samplers are created. */
export function configureNativeShadows(
  renderer: Pick<WebGPURenderer, "backend" | "hasCompatibility">,
  platform: string,
) {
  if (platform !== "android" || configuredBackends.has(renderer.backend)) return;

  // Three detects Android from navigator.userAgent; react-native-wgpu uses "react-native".
  // Apply its existing shader-comparison fallback to native Android as well:
  // https://github.com/mrdoob/three.js/pull/32548
  // Override the backend so shader generation AND GPU sampler/binding setup agree.
  const backend = renderer.backend as typeof renderer.backend & NativeShadowBackend;
  const hasCompatibility = backend.hasCompatibility.bind(backend);
  backend.hasCompatibility = name =>
    name === Compatibility.TEXTURE_COMPARE ? false : hasCompatibility(name);

  // In compatibility mode, Three appends .x to a scalar depth load even when the
  // binding is texture_depth_2d. Only non-comparison depth bindings are vec4 there.
  // https://github.com/mrdoob/three.js/issues/33980
  const createNodeBuilder = backend.createNodeBuilder.bind(backend);
  backend.createNodeBuilder = (object, activeRenderer) => {
    const builder = createNodeBuilder(object, activeRenderer);
    const generateTextureLoad = builder.generateTextureLoad.bind(builder);
    builder.generateTextureLoad = (texture, ...args) => {
      const snippet = generateTextureLoad(texture, ...args);
      const depthTexture = texture as DepthTexture;
      return backend.compatibilityMode && depthTexture.isDepthTexture &&
        depthTexture.compareFunction !== null && snippet.endsWith(".x")
        ? snippet.slice(0, -2) : snippet;
    };
    return builder;
  };
  configuredBackends.add(backend);
}
