import { Scheduler } from "effect";

/**
 * Effect puts a timer between two steps of a fiber. In a Worker each timer
 * costs a request about a millisecond, so ours continue in a microtask.
 */
export const scheduler = new Scheduler.MixedScheduler("async", (run) => {
  let cancelled = false;
  queueMicrotask(() => {
    if (!cancelled) run();
  });
  return () => {
    cancelled = true;
  };
});
