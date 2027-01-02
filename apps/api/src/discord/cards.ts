import { Cache, Context, Effect, Layer, Option } from "effect";

import { Bucket } from "../platform/bucket.ts";
import { orUndefined } from "../platform/or-undefined.ts";
import type { CardDetails, Portrait } from "./cards/card-layout.ts";
import { DEFAULT_MODEL, drawCard, drawPortrait } from "./cards/draw.ts";
import type { Card } from "./discord-messages.ts";

/** Images of what players did. */
export class Cards extends Context.Service<
  Cards,
  {
    /** The model the player synced, drawn once for each height. */
    readonly portraitOf: (username: string) => Effect.Effect<Portrait>;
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
        const model = (yield* modelOf(username)) ?? DEFAULT_MODEL;
        const portraits = yield* Cache.make({
          capacity: Infinity,
          lookup: (height: number) => drawPortrait(model, height),
        });
        return (height: number) => Cache.get(portraits, height);
      });

      return Cards.of({ portraitOf, draw: drawCard });
    }),
  );
}
