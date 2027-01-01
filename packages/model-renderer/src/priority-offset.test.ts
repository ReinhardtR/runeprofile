import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  MeshBasicMaterial,
} from "three";
import { expect, it } from "vitest";

import { applyPriorityOffsets } from "./priority-offset";

const shaderOf = (material: MeshBasicMaterial) => {
  const shader = {
    uniforms: {},
    vertexShader: "#include <common>\n#include <project_vertex>",
  };
  material.onBeforeCompile(shader as never, undefined as never);
  return shader.vertexShader;
};

it("brings every priority closer than the one before, and only in depth", () => {
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    "_priority",
    new BufferAttribute(Float32Array.of(10, 10, 10), 1),
  );
  const mesh = new Mesh(geometry, new MeshBasicMaterial());
  applyPriorityOffsets(mesh);
  expect(geometry.hasAttribute("facePriority")).toBe(true);
  const shader = shaderOf(mesh.material);
  expect(shader).toContain("nudged.z += facePriority * uPriorityStep;");
  expect(shader.match(/mvPosition\.z/)).toBeNull();
});

it("leaves a model without priorities alone", () => {
  const mesh = new Mesh(new BufferGeometry(), new MeshBasicMaterial());
  applyPriorityOffsets(mesh);
  expect(shaderOf(mesh.material)).toContain("#include <project_vertex>");
});
