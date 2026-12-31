import { Effect, Ref, Semaphore } from "effect";

/** This many without an answer in a row, and nobody asks anymore. */
export const MAX_FAILURES = 5;

/**
 * Stops asking a site that is down. There are never more questions open than can
 * still fail, so nobody is asked after the last of them.
 */
export const make = Effect.gen(function* () {
  const failures = yield* Ref.make(0);
  const room = yield* Semaphore.make(MAX_FAILURES);
  const isDown = Effect.map(
    Ref.get(failures),
    (count) => count >= MAX_FAILURES,
  );
  return {
    failures: Ref.get(failures),
    /** Waits until someone can be asked. False when nobody can. */
    begin: Effect.andThen(
      room.take(1),
      Effect.map(isDown, (isDown) => !isDown),
    ),
    /** When there was nobody to ask after all. */
    skipped: Effect.asVoid(room.release(1)),
    answered: Effect.flatMap(Ref.getAndSet(failures, 0), (failed) =>
      room.release(1 + failed),
    ),
    failed: Effect.gen(function* () {
      yield* Ref.update(failures, (count) => count + 1);
      // Whoever waits to ask has to hear of it.
      if (yield* isDown) yield* room.release(1);
    }),
  };
});
