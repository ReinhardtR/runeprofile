import { Effect, Exit } from "effect";
import type * as Testing from "effect/ui/html/testing";
import { type Locator, TestHost } from "effect/ui/testing";
import { vi } from "vitest";

import { problemsIn } from "./problems.ts";
import { misfits, shortTimeline } from "./timeline.ts";

/** What someone does, or what they wait for. The view can be another after it. */
const STEPS =
  "blur change childEmit click drop fail fire fireElement focus given keydown loadFailed loaded loadedMore mounted next press props resolve send shared submit type".split(
    " ",
  );

type Step = (...args: ReadonlyArray<unknown>) => unknown;

type AnyPlay = Effect.Success<ReturnType<typeof Testing.HtmlPlay.fromCase>>;
type AnyScene = Effect.Success<ReturnType<typeof Testing.HtmlScene.make>>;

const isEffect = (result: unknown): result is Effect.Effect<void> =>
  Effect.isEffect(result);
const isStep = (step: unknown): step is Step => typeof step === "function";

/** Fails where the test called `caller`, and not in here. */
const failureAt = (caller: Step) => {
  const failure = new Error();
  Error.captureStackTrace(failure, caller);
  return (problems: ReadonlyArray<string>) => {
    if (problems.length === 0) return;
    const text = `This view isn't right:\n${problems.map((problem) => `- ${problem}`).join("\n")}`;
    failure.message = text;
    failure.stack = `Error: ${text}${failure.stack?.replace("Error", "")}`;
    throw failure;
  };
};

/** Checks after each step, also when the test closes a dialog again. */
const checkSteps = (
  view: object,
  problems: () => ReadonlyArray<string>,
): void => {
  for (const name of STEPS) {
    const step: unknown = Reflect.get(view, name);
    if (!isStep(step)) continue;
    const checked: Step = (...args) => {
      const failOn = failureAt(checked);
      const result = step.apply(view, [...args]);
      if (isEffect(result)) {
        return Effect.tap(result, () => Effect.sync(() => failOn(problems())));
      }
      failOn(problems());
      return result;
    };
    Reflect.set(view, name, checked);
  }
};

/**
 * Every HtmlPlay and HtmlScene has these checks, without asking for them, and
 * a Play that fails tells what happened.
 *
 * Until Effect can do it: https://github.com/Effect-TS/effect/issues/12250
 */
vi.mock("effect/ui/html/testing", async (load) => {
  const testing = await load<typeof Testing>();
  const { HtmlLocator, HtmlPlay, HtmlScene } = testing;

  const lookAt = (root: Locator.Node, isSettled = false) =>
    problemsIn(root, HtmlLocator.accessibleElements(root), isSettled);

  const watchPlay = (caller: Step, start: Step) => {
    const failOn = failureAt(caller);
    return Effect.gen(function* () {
      const play = yield* start() as Effect.Effect<AnyPlay>;
      const host = yield* TestHost.TestHost;
      const { root } = play;
      const checkAll = () =>
        failOn([
          ...misfits(root.log()).map(
            (name) =>
              `the answer to \`${name}\` isn't what the contract says, so this only shows what a broken API does`,
          ),
          ...lookAt(root.container, host.pending().length === 0),
        ]);
      yield* Effect.addFinalizer((exit) =>
        Effect.sync(() => {
          if (Exit.isSuccess(exit)) return checkAll();
          console.error(
            `What happened, in order:\n${shortTimeline(root.log())}`,
          );
        }),
      );
      checkSteps(play, () => lookAt(root.container));
      yield* Effect.sync(checkAll);
      return play;
    });
  };

  const watchScene = (caller: Step, start: Step) => {
    const failOn = failureAt(caller);
    return Effect.tap(start() as Effect.Effect<AnyScene>, (scene) =>
      Effect.sync(() => {
        failOn(lookAt(scene.root));
        checkSteps(scene, () => lookAt(scene.root));
      }),
    );
  };

  const watched = (watch: typeof watchPlay | typeof watchScene, make: Step) => {
    const caller: Step = (...args) => watch(caller, () => make(...args));
    return caller;
  };

  return {
    ...testing,
    HtmlPlay: {
      ...HtmlPlay,
      make: watched(watchPlay, HtmlPlay.make as Step),
      fromCase: watched(watchPlay, HtmlPlay.fromCase as Step),
    },
    HtmlScene: {
      ...HtmlScene,
      make: watched(watchScene, HtmlScene.make as Step),
    },
  };
});
