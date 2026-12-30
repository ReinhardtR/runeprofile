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

export class RequestTooLarge extends Schema.TaggedError<RequestTooLarge>()(
  "RequestTooLarge",
  { message: message("This request is too large.") },
  { httpApiStatus: 413 },
) {}

/** The website and the plugin read the kind of an error from `code`. */
export const withCode = <
  Failure extends Schema.Constraint & {
    readonly fields: { readonly _tag: Schema.Constraint };
  },
>(
  failure: Failure,
) => pipe(failure, Schema.encodeKeys({ _tag: "code" }));
