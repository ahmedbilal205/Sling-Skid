/** Shadow passes recursively call renderer.render(). Only present the completed canvas frame. */
export function presentCanvasFrames<Scene, Camera, Renderer extends {
  render: (scene: Scene, camera: Camera) => void;
  getRenderTarget: () => unknown;
}>(renderer: Renderer, present: () => void): Renderer {
  const render = renderer.render.bind(renderer);
  let depth = 0;
  renderer.render = (scene, camera) => {
    const canvasFrame = depth === 0 && renderer.getRenderTarget() == null;
    depth++;
    let completed = false;
    try { render(scene, camera); completed = true; }
    finally { depth--; }
    if (completed && canvasFrame) present();
  };
  return renderer;
}
