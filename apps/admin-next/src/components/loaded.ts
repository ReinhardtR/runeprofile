import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";

import { type Failure, UNEXPECTED, messageOf } from "../api/api-error.ts";

export const Loaded = <M, A, C>(
  h: Html.H<M>,
  result: AsyncResult.AsyncResult<A, Failure>,
  view: (value: A, isLoading: boolean) => C,
) =>
  AsyncResult.matchWithError(result, {
    onInitial: () => h.p.class("hint").children("Loading…"),
    onError: (failure) =>
      h.p.class("error").attr("role", "alert").children(messageOf(failure)),
    onDefect: () =>
      h.p.class("error").attr("role", "alert").children(UNEXPECTED),
    onSuccess: ({ value, waiting }) => view(value, waiting),
  });
