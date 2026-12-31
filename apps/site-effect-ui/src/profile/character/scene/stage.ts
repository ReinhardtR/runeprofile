import {
  CircleGeometry,
  Euler,
  Group,
  NoToneMapping,
  type Object3D,
  PerspectiveCamera,
  Scene,
  type Vector3Tuple,
  WebGLRenderer,
} from "three";

import { ModelAnimator } from "@runeprofile/model-renderer";
import type { Backdrop } from "@runeprofile/runescape";

import { createDecal } from "./decal.ts";
import { drawShadow } from "./drawings.ts";
import { createFloor } from "./floor.ts";

export { disposeModel, loadModel } from "@runeprofile/model-renderer";

const MODEL_ROTATION = new Euler(-1.55, 0, 0.1);
const MODEL_SCALE = 0.028;
const PLAYER_POSITION: Vector3Tuple = [0, -3, 0];
const PET_POSITION: Vector3Tuple = [2.5, -3.3, -3];

/** Phones report 3, for nine times the pixels and no visible difference. */
const MAX_PIXEL_RATIO = 2;
/** A gentle turntable looks the same at 30, for a fraction of the GPU load. */
const FRAME_MS = 1000 / 30;
/** So the model doesn't jump ahead after being off screen. */
const MAX_FRAME_SECONDS = 0.1;
/** Starts late, so the first frame already has sparks in the air. */
const FLOOR_HEAD_START = 20;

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

/** The player on their floor with their pet, drawn on a canvas. */
export const createStage = (
  canvas: HTMLCanvasElement,
  backdrop: Backdrop | undefined,
) => {
  const renderer = createRenderer(canvas);
  const scene = new Scene();
  const camera = new PerspectiveCamera(75, 1, 0.1, 1000);
  camera.position.z = 5;

  const animator = new ModelAnimator();
  const shadow = createDecal(new CircleGeometry(1, 32), drawShadow());
  const floor = backdrop && createFloor(backdrop);
  const loop = { frame: 0, last: 0, time: 0 };
  const turning: Array<{ model: Object3D; speed: number }> = [];

  const draw = (seconds: number) => {
    loop.time += seconds;
    const turn = Math.sin(loop.time);
    turning.forEach(({ model, speed }) => {
      model.rotation.z = turn * speed;
    });
    floor?.update(FLOOR_HEAD_START + loop.time, turn);
    scene.updateMatrixWorld();
    // After the turning, since it sorts by where the triangles ended up.
    animator.update(camera, seconds);
    renderer.render(scene, camera);
  };

  const place = (model: Object3D, position: Vector3Tuple, speed: number) => {
    model.position.set(...position);
    model.rotation.copy(MODEL_ROTATION);
    model.scale.setScalar(MODEL_SCALE);

    const blob = shadow.object.clone();
    blob.renderOrder = -1;
    blob.rotation.x = -Math.PI / 2;
    blob.scale.setScalar(1.4);
    blob.position.set(...position);
    blob.position.y -= 0.01;

    scene.add(new Group().add(model, blob));
    animator.track(model);
    turning.push({ model, speed });
    draw(0);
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

  return {
    showPlayer(model: Object3D) {
      if (floor) {
        floor.object.position.set(...PLAYER_POSITION);
        scene.add(floor.object);
      }
      place(model, PLAYER_POSITION, 1);
    },
    showPet(model: Object3D) {
      place(model, PET_POSITION, 1 / 1.5);
    },
    resize(width: number, height: number) {
      if (!width || !height) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      draw(0);
    },
    play() {
      cancelAnimationFrame(loop.frame);
      loop.frame = requestAnimationFrame(tick);
    },
    pause() {
      cancelAnimationFrame(loop.frame);
    },
    dispose() {
      cancelAnimationFrame(loop.frame);
      animator.clear();
      floor?.dispose();
      shadow.dispose();
      renderer.dispose();
      // Browsers only allow about 16 of these, and free them late.
      renderer.forceContextLoss();
    },
  };
};
