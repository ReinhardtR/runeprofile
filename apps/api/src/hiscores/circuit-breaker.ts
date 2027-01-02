import { Effect, Ref, Semaphore } from "effect";

/** This many without an answer in a row, and nobody asks anymore. */
export const MAX_FAILURES = 5;

/**
 * Stops asking a site that is down. There are never more requests open than can
 * still fail, so nobody is asked after the last of them: Effect's own
 * `CircuitBreaker` lets any number of them through at the same time.
 */
export const make = Effect.fnUntraced(function* (
  /** In a row, before this. */
  failedBefore: number,
) {
  const failures = yield* Ref.make(failedBefore);
  const hasAnswered = yield* Ref.make(false);
  const room = yield* Semaphore.make(MAX_FAILURES);
  yield* room.take(failedBefore);
  const isDown = Effect.map(
    Ref.get(failures),
    (count) => count >= MAX_FAILURES,
  );
  return {
    /** In a row, up to now. */
    failures: Ref.get(failures),
    hasAnswered: Ref.get(hasAnswered),
    /** Waits until someone can be asked. False when nobody can. */
    begin: Effect.andThen(
      room.take(1),
      Effect.map(isDown, (isDown) => !isDown),
    ),
    /** When there was nobody to ask after all. */
    skipped: Effect.asVoid(room.release(1)),
    answered: Effect.gen(function* () {
      yield* Ref.set(hasAnswered, true);
      yield* room.release(1 + (yield* Ref.getAndSet(failures, 0)));
    }),
    failed: Effect.gen(function* () {
      yield* Ref.update(failures, (count) => count + 1);
      // Whoever waits to ask has to hear of it.
      if (yield* isDown) yield* room.release(1);
    }),
  };
});
