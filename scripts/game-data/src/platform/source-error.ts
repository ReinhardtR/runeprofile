import { Effect, Schema } from "effect";

/** Something we read from is down, or gave what we can't use. */
export class SourceError extends Schema.TaggedError<SourceError>()(
  "SourceError",
  {
    source: Schema.String,
    problem: Schema.String,
    cause: Schema.optionalKey(Schema.Defect()),
  },
) {
  override get message() {
    return `${this.source}: ${this.problem}`;
  }
}

export const asSourceError =
  (source: string) =>
  <A, E extends Error, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.mapError(
      effect,
      (cause) => new SourceError({ source, problem: cause.message, cause }),
    );
