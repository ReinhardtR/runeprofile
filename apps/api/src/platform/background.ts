import { Context, Effect, FiberSet, type Scope } from "effect";

export interface Background {
  /**
   * What it does is for the logs, when it fails. It is never part of the
   * transaction that starts it: with `sql.afterCommit` it starts once that is
   * saved.
   */
  readonly run: <E>(
    what: string,
    work: Effect.Effect<unknown, E>,
  ) => Effect.Effect<void>;
  /** Waits for all of it, for as long as we can after an answer. */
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

export const runInBackground = <E>(
  what: string,
  work: Effect.Effect<unknown, E>,
) => Background.use((background) => background.run(what, work));

/**
 * Cloudflare stops everything 30 seconds after the answer, without a word.
 * Stopping a query that hangs takes 5 of them.
 */
const TIME_LIMIT = "24 seconds";

/** The work runs in the context that this is made in. */
export const make: Effect.Effect<Background, never, Scope.Scope> = Effect.gen(
  function* () {
    const running = yield* FiberSet.make();
    const fork = yield* FiberSet.runtime(running)();
    const background: Background = {
      run: (what, work) =>
        Effect.sync(() => {
          fork(
            work.pipe(
              Effect.onInterrupt(() =>
                Effect.logError(`${what} took too long`),
              ),
              Effect.catchCause((cause) =>
                Effect.logError(`${what} failed`, cause),
              ),
              Effect.provideService(Background, background),
            ),
          );
        }),
      done: FiberSet.awaitEmpty(running).pipe(
        Effect.timeoutOrElse({
          duration: TIME_LIMIT,
          orElse: () => FiberSet.clear(running),
        }),
      ),
    };
    return background;
  },
);
