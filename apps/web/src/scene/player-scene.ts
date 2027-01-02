import { Effect, Fiber, Option, Schema, Stream, SubscriptionRef } from "effect";
import { Component, Mount } from "effect/ui";
import { type Html, HtmlMount } from "effect/ui/html";

import { LoaderIcon } from "@runeprofile/ui/icons";

import { loadCode } from "../browser/load-code.ts";
import { observeSize } from "../browser/observe.ts";
import * as Cosmetics from "../supporter/cosmetics.ts";
import { loadPet, loadPlayer } from "./load-models.ts";
import type { PlayerStage } from "./player-stage.ts";

const SceneArgs = Schema.Struct({
  username: Schema.String,
  backdrop: Schema.optional(Cosmetics.Backdrop),
  isAnimating: Schema.Boolean,
  framing: Schema.Literals(["card", "wide"]),
});
type SceneArgs = typeof SceneArgs.Type;

/** How long the previous player stays up while the next one loads. */
const SWAP_GRACE = "150 millis";

const openStage = Effect.fnUntraced(function* (
  canvas: HTMLCanvasElement,
  { framing }: SceneArgs,
) {
  const { createPlayerStage } = yield* loadCode(
    () => import("./player-stage.ts"),
  );
  const stage = yield* Effect.acquireRelease(
    Effect.try(() => createPlayerStage(canvas, framing)),
    (stage) => Effect.sync(() => stage.dispose()),
  );
  yield* observeSize(canvas, () =>
    stage.resize(canvas.clientWidth, canvas.clientHeight),
  );
  return stage;
});

const showPlayer = Effect.fnUntraced(function* (
  stage: PlayerStage,
  username: string,
) {
  const { canvas } = stage;
  const pet = yield* Effect.forkChild(loadPet(username));
  const clearLater = Effect.sleep(stage.isEmpty ? 0 : SWAP_GRACE).pipe(
    Effect.andThen(
      Effect.sync(() => {
        stage.clear();
        canvas.dataset.loading = "";
      }),
    ),
    Effect.andThen(Effect.never),
  );
  // One that was asked for ahead of time takes over without a gap.
  stage.showPlayer(
    yield* loadPlayer(username).pipe(Effect.raceFirst(clearLater)),
  );
  delete canvas.dataset.loading;
  canvas.dataset.loaded = "";
  return pet;
});

/** The player with their pet, and another one when the name changes. */
const showPlayers = (
  stage: PlayerStage,
  changes: Stream.Stream<SceneArgs>,
  onShown: (username: string) => Effect.Effect<void>,
) =>
  changes.pipe(
    Stream.map(({ username }) => username),
    Stream.changes,
    Stream.switchMap((username) =>
      Stream.fromEffect(
        Effect.gen(function* () {
          const pet = yield* showPlayer(stage, username);
          yield* onShown(username);
          Option.map(yield* Fiber.join(pet), (model) => stage.showPet(model));
        }),
      ),
    ),
    Stream.runDrain,
  );

/** What is under the player, once it is theirs. */
const showFloors = (
  stage: PlayerStage,
  changes: Stream.Stream<SceneArgs>,
  shownName: Stream.Stream<string>,
) =>
  Stream.zipLatest(changes, shownName).pipe(
    Stream.filter(([{ username }, shownName]) => username === shownName),
    Stream.map(([{ backdrop }]) => backdrop),
    Stream.changes,
    Stream.runForEach((backdrop) =>
      Effect.sync(() => stage.showFloor(backdrop)),
    ),
  );

/** Only turns while it's on screen. */
const turn = (stage: PlayerStage, changes: Stream.Stream<SceneArgs>) =>
  changes.pipe(
    Stream.zipLatestWith(
      HtmlMount.onScreen(stage.canvas, {}),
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
  canvas.dataset.loading = "";
  const stage = yield* openStage(canvas, args);
  const shownName = yield* SubscriptionRef.make("");
  yield* Effect.all(
    [
      showPlayers(stage, changes, (username) =>
        SubscriptionRef.set(shownName, username),
      ),
      showFloors(stage, changes, SubscriptionRef.changes(shownName)),
      turn(stage, changes),
    ],
    { concurrency: "unbounded", discard: true },
  );
});

/** Ends when its code can't be loaded. */
export const DrawScene = Mount.make(
  "DrawScene",
  { args: SceneArgs },
  (canvas: HTMLCanvasElement, args, changes) =>
    drawScene(canvas, args, changes).pipe(
      Effect.catchTag("CodeMissing", (error) => Effect.succeed(error)),
      Effect.catchCause((cause) =>
        Effect.logWarning("Showing no player", cause),
      ),
      Effect.flatMap((missing) => {
        delete canvas.dataset.loading;
        return missing ? Effect.void : Effect.never;
      }),
    ),
);

/** The player's 3D model with their pet, on their backdrop. */
export const PlayerScene = <M>(
  h: Html.H<M>,
  args: SceneArgs,
  onCodeMissing?: () => M,
) =>
  h.canvas
    .class(
      "peer absolute inset-0 size-full opacity-0 transition-opacity duration-500 data-loaded:opacity-100",
    )
    .attr("aria-hidden", "true")
    .onMount(
      Mount.map(DrawScene(args), () => onCodeMissing?.() ?? Component.noop),
    );

/** Put it after the scene, which says when to show it. */
export const PlayerSceneLoader = <M>(h: Html.H<M>) =>
  LoaderIcon(h)
    .attr("aria-label", "Loading player")
    .class(
      "absolute inset-0 m-auto hidden size-6 animate-spin text-muted-foreground peer-data-loading:block",
    );
