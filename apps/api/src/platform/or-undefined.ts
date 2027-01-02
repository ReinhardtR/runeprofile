import { Cause, Effect } from "effect";

/** For what we can do without: undefined when it fails. The log says why. */
export const orUndefined = (what: string) =>
  Effect.catchDefect((defect) =>
    Effect.as(Effect.logError(`${what} failed`, Cause.die(defect)), undefined),
  );
