import { Context, Effect, Layer, Option } from "effect";

import { Bucket } from "../platform/bucket.ts";
import type { CardOf } from "./cards/card-layout.ts";
import { DEFAULT_MODEL, drawCard, drawPortrait } from "./cards/draw.ts";
import type { Card } from "./discord-messages.ts";

/** Pictures of what players did. */
export class Cards extends Context.Service<
  Cards,
  {
    /** The model the player synced. */
    readonly portraitOf: (username: string) => Effect.Effect<string>;
    /** One at a time, or the Worker runs out of memory. */
    readonly draw: (card: CardOf) => Effect.Effect<Card>;
  }
>()("runeprofile/Cards") {
  static readonly layer = Layer.effect(
    Cards,
    Effect.gen(function* () {
      const bucket = yield* Bucket;

      const modelOf = Effect.fnUntraced(
        function* (username: string) {
          const file = yield* bucket.get(username.toLowerCase());
          return Option.isNone(file)
            ? undefined
            : new Uint8Array(
                yield* Effect.promise(() => file.value.arrayBuffer()),
              );
        },
        Effect.catchDefect((defect) =>
          Effect.as(
            Effect.logError("Reading a player's model failed", defect),
            undefined,
          ),
        ),
      );

      const portraitOf = Effect.fn("Cards.portraitOf")(function* (
        username: string,
      ) {
        return yield* drawPortrait((yield* modelOf(username)) ?? DEFAULT_MODEL);
      });

      return Cards.of({ portraitOf, draw: drawCard });
    }),
  );
}
