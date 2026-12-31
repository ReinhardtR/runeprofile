import { Context, Effect, Layer, Option } from "effect";

import { Bucket } from "../platform/bucket.ts";
import { orUndefined } from "../platform/or-undefined.ts";
import type { CardDetails } from "./cards/card-layout.ts";
import { DEFAULT_MODEL, drawCard, drawPortrait } from "./cards/draw.ts";
import type { Card } from "./discord-messages.ts";

/** Images of what players did. */
export class Cards extends Context.Service<
  Cards,
  {
    /** The model the player synced. */
    readonly portraitOf: (username: string) => Effect.Effect<string>;
    /** One at a time, or the Worker runs out of memory. */
    readonly draw: (card: CardDetails) => Effect.Effect<Card>;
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
        Effect.timeout("3 seconds"),
        Effect.orDie,
        orUndefined("Reading a player's model"),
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
