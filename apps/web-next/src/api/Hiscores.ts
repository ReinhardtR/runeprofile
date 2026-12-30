import { Schema } from "effect";

export const Hiscores = Schema.Struct({
  skills: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      rank: Schema.Number,
      level: Schema.Number,
      xp: Schema.Number,
    }),
  ),
  activities: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      rank: Schema.Number,
      score: Schema.Number,
    }),
  ),
});
export interface Hiscores extends Schema.Schema.Type<typeof Hiscores> {}
