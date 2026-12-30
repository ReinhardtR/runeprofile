import { Effect, Schema, pipe } from "effect";

const message = (text: string) =>
  Schema.String.pipe(Schema.withConstructorDefault(Effect.succeed(text)));

export class InvalidCursor extends Schema.TaggedError<InvalidCursor>()(
  "InvalidCursor",
  { message: message("Invalid cursor.") },
  { httpApiStatus: 400 },
) {}

export class FileNotFound extends Schema.TaggedError<FileNotFound>()(
  "FileNotFound",
  { message: message("File not found.") },
  { httpApiStatus: 404 },
) {}

export class AccountNotFound extends Schema.TaggedError<AccountNotFound>()(
  "AccountNotFound",
  { message: message("Account not found.") },
  { httpApiStatus: 404 },
) {}

export class CollectionLogPageNotFound extends Schema.TaggedError<CollectionLogPageNotFound>()(
  "CollectionLogPageNotFound",
  { message: message("The given page does not exist.") },
  { httpApiStatus: 404 },
) {}

export class Banned extends Schema.TaggedError<Banned>()(
  "Banned",
  {
    message: message(
      "This account is banned from RuneProfile. Think it's a mistake? Ask in our Discord.",
    ),
  },
  { httpApiStatus: 403 },
) {}

export class HiscoresError extends Schema.TaggedError<HiscoresError>()(
  "HiscoresError",
  { message: message("Failed to fetch hiscores.") },
  { httpApiStatus: 500 },
) {}

export class RateLimitExceeded extends Schema.TaggedError<RateLimitExceeded>()(
  "RateLimitExceeded",
  { message: message("Too many requests") },
  { httpApiStatus: 429 },
) {}

/** The website and the plugin read the kind of an error from `code`. */
export const withCode = <
  Failure extends Schema.Constraint & {
    readonly fields: { readonly _tag: Schema.Constraint };
  },
>(
  failure: Failure,
) => pipe(failure, Schema.encodeKeys({ _tag: "code" }));
