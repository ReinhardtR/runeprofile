import { Option } from "effect";
import { AsyncResult } from "effect/reactivity";

import { MOST_FOUND } from "@runeprofile/contract/site/search";
import { inSearchOrder } from "@runeprofile/domain/search-order";

interface Findable {
  readonly name: string;
  readonly isSupporter: boolean;
}

/** What a search has so far. */
export type Found<A> = "searching" | "failed" | ReadonlyArray<A>;

/**
 * Until the answer is there, what the last one had stays, as far as it still
 * fits what was typed.
 */
export const foundIn = <A extends Findable>(
  result: AsyncResult.AsyncResult<ReadonlyArray<A>, unknown>,
  typed: string,
): Found<A> => {
  if (AsyncResult.isFailure(result) && !result.waiting) return "failed";
  const known = Option.getOrUndefined(AsyncResult.value(result));
  const fitting = known?.filter(({ name }) =>
    name.toLowerCase().startsWith(typed.toLowerCase()),
  );
  return !fitting || (fitting.length === 0 && result.waiting)
    ? "searching"
    : inSearchOrder(fitting, typed, (item) => item);
};

/** For next to the name of a tab. */
export const countOf = (found: Found<unknown>) => {
  if (found === "searching") return "…";
  if (found === "failed") return "–";
  return found.length < MOST_FOUND ? `${found.length}` : `${MOST_FOUND}+`;
};
