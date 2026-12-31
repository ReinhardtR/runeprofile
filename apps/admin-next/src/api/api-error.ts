import type { HttpApiClientError } from "effect/http-api";

export type Failure =
  | HttpApiClientError.HttpApiClientError
  | { readonly _tag: string; readonly message: string };

export const UNEXPECTED =
  "The server didn't give a useful answer. Reload and try again.";

export const messageOf = (failure: Failure): string => {
  switch (failure._tag) {
    case "HttpApiClientError":
      return UNEXPECTED;
    case "Forbidden":
      return "Your login has ended. Reload to log in again.";
    default:
      return failure.message;
  }
};
