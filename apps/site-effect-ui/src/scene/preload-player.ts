import { Effect, Layer, Schema } from "effect";
import { Command } from "effect/ui";

import { Models } from "../api/models.ts";

/** Downloads a player's model ahead of showing it. */
export class PreloadPlayer extends Command.Service<PreloadPlayer>()(
  "PreloadPlayer",
  { args: { username: Schema.String } },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const models = yield* Models;
      return ({ username }) =>
        Effect.all([models.player(username), models.pet(username)], {
          concurrency: "unbounded",
        }).pipe(
          // Tried again when it is really needed.
          Effect.ignore(),
        );
    }),
  );
}

export const playerModels = PreloadPlayer.layer.pipe(
  Layer.provideMerge(Models.layer),
);
