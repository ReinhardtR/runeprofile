import { Effect, Schema } from "effect";
import { HttpApiMiddleware } from "effect/http-api";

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

/** The website and the plugin read the kind of an error from `code`. */
export const withCode = Schema.encodeKeys({ _tag: "code" });

export class UnexpectedError extends Schema.TaggedError<UnexpectedError>()(
  "UnexpectedError",
  { message: message("Something unexpected went wrong.") },
  { httpApiStatus: 500 },
) {}

export const Issue = Schema.Struct({
  code: Schema.String,
  path: Schema.Array(Schema.Union([Schema.String, Schema.Finite])),
  message: Schema.String,
});
export interface Issue extends Schema.Schema.Type<typeof Issue> {}

/** The name is from before Effect, and API users may look for it. */
export const Issues = Schema.Struct({
  name: Schema.tag("ZodError"),
  issues: Schema.Array(Issue),
});

export const InvalidRequest = Issues.annotate({ httpApiStatus: 400 });

/** Answers a request that is invalid, or that we failed on. */
export class Failures extends HttpApiMiddleware.Service<Failures>()(
  "runeprofile/contract/site/Failures",
  { error: [InvalidRequest, withCode(UnexpectedError)] },
) {}
