import { HttpApiClientError } from "effect/http-api";

import { MaybeDone } from "./maybe-done.ts";

export type Failure =
  | HttpApiClientError.HttpApiClientError
  | { readonly _tag: string; readonly message: string };

export const UNEXPECTED = "The server didn't answer.";

const LOGIN_ENDED = "Your login has ended. Reload to log in again.";

export const messageOf = (failure: Failure): string => {
  if (failure instanceof HttpApiClientError.HttpApiClientError) {
    // From Cloudflare Access, before anything reached us.
    return failure.status === 401 ? LOGIN_ENDED : UNEXPECTED;
  }
  switch (failure._tag) {
    case "Forbidden":
      return LOGIN_ENDED;
    default:
      return failure.message;
  }
};

/** A refusal was before anything happened. All else can be after it. */
export const isUnsure = (failure: Failure): boolean =>
  failure instanceof MaybeDone ||
  (failure instanceof HttpApiClientError.HttpApiClientError &&
    !(
      failure.status !== undefined &&
      failure.status >= 400 &&
      failure.status < 500
    ));

/** What to say when a change failed, as far as we know. */
export const whatFailed = (
  failure: Failure,
  words: {
    readonly failed: string;
    /** For when the answer got lost, and where to look then. */
    readonly unsure: string;
    readonly look?: string;
  },
): { readonly title: string; readonly reason: string } =>
  isUnsure(failure)
    ? {
        title: words.unsure,
        reason: `${messageOf(failure)} ${words.look ?? "Look before you try again."}`,
      }
    : { title: words.failed, reason: messageOf(failure) };
