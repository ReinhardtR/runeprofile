import { Effect, Option, Schema, Stream } from "effect";
import { Mount } from "effect/ui";
import { type Html, HtmlMount } from "effect/ui/html";

import { Models } from "../../../api/models.ts";
import { observeSize } from "../../../browser/observe.ts";
import * as Cosmetics from "../../../supporter/cosmetics.ts";

const SceneArgs = Schema.Struct({
  username: Schema.String,
  backdrop: Schema.optional(Cosmetics.Backdrop),
  isAnimating: Schema.Boolean,
});

type SceneArgs = typeof SceneArgs.Type;

const openStage = Effect.fnUntraced(function* (
  canvas: HTMLCanvasElement,
  { backdrop }: SceneArgs,
) {
  const { createStage, disposeModel, loadModel } = yield* Effect.promise(
    () => import("./stage.ts"),
  );
  const stage = yield* Effect.acquireRelease(
    Effect.try(() => createStage(canvas, backdrop)),
    (stage) => Effect.sync(() => stage.dispose()),
  );
  yield* observeSize(canvas, () =>
    stage.resize(canvas.clientWidth, canvas.clientHeight),
  );
  const load = (bytes: ArrayBuffer) =>
    Effect.acquireRelease(
      Effect.tryPromise(() => loadModel(bytes)),
      ({ object }) => Effect.sync(() => disposeModel(object)),
    );
  return { canvas, stage, load };
});

type OpenStage = Effect.Success<ReturnType<typeof openStage>>;

const showPlayer = Effect.fnUntraced(function* (
  { canvas, stage, load }: OpenStage,
  username: string,
) {
  const models = yield* Models;
  const defaultModel = Effect.flatMap(models.fallback, load);
  const { object } = yield* models.player(username).pipe(
    Effect.flatMap(Option.match({ onNone: () => defaultModel, onSome: load })),
    Effect.tapError((error) =>
      Effect.logWarning("Showing the default player model", error),
    ),
    Effect.catch(() => defaultModel),
  );
  stage.showPlayer(object);
  canvas.dataset.loaded = "";
});

const showPet = Effect.fnUntraced(
  function* ({ stage, load }: OpenStage, username: string) {
    const bytes = yield* (yield* Models).pet(username);
    if (Option.isNone(bytes)) return;
    const { object } = yield* load(bytes.value);
    stage.showPet(object);
  },
  Effect.catch((error) => Effect.logWarning("Showing no pet", error)),
);

/** Only turns while it's on screen. */
const turn = (
  { canvas, stage }: OpenStage,
  changes: Stream.Stream<SceneArgs>,
) =>
  changes.pipe(
    Stream.zipLatestWith(
      HtmlMount.onScreen(canvas, {}),
      ({ isAnimating }, isVisible) => isAnimating && isVisible,
    ),
    Stream.changes,
    Stream.runForEach((isTurning) =>
      Effect.sync(() => (isTurning ? stage.play() : stage.pause())),
    ),
  );

const drawScene = Effect.fnUntraced(function* (
  canvas: HTMLCanvasElement,
  args: SceneArgs,
  changes: Stream.Stream<SceneArgs>,
) {
  const opened = yield* openStage(canvas, args);
  yield* Effect.all(
    [
      showPlayer(opened, args.username),
      showPet(opened, args.username),
      turn(opened, changes),
    ],
    { concurrency: "unbounded", discard: true },
  );
});

const DrawScene = Mount.make(
  "DrawScene",
  { args: SceneArgs },
  (canvas: HTMLCanvasElement, args, changes) =>
    drawScene(canvas, args, changes).pipe(
      Effect.catch((error) => Effect.logWarning("Showing no player", error)),
      Effect.andThen(Effect.never),
    ),
);

/** The player's 3D model with their pet, on their backdrop. */
export const PlayerScene = <M>(h: Html.H<M>, options: SceneArgs) =>
  h.canvas
    .key(`${options.username} ${options.backdrop}`)
    .class(
      "absolute inset-0 size-full opacity-0 transition-opacity duration-500 data-loaded:opacity-100",
    )
    .attr("aria-hidden", "true")
    .onMount(DrawScene(options));
