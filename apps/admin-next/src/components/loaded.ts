import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";

import { Loading, NotLoaded } from "@runeprofile/ui/nothing";

import { type Failure, UNEXPECTED, messageOf } from "../api/api-error.ts";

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
) =>
  AsyncResult.isSuccess(result)
    ? view(result.value, result.waiting)
    : AsyncResult.isInitial(result)
      ? Loading(h).key("loading")
      : NotLoaded(
          h,
          problemOf(result) ?? UNEXPECTED,
          h.p.class("text-muted-foreground").children("Reload to try again."),
        ).key("failed");
