import {
  ACESFilmicToneMapping,
  BackSide,
  Box3,
  BoxGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const BODY = "TimeBTTF_TimeMachine1_1985Paint_Material1";
/** Render size, square, before cropping to the car; supersampled. */
export const SIZE = 2000;
/**
 * Degrees off straight down, towards the screen's bottom, through an
 * orthographic camera: no perspective, so edges stay parallel like the
 * rest of the desk. Stretching the frame into the keyboard's oblique
 * view (1 / cos TILT) made the car look like a van.
 */
const TILT = 26;

export const createTimecarScene = async () => {
  const gltf = await new GLTFLoader().loadAsync("model/scene.gltf");
  const model = gltf.scene;
  // Nose to the screen's left: the model's nose is +Z.
  model.rotation.y = -Math.PI / 2;
  model.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(model);
  const size = bounds.getSize(new Vector3());
  model.position.sub(bounds.getCenter(new Vector3()));
  // Wheels on y = 0.
  model.position.y += size.y / 2;
  const scene = new Scene();
  scene.add(new Group().add(model));
  // Stainless steel: the export left the body a grey, half-metal paint.
  model.traverse((object) => {
    if (!object.isMesh) {
      return;
    }
    for (const material of [object.material].flat()) {
      if (material.name === BODY) {
        material.metalness = 1;
        material.roughness = 0.36;
      }
    }
  });

  const renderer = new WebGLRenderer({
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE);
  renderer.setClearColor(0, 0);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.5;
  renderer.outputColorSpace = SRGBColorSpace;

  // A studio: grey walls, a darker floor the sills reflect, one softbox
  // high and far towards the screen's top, a strip towards its bottom
  // and two narrow side lights. No direct light: it blew the roof white.
  const studio = new Scene();
  studio.add(
    new Mesh(
      new BoxGeometry(10, 10, 10),
      new MeshBasicMaterial({
        color: new Color().setScalar(0.3),
        side: BackSide,
      })
    )
  );
  const floor = new Mesh(
    new PlaneGeometry(10, 10),
    new MeshBasicMaterial({
      color: new Color().setScalar(0.12),
      side: DoubleSide,
    })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.5;
  studio.add(floor);
  const addLight = (panelWidth, panelHeight, position, brightness) => {
    const panel = new Mesh(
      new PlaneGeometry(panelWidth, panelHeight),
      new MeshBasicMaterial({
        color: new Color(brightness, brightness * 0.98, brightness * 0.95),
        side: DoubleSide,
      })
    );
    panel.position.set(...position);
    panel.lookAt(0, 0, 0);
    studio.add(panel);
  };
  addLight(3, 2.2, [-1, 4.5, -3.5], 1.4);
  addLight(5, 0.35, [0, 2.2, 3.6], 2.5);
  addLight(0.4, 4, [-4.5, 2.5, 0], 1);
  addLight(0.4, 4, [4.5, 2.5, 0], 1);
  scene.environment = new PMREMGenerator(renderer).fromScene(
    studio,
    0.02
  ).texture;

  const tilt = (TILT * Math.PI) / 180;
  const radius = (size.length() / 2) * 1.02;
  const distance = radius * 3;
  const camera = new OrthographicCamera(
    -radius,
    radius,
    radius,
    -radius,
    distance / 50,
    distance * 2
  );
  camera.position.set(
    0,
    distance * Math.cos(tilt) + size.y / 2,
    distance * Math.sin(tilt)
  );
  camera.up.set(0, 0, -1);
  camera.lookAt(0, size.y / 2, 0);
  camera.updateMatrixWorld(true);
  return { camera, model, renderer, scene, size };
};
