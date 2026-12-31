import { Effect, Queue, Schema, Stream } from "effect";
import { Mount } from "effect/ui";

import { ModelFacts } from "./model-facts.ts";
import { refusalOf } from "./refusal.ts";

export const Shown = Schema.Struct({
  player: Schema.NullOr(ModelFacts),
  pet: Schema.NullOr(ModelFacts),
  /** Why something isn't shown, in words. */
  refusals: Schema.Array(Schema.String),
});
export type Shown = typeof Shown.Type;

const open = Effect.fnUntraced(function* (
  whose: string,
  bytes: Uint8Array | null,
) {
  if (bytes === null) return { model: null, refusals: [] };
  const { load } = yield* Effect.promise(() => import("./viewer.ts"));
  return yield* Effect.tryPromise({
    try: () => load(bytes),
    catch: (error) => `${whose} was refused. ${refusalOf(bytes, error)}`,
  }).pipe(
    Effect.match({
      onSuccess: (model) => ({ model, refusals: [] }),
      onFailure: (refusal) => ({ model: null, refusals: [refusal] }),
    }),
  );
});

/** Other models need another canvas. */
export const ShowModel = Mount.makeStream(
  "ShowModel",
  {
    args: {
      player: Schema.Uint8Array,
      pet: Schema.NullOr(Schema.Uint8Array),
      spins: Schema.Boolean,
    },
  },
  (canvas: HTMLCanvasElement, { pet, player, spins }, changes) =>
    Stream.callback<Shown>(
      Effect.fnUntraced(function* (queue) {
        const [first, second] = yield* Effect.all([
          open("The player's model", player),
          open("The pet's model", pet),
        ]);
        Queue.offerUnsafe(queue, {
          player: first.model?.facts ?? null,
          pet: second.model?.facts ?? null,
          refusals: [...first.refusals, ...second.refusals],
        });
        const { model } = first;
        if (model === null) return;
        const { createViewer } = yield* Effect.promise(
          () => import("./viewer.ts"),
        );
        const viewer = yield* Effect.acquireRelease(
          Effect.sync(() =>
            createViewer(canvas, model.object, second.model?.object ?? null),
          ),
          ({ dispose }) => Effect.sync(dispose),
        );
        viewer.spin(spins);
        yield* Effect.acquireRelease(
          Effect.sync(() => {
            const observer = new ResizeObserver(viewer.resize);
            observer.observe(canvas);
            return observer;
          }),
          (observer) => Effect.sync(() => observer.disconnect()),
        );
        yield* Stream.runForEach(changes, ({ spins }) =>
          Effect.sync(() => viewer.spin(spins)),
        ).pipe(Effect.forkScoped);
      }),
    ),
);
