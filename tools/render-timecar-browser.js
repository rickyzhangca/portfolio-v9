import {
  Color,
  LinearSRGBColorSpace,
  MeshBasicMaterial,
  MeshNormalMaterial,
  NoColorSpace,
  NoToneMapping,
  SRGBColorSpace,
  WebGLRenderTarget,
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { encodeTimecarPasses } from "./render-timecar-images.js";
import { createTimecarScene, SIZE } from "./render-timecar-scene.js";

const { camera, model, renderer, scene, size } = await createTimecarScene();

const makeTarget = () =>
  new WebGLRenderTarget(SIZE, SIZE, {
    colorSpace: SRGBColorSpace,
    samples: 8,
  });
const readPixels = (target) => {
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);
  return pixels;
};
const renderPasses = (passes) => {
  const composer = new EffectComposer(renderer, makeTarget());
  composer.setPixelRatio(1);
  composer.setSize(SIZE, SIZE);
  for (const pass of passes) {
    composer.addPass(pass);
  }
  composer.renderToScreen = false;
  composer.render();
  return readPixels(composer.readBuffer);
};
const scenePass = () => {
  const pass = new RenderPass(scene, camera);
  pass.clearAlpha = 0;
  return pass;
};

// Coverage from a plain pass; colour from an occluded pass, whose
// edges are blended with black and are scaled back up by coverage.
const plain = renderPasses([scenePass(), new OutputPass()]);
const occlusion = new GTAOPass(scene, camera, SIZE, SIZE);
occlusion.updateGtaoMaterial({
  distanceFallOff: 1,
  radius: size.x * 0.03,
  samples: 16,
  scale: 1,
  thickness: size.x * 0.03,
});
const photo = renderPasses([scenePass(), occlusion, new OutputPass()]);

// The lamp's maps, from the same camera, untoned.
const originals = new Map();
model.traverse((object) => {
  if (object.isMesh) {
    originals.set(object, object.material);
  }
});
const override = (build) =>
  model.traverse((object) => {
    if (object.isMesh) {
      object.material = build(originals.get(object));
    }
  });
const renderData = () => {
  const target = makeTarget();
  target.texture.colorSpace = NoColorSpace;
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  return readPixels(target);
};
renderer.toneMapping = NoToneMapping;
renderer.outputColorSpace = LinearSRGBColorSpace;
scene.environment = null;
override(
  (material) =>
    new MeshNormalMaterial({
      normalMap: material.normalMap ?? null,
      side: material.side,
    })
);
const normals = renderData();
override((material) => {
  const glass = material.transparent && !material.map && material.opacity < 0.6;
  return new MeshBasicMaterial({
    color: new Color(
      glass ? 0 : material.metalness,
      glass ? 0.06 : material.roughness,
      glass ? 1 : 0
    ),
    side: material.side,
  });
});
const surface = renderData();

window.__out = encodeTimecarPasses({ camera, normals, photo, plain, surface });
window.__done = true;
