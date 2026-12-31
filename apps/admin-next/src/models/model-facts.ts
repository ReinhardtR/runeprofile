import { Schema } from "effect";

export const ModelFacts = Schema.Struct({
  format: Schema.Literals(["glb", "ply"]),
  bytes: Schema.Finite,
  triangles: Schema.Finite,
  meshes: Schema.Finite,
  materials: Schema.Finite,
  textures: Schema.Finite,
  /** Why the cards on Discord can't show it. Null when they can. */
  cardProblem: Schema.NullOr(Schema.String),
});
export interface ModelFacts extends Schema.Schema.Type<typeof ModelFacts> {}
