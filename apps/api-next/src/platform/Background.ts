import { Cause, Console, Context, Effect, FiberSet, type Scope } from "effect";

export interface Background {
  /** What it does is for the logs, when it fails. */
  readonly run: <E, R>(
    what: string,
    work: Effect.Effect<unknown, E, R>,
  ) => Effect.Effect<void, never, R>;
  /** Waits for all of it. */
  readonly done: Effect.Effect<void>;
}

/** Work that goes on after the answer is sent. Every request has its own. */
export const Background = Context.Reference<Background>(
  "runeprofile/Background",
  {
    defaultValue: () => ({
      run: () => Effect.die("There is no request to go on after"),
      done: Effect.void,
    }),
  },
);

export const make: Effect.Effect<Background, never, Scope.Scope> = Effect.map(
  FiberSet.make(),
  (running) => ({
    run: (what, work) =>
      work.pipe(
        Effect.catchCause((cause) =>
          Console.error(`${what} failed:`, Cause.pretty(cause)),
        ),
        FiberSet.run(running),
        Effect.asVoid,
      ),
    done: FiberSet.awaitEmpty(running),
  }),
);
