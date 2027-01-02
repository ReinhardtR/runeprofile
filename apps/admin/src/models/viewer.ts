import {
  Box3,
  Group,
  Mesh,
  NoToneMapping,
  type Object3D,
  PerspectiveCamera,
  Scene,
  Sphere,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import {
  type LoadedModel,
  ModelAnimator,
  disposeModel,
  loadModel,
} from "@runeprofile/model-renderer";
import { parseModel } from "@runeprofile/model-renderer/rasterizer";

import type { ModelFacts } from "./model-facts.ts";
import { refusalOf } from "./refusal.ts";

const GAME_UNITS_PER_UNIT = 128;
const FIELD_OF_VIEW = 45;
const MARGIN = 1.2;
const MAX_FRAME_SECONDS = 0.1;

/** Next to the player, as on a profile. */
const PET_POSITION = [0.7, -0.08, -0.84] as const;

const materialsOf = ({ material }: Mesh) =>
  Array.isArray(material) ? material : [material];

const cardProblemOf = (bytes: Uint8Array) =>
  parseModel(bytes).then(
    () => null,
    (error: unknown) => refusalOf(bytes, error),
  );

const factsOf = (
  bytes: Uint8Array,
  { format, object }: LoadedModel,
  cardProblem: string | null,
): ModelFacts => {
  const meshes = new Array<Mesh>();
  object.traverse((part) => {
    if (part instanceof Mesh) meshes.push(part);
  });
  const materials = new Set(meshes.flatMap(materialsOf));
  const textures = new Set(
    [...materials].flatMap((material) =>
      "map" in material && material.map ? [material.map] : [],
    ),
  );
  const corners = meshes.reduce((sum, { geometry }) => {
    const { count } = geometry.getIndex() ?? geometry.getAttribute("position");
    return sum + count;
  }, 0);
  return {
    format,
    bytes: bytes.length,
    triangles: Math.round(corners / 3),
    meshes: meshes.length,
    materials: materials.size,
    textures: textures.size,
    cardProblem,
  };
};

/** A copy of the bytes, since sorting a shown model rewrites them. */
export const load = (bytes: Uint8Array) =>
  Promise.all([
    loadModel(new Uint8Array(bytes).buffer),
    cardProblemOf(bytes),
  ]).then(([model, cardProblem]) => {
    const facts = factsOf(bytes, model, cardProblem);
    if (facts.triangles > 0) return { object: model.object, facts };
    return parseModel(bytes).then(() => {
      throw new Error("there is nothing in it");
    });
  });

/** From the game's units, where up is Z, to ours. */
const upright = (object: Object3D) => {
  const wrapper = new Group();
  wrapper.rotation.x = -Math.PI / 2;
  wrapper.scale.setScalar(1 / GAME_UNITS_PER_UNIT);
  wrapper.add(object);
  return wrapper;
};

export const createViewer = (
  canvas: HTMLCanvasElement,
  player: Object3D,
  pet: Object3D | null,
) => {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = NoToneMapping;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const turning = new Group();
  turning.add(upright(player));
  if (pet !== null) {
    const beside = upright(pet);
    beside.position.set(...PET_POSITION);
    turning.add(beside);
  }
  const { center, radius } = new Box3()
    .setFromObject(turning)
    .getBoundingSphere(new Sphere());
  const scene = new Scene().add(turning);

  const animator = new ModelAnimator();
  animator.track(player);
  if (pet !== null) animator.track(pet);

  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.05, 100);
  const distance =
    (radius * MARGIN) / Math.sin((FIELD_OF_VIEW * Math.PI) / 360);
  camera.position.set(center.x, center.y, center.z + distance);
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(center);
  controls.enablePan = false;
  controls.minDistance = distance / 4;
  controls.maxDistance = distance * 3;

  const loop = { frame: 0, last: performance.now(), spins: false };
  const tick = (now: number) => {
    loop.frame = requestAnimationFrame(tick);
    const seconds = Math.min((now - loop.last) / 1000, MAX_FRAME_SECONDS);
    loop.last = now;
    if (loop.spins) turning.rotation.y += seconds / 2;
    controls.update();
    scene.updateMatrixWorld();
    animator.update(camera, seconds);
    renderer.render(scene, camera);
  };
  loop.frame = requestAnimationFrame(tick);

  return {
    spin: (spins: boolean) => {
      loop.spins = spins;
    },
    resize: () => {
      const { clientHeight, clientWidth } = canvas;
      if (clientHeight === 0 || clientWidth === 0) return;
      camera.aspect = clientWidth / clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(clientWidth, clientHeight, false);
    },
    dispose: () => {
      cancelAnimationFrame(loop.frame);
      controls.dispose();
      animator.clear();
      disposeModel(player);
      if (pet !== null) disposeModel(pet);
      renderer.dispose();
      // Browsers only allow about 16 of these, and free them late.
      renderer.forceContextLoss();
    },
  };
};
