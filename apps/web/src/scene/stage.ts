import {
  CircleGeometry,
  Euler,
  Group,
  MathUtils,
  NoToneMapping,
  type Object3D,
  PerspectiveCamera,
  Scene,
  type Vector3Tuple,
  WebGLRenderer,
} from "three";

import { ModelAnimator, disposeModel } from "@runeprofile/model-renderer";

import { createDecal } from "./decal.ts";
import { drawShadow } from "./drawings.ts";

const MODEL_ROTATION = new Euler(-1.55, 0, 0.1);
const MODEL_SCALE = 0.028;
/** From above, as in the pictures of players. */
const CAMERA_POLAR_ANGLE = MathUtils.degToRad(90 - 8);

/** Phones report 3, for nine times the pixels and no visible difference. */
const MAX_PIXEL_RATIO = 2;
/** A gentle turntable looks the same at 30, for a fraction of the GPU load. */
const FRAME_MS = 1000 / 30;
/** So the model doesn't jump ahead after being off screen. */
const MAX_FRAME_SECONDS = 0.1;

const createRenderer = (canvas: HTMLCanvasElement) => {
  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    // The default wakes the fast GPU of a laptop that has two, and the switch
    // stutters every other window.
    powerPreference: "low-power",
  });
  renderer.toneMapping = NoToneMapping;
  renderer.setPixelRatio(
    Math.min(Math.max(window.devicePixelRatio, 1), MAX_PIXEL_RATIO),
  );
  return renderer;
};

/** Someone standing on the stage, with a shadow under them. */
export interface Figure {
  /** Both of them. Move this. */
  readonly object: Object3D;
  readonly model: Object3D;
}

interface StageView {
  readonly fov: number;
  readonly distance: number;
  /** How much of the ground has to fit. Farther away when it doesn't. */
  readonly minWidth?: number;
}

/** How wide the view is for each step away. */
const spread = ({ fov }: StageView, aspect: number) =>
  2 * Math.tan((fov * Math.PI) / 360) * aspect;

export const distanceFor = (view: StageView, aspect: number) =>
  Math.max(view.distance, (view.minWidth ?? 0) / spread(view, aspect));

/** Characters on a canvas, drawn when asked to or all the time. */
export const createStage = (
  canvas: HTMLCanvasElement,
  view: StageView,
  update: (time: number) => void = () => undefined,
) => {
  const renderer = createRenderer(canvas);
  const scene = new Scene();
  const camera = new PerspectiveCamera(view.fov, 1, 0.1, 1000);
  const moveTo = (distance: number) => {
    camera.position.setFromSphericalCoords(distance, CAMERA_POLAR_ANGLE, 0);
    camera.lookAt(0, 0, 0);
  };
  moveTo(view.distance);

  const animator = new ModelAnimator();
  const shadow = createDecal(new CircleGeometry(1, 32), drawShadow());
  const figures = new Set<Figure>();
  const loop = { frame: 0, last: 0, time: 0 };

  const draw = (seconds = 0) => {
    loop.time += seconds;
    update(loop.time);
    scene.updateMatrixWorld();
    // After the turning, since it sorts by where the triangles ended up.
    animator.update(camera, seconds);
    renderer.render(scene, camera);
  };

  const tick = (now: number) => {
    loop.frame = requestAnimationFrame(tick);
    const elapsed = now - loop.last;
    // A millisecond of slack, so a 60Hz display lands on every second frame
    // instead of drifting to every third.
    if (elapsed < FRAME_MS - 1) return;
    loop.last = now;
    draw(Math.min(elapsed / 1000, MAX_FRAME_SECONDS));
  };

  const pause = () => cancelAnimationFrame(loop.frame);
  const play = () => {
    pause();
    loop.frame = requestAnimationFrame(tick);
  };

  return {
    canvas,
    scene,
    draw,
    pause,
    play,
    add(model: Object3D, position: Vector3Tuple): Figure {
      model.rotation.copy(MODEL_ROTATION);
      model.scale.setScalar(MODEL_SCALE);
      const blob = shadow.object.clone();
      blob.renderOrder = -1;
      blob.rotation.x = -Math.PI / 2;
      blob.scale.setScalar(1.4);
      blob.position.y = -0.01;
      const object = new Group().add(model, blob);
      object.position.set(...position);
      const figure = { object, model };
      figures.add(figure);
      animator.track(model);
      return figure;
    },
    remove(figure: Figure) {
      if (!figures.delete(figure)) return;
      figure.object.removeFromParent();
      animator.clear();
      figures.forEach(({ model }) => animator.track(model));
      disposeModel(figure.model);
    },
    /** How much of the ground fits, in the units of the scene. */
    get width() {
      return spread(view, camera.aspect) * camera.position.length();
    },
    resize(width: number, height: number) {
      if (!width || !height) return;
      camera.aspect = width / height;
      moveTo(distanceFor(view, camera.aspect));
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      draw();
    },
    dispose() {
      pause();
      animator.clear();
      figures.forEach(({ model }) => disposeModel(model));
      shadow.dispose();
      renderer.dispose();
      // Browsers only allow about 16 of these, and free them late.
      renderer.forceContextLoss();
    },
  };
};
