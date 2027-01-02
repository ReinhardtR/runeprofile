import {
  Cause,
  Clock,
  Duration,
  Effect,
  Option,
  Ref,
  Schema,
  Struct,
} from "effect";

import { Kv, orMiss } from "../platform/kv.ts";

/** Since when we have been refused without a break. Both in milliseconds. */
const Streak = Schema.Struct({ since: Schema.Finite, triedAt: Schema.Finite });

const Streaks = Schema.Struct({
  posts: Schema.optionalKey(Streak),
  /** Only the images of cards. */
  images: Schema.optionalKey(Streak),
});
type Streaks = typeof Streaks.Type;

type Refusable = keyof Streaks;

/** Until then someone may still be sorting out the permissions of the bot. */
const PATIENCE = Duration.toMillis("24 hours");
const RETRY_AFTER = Duration.toMillis("1 hour");

/**
 * Remembers which channels keep refusing us, to try them less often. Forgetting
 * only costs a post that is refused.
 */
export const make = Effect.gen(function* () {
  const kv = yield* Kv;

  return Effect.fnUntraced(function* (channel: string) {
    const key = `discord-refusals:${channel}`;
    const saved = Option.getOrElse(
      yield* orMiss(kv.get(key, Streaks)),
      (): Streaks => ({}),
    );
    const streaks = yield* Ref.make(saved);

    const isPaused = Effect.fnUntraced(function* (what: Refusable) {
      const streak = (yield* Ref.get(streaks))[what];
      const now = yield* Clock.currentTimeMillis;
      return (
        streak !== undefined &&
        now - streak.since >= PATIENCE &&
        now - streak.triedAt < RETRY_AFTER
      );
    });

    const refused = Effect.fnUntraced(function* (what: Refusable) {
      const now = yield* Clock.currentTimeMillis;
      yield* Ref.update(streaks, (streaks) => {
        const since = streaks[what]?.since;
        // Until then only the start matters.
        return since !== undefined && now - since < PATIENCE
          ? streaks
          : { ...streaks, [what]: { since: since ?? now, triedAt: now } };
      });
    });

    const accepted = (what: Refusable) =>
      Ref.update(streaks, (streaks) =>
        streaks[what] ? Struct.omit(streaks, [what]) : streaks,
      );

    /** Only at the end, as KV takes one write a second for a key. */
    const save = Effect.gen(function* () {
      const latest = yield* Ref.get(streaks);
      if (latest === saved) return;
      yield* Object.keys(latest).length === 0
        ? kv.remove(key)
        : kv.put(key, Streaks, latest, { expiresIn: "7 days" });
    }).pipe(
      Effect.catch((error) =>
        Effect.logError("Saving who refuses us failed", Cause.fail(error)),
      ),
    );

    return { isPaused, refused, accepted, save };
  });
});
