import type { Object3D } from "three";

import { createStage } from "./stage.ts";

const SPACE = 3;

/** Characters next to each other. They stand still, but their capes don't. */
export const createGroupStage = (
  canvas: HTMLCanvasElement,
  models: ReadonlyArray<Object3D>,
) => {
  const stage = createStage(canvas, { fov: 75, distance: 5 });
  models.forEach((model, index) => {
    const x = (index - (models.length - 1) / 2) * SPACE;
    stage.scene.add(stage.add(model, [x, -3, 0]).object);
  });
  return stage;
};
