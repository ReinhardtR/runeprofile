import { Cause } from "effect";
import { HttpApiClientError } from "effect/http-api";
import type { AsyncResult } from "effect/reactivity";
import type { Query } from "effect/ui";
import type { Html } from "effect/ui/html";

import { tryAgainFor } from "@runeprofile/ui/try-again";

import { ErrorPage, NoConnection } from "./error-page.ts";

/** Nothing came, or only half of it. */
const isUnanswered = (cause: Cause.Cause<unknown>) => {
  const error = Cause.squash(cause);
  return (
    error instanceof HttpApiClientError.HttpApiClientError &&
    (error.kind === "TransportError" ||
      (error.kind === "DecodeError" && (error.status ?? 0) < 400))
  );
};

/** For a page without what it is about. */
export const pageFailureFor = (query: Query.Query.Any) => {
  const TryAgain = tryAgainFor(query);
  return <M>(
    h: Html.H<M>,
    { cause, waiting }: AsyncResult.Failure<unknown, unknown>,
  ) => {
    const tryAgain = TryAgain(h, { props: { isAsking: waiting } });
    return isUnanswered(cause)
      ? NoConnection(h, tryAgain)
      : ErrorPage(h, tryAgain);
  };
};
