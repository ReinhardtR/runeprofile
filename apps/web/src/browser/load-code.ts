import { Data, Effect } from "effect";

export class CodeMissing extends Data.TaggedError("CodeMissing")<{
  readonly cause: unknown;
}> {}

/** For code that a drawing needs. A part of the page is a `page`. */
export const loadCode = <A>(load: () => Promise<A>) =>
  Effect.tryPromise({
    try: load,
    catch: (cause) => new CodeMissing({ cause }),
  });
