import { Group, type Object3D, type Vector3Tuple } from "three";

import type { Backdrop } from "@runeprofile/runescape/cosmetics";

import { type Floor, createFloor } from "./floor.ts";
import { type Figure, createStage } from "./stage.ts";

/**
 * "wide" boxes have the pet beside the player on the same ground, instead of
 * behind them, and all of a backdrop fits.
 */
export type Framing = "card" | "wide";

const VIEWS = {
  card: { fov: 75, distance: 5 },
  // Far away and zoomed in, so what is off to the side doesn't look stretched.
  wide: { fov: 31, distance: 14.4 },
};
const GROUND = -3;
/** Starts late, so the first frame already has sparks in the air. */
const FLOOR_HEAD_START = 20;

const placePlayer = (framing: Framing, width: number) =>
  // Off to the side where the text would be on top of the player.
  framing === "wide" && width < 16.5 ? width * 0.11 : 0;

const placePet = (
  framing: Framing,
  width: number,
  playerX: number,
): Vector3Tuple => {
  if (framing === "card") return [2.5, -3.3, -3];
  // Clear of the circle, or else as far as it fits and a step forward, so the
  // player doesn't hide it.
  const x = Math.min(3.5, width / 2 - playerX - 1);
  return [Math.max(1.5, x), GROUND, x < 2.7 ? 1 : -1];
};

/** A player on their floor with their pet, turning from side to side. */
export const createPlayerStage = (
  canvas: HTMLCanvasElement,
  framing: Framing,
) => {
  const shown: { player?: Figure; pet?: Figure; floor?: Floor } = {};
  const stage = createStage(canvas, VIEWS[framing], (time) => {
    const turn = Math.sin(time);
    if (shown.player) shown.player.model.rotation.z = turn;
    if (shown.pet) shown.pet.model.rotation.z = turn / 1.5;
    shown.floor?.update(FLOOR_HEAD_START + time, turn);
  });
  const everyone = new Group();
  stage.scene.add(everyone);

  const place = () => {
    const x = placePlayer(framing, stage.width);
    everyone.position.x = x;
    shown.pet?.object.position.set(...placePet(framing, stage.width, x));
  };

  const removePet = () => {
    if (shown.pet) stage.remove(shown.pet);
    delete shown.pet;
  };
  const removeFloor = () => {
    shown.floor?.object.removeFromParent();
    shown.floor?.dispose();
    delete shown.floor;
  };
  const clear = () => {
    if (shown.player) stage.remove(shown.player);
    delete shown.player;
    removePet();
    removeFloor();
    stage.draw();
  };

  return {
    canvas,
    play: stage.play,
    pause: stage.pause,
    clear,
    get isEmpty() {
      return !shown.player;
    },
    showPlayer(model: Object3D) {
      if (shown.player) stage.remove(shown.player);
      removePet();
      shown.player = stage.add(model, [0, GROUND, 0]);
      everyone.add(shown.player.object);
      stage.draw();
    },
    showPet(model: Object3D) {
      removePet();
      shown.pet = stage.add(model, [0, GROUND, 0]);
      everyone.add(shown.pet.object);
      place();
      stage.draw();
    },
    showFloor(backdrop: Backdrop | undefined) {
      removeFloor();
      if (backdrop) {
        shown.floor = createFloor(backdrop, { isWide: framing === "wide" });
        shown.floor.object.position.y = GROUND;
        everyone.add(shown.floor.object);
      }
      stage.draw();
    },
    resize(width: number, height: number) {
      stage.resize(width, height);
      place();
      stage.draw();
    },
    dispose() {
      removeFloor();
      stage.dispose();
    },
  };
};
export type PlayerStage = ReturnType<typeof createPlayerStage>;
