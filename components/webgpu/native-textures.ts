import type { WebGPURenderer } from 'three/webgpu';

type ImageSource = { width: number; height: number };
type TextureSize = { size: { width: number; height: number } };
type CopyImage = (image: ImageSource, texture: GPUTexture, descriptor: TextureSize,
  depth: number, flipY: boolean, premultiplyAlpha: boolean, mipLevel?: number) => void;
type NativeTextureBackend = {
  device: GPUDevice;
  textureUtils: { _copyImageToTexture: CopyImage };
};
const configured = new WeakSet<object>();

/** RN-WGPU 0.4.2 tests optional<bool> presence, so explicit false also flips.
 * Omitting the false option preserves WebGPU's default without editing UVs or images.
 * This is valid on newer bridges too. Install before the first texture upload. */
export function configureNativeTextureUploads(renderer: Pick<WebGPURenderer, 'backend'>, platform: string) {
  if (!['android', 'ios'].includes(platform) || configured.has(renderer.backend)) return;
  const backend = renderer.backend as unknown as NativeTextureBackend;
  const utils = backend.textureUtils;
  const copy = utils._copyImageToTexture.bind(utils);
  utils._copyImageToTexture = (image, texture, descriptor, depth, flipY, premultiplyAlpha, mipLevel = 0) => {
    if (flipY) return copy(image, texture, descriptor, depth, flipY, premultiplyAlpha, mipLevel);
    // Match Three's upload dimensions/destination; only omit the optional false flag.
    backend.device.queue.copyExternalImageToTexture(
      { source: image as ImageBitmap },
      { texture, mipLevel, origin: { x: 0, y: 0, z: depth }, premultipliedAlpha: premultiplyAlpha },
      { width: mipLevel > 0 ? image.width : descriptor.size.width,
        height: mipLevel > 0 ? image.height : descriptor.size.height, depthOrArrayLayers: 1 },
    );
  };
  configured.add(backend);
}
