import { BufferGeometry, Material, Mesh, Object3D } from "three";

/**
 * Nudges higher priority faces towards the camera, in view space.
 *
 * The game paints faces in face-render-priority order rather than depth testing
 * them, so an overlay can sit *inside* the thing it decorates and still be drawn
 * over it - a necklace embedded a couple of units in a chestplate is the case
 * this exists for. A depth buffer hides it; the game shows it in full.
 *
 * Reproducing the ordering exactly means painting the whole model in priority
 * strata with depth writes disabled, which is what the client does. This is the
 * cheaper approximation the client itself relies on everywhere else: its face
 * bias adds a small offset to the projected depth, pulling a face forward by a
 * bounded amount rather than letting it win outright. Only the depth moves: a
 * face that came closer would also be drawn larger.
 *
 * Three earlier attempts got this wrong in ways worth recording.
 *
 * Polygon offset works in depth *buffer* units, which are non-linear and depend
 * on the frustum, so a constant there means an unpredictable distance. View
 * space is world units, so the step below is a distance.
 *
 * Ordering strictly by priority with no depth test drew a weapon through the
 * character. Priority only outranks depth *between* strata; within one, faces
 * are still drawn far to near. Nudging keeps the depth test, so that ordering
 * survives.
 *
 * Applying the nudge per material reached opaque geometry only, because
 * translucent faces are deliberately merged into one mesh and so cannot carry a
 * per material priority. Opaque geometry crept forward relative to translucent
 * geometry that had not moved, and an arm appeared through a crystal shield.
 * Hence per vertex: the exporter writes priority as a vertex attribute, so it
 * splits nothing and reaches everything.
 */

/**
 * How far each step of priority pulls a face forward, in world units. At the
 * 0.028 the site draws a player at, that is about 0.84 of a game unit, so at
 * most 9 for the highest priority, 11.
 *
 * Tuned by eye against a necklace worn under a chestplate, and headgear, which
 * has the highest priorities, over the head. The overlap being bridged is a few
 * game units, while separated geometry - a cape against a torso - is 15 or more
 * and must never be reordered.
 */
const PRIORITY_STEP = 3 / 128;

/** What GLTFLoader names the exporter's _PRIORITY attribute. */
const LOADED_ATTRIBUTE = "_priority";

/** Renamed on load, because a leading underscore is reserved in GLSL. */
const SHADER_ATTRIBUTE = "facePriority";

/**
 * Wires the nudge into every mesh carrying priorities. A model without them is
 * left alone and renders exactly as it did before.
 */
export function applyPriorityOffsets(root: Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof Mesh)) {
      return;
    }
    if (!renameAttribute(object.geometry)) {
      return;
    }
    for (const material of Array.isArray(object.material)
      ? object.material
      : [object.material]) {
      patch(material);
    }
  });
}

function renameAttribute(geometry: BufferGeometry): boolean {
  const loaded = geometry.getAttribute(LOADED_ATTRIBUTE);
  if (!loaded) {
    return geometry.getAttribute(SHADER_ATTRIBUTE) !== undefined;
  }
  geometry.setAttribute(SHADER_ATTRIBUTE, loaded);
  geometry.deleteAttribute(LOADED_ATTRIBUTE);
  return true;
}

function patch(material: Material): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPriorityStep = { value: PRIORITY_STEP };

    // The shader source here is still unresolved, so the projection line only
    // exists as an #include. Replacing the literal line silently matches
    // nothing and the offset never reaches the GPU - expand the chunk instead.
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        [
          "#include <common>",
          `attribute float ${SHADER_ATTRIBUTE};`,
          "uniform float uPriorityStep;",
        ].join("\n"),
      )
      .replace(
        "#include <project_vertex>",
        [
          "vec4 mvPosition = vec4( transformed, 1.0 );",
          "#ifdef USE_BATCHING",
          "  mvPosition = batchingMatrix * mvPosition;",
          "#endif",
          "#ifdef USE_INSTANCING",
          "  mvPosition = instanceMatrix * mvPosition;",
          "#endif",
          "mvPosition = modelViewMatrix * mvPosition;",
          "gl_Position = projectionMatrix * mvPosition;",
          // View space looks down -Z, so adding moves towards the camera.
          "vec4 nudged = mvPosition;",
          `nudged.z += ${SHADER_ATTRIBUTE} * uPriorityStep;`,
          "nudged = projectionMatrix * nudged;",
          "gl_Position.z = nudged.z / nudged.w * gl_Position.w;",
        ].join("\n"),
      );
  };

  // Three keys its program cache on the shader source, which onBeforeCompile
  // has already changed. Without this, materials would reuse whichever compiled
  // first and the attribute would go unread.
  material.customProgramCacheKey = () => "priority-offset";
  material.needsUpdate = true;
}
