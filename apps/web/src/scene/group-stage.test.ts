import { assert, describe, it } from "@effect/vitest";

import { groupView } from "./group-stage.ts";
import { distanceFor } from "./stage.ts";

const PHONE = 358 / 220;
const DESKTOP = 1184 / 400;
const FIVE = 4 * 3 + 2;

describe("five characters next to each other", () => {
  const view = groupView(5);
  const widthAt = (aspect: number) =>
    2 *
    Math.tan((view.fov * Math.PI) / 360) *
    aspect *
    distanceFor(view, aspect);

  it("all fit on a phone", () => {
    assert.isAtLeast(widthAt(PHONE), FIVE);
  });

  it("stand as close as ever where there is the room", () => {
    assert.strictEqual(distanceFor(view, DESKTOP), view.distance);
  });
});
