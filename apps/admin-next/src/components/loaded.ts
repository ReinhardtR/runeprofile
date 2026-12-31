import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";

import { Loading, NotLoaded } from "@runeprofile/ui/nothing";

import { type Failure, UNEXPECTED, messageOf } from "../api/api-error.ts";
import { TryAgain } from "./try-again.ts";

/** Why a query failed, in words. Null when it didn't. */
export const problemOf = <A>(
  result: AsyncResult.AsyncResult<A, Failure>,
): string | null =>
  AsyncResult.matchWithError(result, {
    onInitial: () => null,
    onSuccess: () => null,
    onError: messageOf,
    onDefect: () => UNEXPECTED,
  });

export const Loaded = <M, A, C>(
  h: Html.H<M>,
  result: AsyncResult.AsyncResult<A, Failure>,
  view: (value: A, isLoading: boolean) => C,
  /** Another one for each of them that a component shows at once. */
  key = "it",
) =>
  AsyncResult.isSuccess(result)
    ? view(result.value, result.waiting)
    : AsyncResult.isInitial(result)
      ? Loading(h).key(`loading ${key}`)
      : NotLoaded(
          h,
          problemOf(result) ?? UNEXPECTED,
          TryAgain(h, {
            key: `try ${key} again`,
            props: { isAsking: result.waiting },
          }),
        ).key(`failed ${key}`);
