import { Schema } from "effect";

export const Hiscores = Schema.Struct({
  skills: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      rank: Schema.Finite,
      level: Schema.Finite,
      xp: Schema.Finite,
    }),
  ),
  activities: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      rank: Schema.Finite,
      score: Schema.Finite,
    }),
  ),
});
export interface Hiscores extends Schema.Schema.Type<typeof Hiscores> {}
