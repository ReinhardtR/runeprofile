import { Effect, Schema } from "effect";

/** For a webhook that didn't come from who it says. */
export class InvalidSignature extends Schema.TaggedError<InvalidSignature>()(
  "InvalidSignature",
  {
    message: Schema.String.pipe(
      Schema.withConstructorDefault(Effect.succeed("Invalid signature.")),
    ),
  },
  { httpApiStatus: 401 },
) {}
