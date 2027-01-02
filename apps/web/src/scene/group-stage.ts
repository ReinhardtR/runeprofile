import type { Object3D } from "three";

import { createStage } from "./stage.ts";

const SPACE = 3;
/** With their arms, and somewhat closer than the ground they stand on. */
const ONE = 3.8;

export const groupView = (members: number) => ({
  fov: 75,
  // Far enough for what they hold up, which is closer to a camera from above.
  distance: 5.35,
  minWidth: (members - 1) * SPACE + ONE,
});

/** Characters next to each other. They stand still, but their capes don't. */
export const createGroupStage = (
  canvas: HTMLCanvasElement,
  models: ReadonlyArray<Object3D>,
) => {
  const stage = createStage(canvas, groupView(models.length));
  models.forEach((model, index) => {
    const x = (index - (models.length - 1) / 2) * SPACE;
    stage.scene.add(stage.add(model, [x, -3, 0]).object);
  });
  return stage;
};
