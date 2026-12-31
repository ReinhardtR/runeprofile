import {
  Color,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
} from "three";

import { Dice } from "../../../supporter/dice.ts";
import type { Colors } from "./backdrops.ts";

type Range = readonly [min: number, max: number];

type Swarm = {
  readonly count: number;
  readonly radius: Range;
  readonly life: Range;
  readonly size: Range;
  readonly height: Range;
  readonly from: number;
  readonly sway: number;
};

/** Embers that drift up past the player, in front of them and behind. */
export const EMBERS: Swarm = {
  count: 60,
  radius: [0.4, 2.6],
  life: [4, 9],
  size: [0.04, 0.1],
  height: [3, 6.5],
  // From below the edge of the card.
  from: -1.2,
  sway: 0.45,
};

/** A few motes that lift off a circle. */
export const MOTES: Swarm = {
  count: 40,
  radius: [1.2, 2.5],
  life: [4, 8],
  size: [0.04, 0.08],
  height: [2, 5.2],
  from: 0,
  sway: 0.12,
};

const scatter = (swarm: Swarm) => {
  const dice = new Dice(swarm.count);
  return Array.from({ length: swarm.count }, () => {
    const angle = dice.between(0, Math.PI * 2);
    const radius = dice.between(...swarm.radius);
    return {
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      life: dice.between(...swarm.life),
      offset: dice.next(),
      size: dice.between(...swarm.size),
      height: dice.between(...swarm.height),
    };
  });
};

export const createSparks = (swarm: Swarm, colors: Colors) => {
  const particles = scatter(swarm);
  const geometry = new PlaneGeometry(1, 1);
  const material = new MeshBasicMaterial();
  const mesh = new InstancedMesh(geometry, material, swarm.count);
  mesh.frustumCulled = false;

  const [hot, warm, cold] = [
    new Color(colors[0]),
    new Color(colors[1]),
    new Color(colors[2]),
  ];
  const matrix = new Matrix4();
  const color = new Color();

  return {
    object: mesh,
    update(time: number) {
      particles.forEach((particle, index) => {
        const age = (time / particle.life + particle.offset) % 1;
        const drift =
          Math.sin(time * 1.7 + particle.offset * 40) * swarm.sway * age;
        // Shrinks away instead of fading, which keeps the sparks solid pixels.
        const size = particle.size * Math.min(1, age * 8) * (1 - age) ** 0.7;
        matrix
          .makeScale(size, size, 1)
          .setPosition(
            particle.x + drift,
            swarm.from + age * particle.height + size / 2,
            particle.z,
          );
        mesh.setMatrixAt(index, matrix);
        color
          .copy(hot)
          .lerp(warm, Math.min(1, age * 2.5))
          .lerp(cold, Math.max(0, age * 1.6 - 0.6));
        mesh.setColorAt(index, color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
};
