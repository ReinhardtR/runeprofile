import {
  type BufferGeometry,
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  type MeshBasicMaterialParameters,
  SRGBColorSpace,
} from "three";

/** A drawing laid over the scene. It never hides what's drawn after it. */
export const createDecal = <G extends BufferGeometry>(
  geometry: G,
  drawing: HTMLCanvasElement,
  look: MeshBasicMaterialParameters = { transparent: true },
) => {
  const map = new CanvasTexture(drawing);
  map.colorSpace = SRGBColorSpace;
  const material = new MeshBasicMaterial({ map, depthWrite: false, ...look });
  return {
    object: new Mesh(geometry, material),
    geometry,
    material,
    map,
    dispose() {
      map.dispose();
      material.dispose();
      geometry.dispose();
    },
  };
};
