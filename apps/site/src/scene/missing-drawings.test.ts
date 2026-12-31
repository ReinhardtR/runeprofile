import { expect, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { type Factory, run } from "effect/ui/Mount";
import { vi } from "vitest";

import { Models } from "../api/models.ts";
import { DrawFrame } from "../components/panel-frame.ts";
import { DrawGroup } from "../group/group-scene.ts";
import { DrawPortrait } from "./player-portrait.ts";
import { DrawScene } from "./player-scene.ts";

const gone = vi.hoisted(() => () => {
  throw new Error("Failed to fetch dynamically imported module");
});
vi.mock("./player-stage.ts", gone);
vi.mock("./group-stage.ts", gone);
vi.mock("../supporter/panel-frames/draw.ts", gone);
vi.mock("@runeprofile/model-renderer", gone);
vi.mock("@runeprofile/model-renderer/rasterizer", gone);

const NoModels = Layer.succeed(Models, {
  player: () => Effect.succeedNone,
  pet: () => Effect.succeedNone,
  fallback: Effect.succeed(new ArrayBuffer()),
});

const draw = <Args, A, R>(
  mount: Factory<Args, A, HTMLCanvasElement, R>,
  args: NoInfer<Args>,
) =>
  run(mount, {
    node: { dataset: {}, parentElement: {} } as HTMLCanvasElement,
    args,
    send: () => Effect.void,
  }).pipe(Effect.scoped, Effect.timeoutOption("200 millis"));

/** A drawing that fails takes the part of the page it is in along. */
const outlives = <Args, A, R>(
  mount: Factory<Args, A, HTMLCanvasElement, R>,
  args: NoInfer<Args>,
) =>
  Effect.gen(function* () {
    const end = yield* draw(mount, args);
    expect(Option.isNone(end)).toBe(true);
  }).pipe(Effect.provide(NoModels));

it.live("a page outlives a player whose code is gone", () =>
  outlives(DrawScene, {
    username: "Example",
    isAnimating: true,
    framing: "card",
  }),
);

it.live("a page outlives a portrait whose code is gone", () =>
  outlives(DrawPortrait, { username: "Example", yaw: 3.14 }),
);

it.live("a page outlives a frame whose code is gone", () =>
  outlives(DrawFrame, { theme: "default" as never, seed: "seed" }),
);

it.live("a group whose code is gone ends, so the page can say so", () =>
  Effect.gen(function* () {
    const end = yield* draw(DrawGroup, { usernames: ["Example"] });
    expect(Option.isSome(end)).toBe(true);
  }).pipe(Effect.provide(NoModels)),
);
