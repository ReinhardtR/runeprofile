import {
  BufferAttribute,
  CircleGeometry,
  CustomBlending,
  Group,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  SrcAlphaFactor,
} from "three";

import type { Backdrop } from "@runeprofile/runescape";

import {
  BACKDROP_SCENES,
  type CircleDesign,
  type Colors,
} from "./backdrops.ts";
import { createDecal } from "./decal.ts";
import { drawFireGlow, drawFloor, drawHalo } from "./drawings.ts";
import { EMBERS, MOTES, createSparks } from "./sparks.ts";

const RADIUS = 2.6;
/** Just above the ground, under the player's soles. */
const LIFT = 0.01;
/**
 * The camera of a profile is so close that the front of the circle would fall
 * off the card, so there it is drawn as if seen from lower down.
 */
const CLOSE_UP_DEPTH = 0.45;
const LIGHT_SPEED = 0.5;
/** One breath of the glow takes about three seconds. */
const BREATH_SPEED = (Math.PI * 2) / 3;

const createDisc = (drawing: HTMLCanvasElement) => {
  // Blended by hand instead of marked transparent. That way it's drawn before
  // the player, who then covers it even where their feet are lower.
  const disc = createDecal(new CircleGeometry(RADIUS, 48), drawing, {
    blending: CustomBlending,
    blendSrc: SrcAlphaFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: OneFactor,
    blendDstAlpha: OneMinusSrcAlphaFactor,
  });
  disc.map.anisotropy = 8;
  return disc;
};

const createGround = (drawing: HTMLCanvasElement) => {
  const ground = createDisc(drawing);
  ground.object.position.y = LIFT;
  ground.object.rotation.x = -Math.PI / 2;
  ground.object.renderOrder = -1;
  return ground;
};

/**
 * Lets a soft light travel around the circle, at its own steady pace whichever
 * way the circle is turned.
 */
const createLight = (geometry: CircleGeometry) => {
  const position = geometry.getAttribute("position");
  const colors = new BufferAttribute(new Float32Array(position.count * 3), 3);
  geometry.setAttribute("color", colors);
  return (time: number, turn: number, strength: number) => {
    for (let i = 0; i < position.count; i++) {
      const [x, y] = [position.getX(i), position.getY(i)];
      const angle = Math.atan2(y, x) + turn + time * LIGHT_SPEED;
      const isCenter = x === 0 && y === 0;
      const near = isCenter ? 0.2 : (0.5 + Math.cos(angle) / 2) ** 3;
      const light = (0.72 + near * 0.6) * strength;
      colors.setXYZ(i, light, light, light);
    }
    colors.needsUpdate = true;
  };
};

const createCircle = (colors: Colors, design: CircleDesign, depth: number) => {
  const ground = createGround(drawFloor(colors, design));
  ground.material.vertexColors = true;
  const light = createLight(ground.geometry);

  const halo = createDisc(drawHalo(colors, design));
  halo.object.renderOrder = -1.5;
  ground.object.add(halo.object);

  const sparks = createSparks(MOTES, colors);
  const object = new Group();
  object.scale.z = depth;
  object.add(ground.object, sparks.object);

  return {
    object,
    update(time: number, turn: number) {
      const breath = 0.5 + Math.sin(time * BREATH_SPEED) / 2;
      ground.object.rotation.z = turn;
      halo.material.opacity = 0.15 + breath * 0.85;
      light(time, turn, 0.85 + breath * 0.4);
      sparks.update(time);
    },
    dispose() {
      [ground, halo, sparks].forEach((part) => part.dispose());
    },
  };
};

const createFire = (colors: Colors, depth: number) => {
  const ground = createGround(drawFloor(colors));
  ground.object.scale.y = depth;

  const glow = createDecal(new PlaneGeometry(10, 6), drawFireGlow(colors));
  glow.object.position.z = -2.6;
  glow.object.renderOrder = -2;

  const sparks = createSparks(EMBERS, colors);
  const object = new Group();
  object.add(ground.object, glow.object, sparks.object);

  return {
    object,
    update(time: number) {
      glow.material.opacity =
        0.85 + Math.sin(time * 2) * 0.08 + Math.sin(time * 5.3) * 0.07;
      sparks.update(time);
    },
    dispose() {
      [ground, glow, sparks].forEach((part) => part.dispose());
    },
  };
};

/**
 * What a backdrop puts at the player's feet: a rune circle, or the glow of a
 * fire with embers drifting up. Part of the 3D scene, so it's always under the
 * player whatever their size, and the sparks pass in front and behind.
 */
export const createFloor = (
  backdrop: Backdrop,
  options: { readonly isWide: boolean },
) => {
  const scene = BACKDROP_SCENES[backdrop];
  const depth = options.isWide ? 1 : CLOSE_UP_DEPTH;
  return scene.kind === "fire"
    ? createFire(scene.colors, depth)
    : createCircle(scene.colors, scene.design, depth);
};
export type Floor = ReturnType<typeof createFloor>;
