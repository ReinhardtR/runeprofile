import {
  Cause,
  Context,
  Duration,
  Effect,
  Predicate,
  Ref,
  Schema,
  SchemaIssue,
  type Types,
} from "effect";
import { HttpServerRequest, type HttpServerResponse } from "effect/http";
import { type HttpApiEndpoint, HttpApiError } from "effect/http-api";

import { TimeLimit } from "@runeprofile/contract/time-limit";

import { addToLog } from "./request-log.ts";
import { OnSaving } from "./transactions.ts";

const Issue = Schema.Struct({
  code: Schema.String,
  path: Schema.Array(Schema.Union([Schema.String, Schema.Finite])),
  message: Schema.String,
});
interface Issue extends Schema.Schema.Type<typeof Issue> {}

/** The names are from before Effect, for the tools that look at them. */
export const Issues = Schema.Struct({
  name: Schema.tag("ZodError"),
  issues: Schema.Array(Issue),
});
interface Issues extends Schema.Schema.Type<typeof Issues> {}

/** A bad list has an issue for every item, many times the size of the body. */
const MAX_ISSUES = 10;

const format = SchemaIssue.makeFormatterStandardSchemaV1();

const issuesOf = ({ cause }: HttpApiError.HttpApiSchemaError): Issues =>
  Issues.make({
    issues: format(cause.issue)
      .issues.slice(0, MAX_ISSUES)
      .map(({ message, path = [] }) => ({
        code: "custom",
        path: path.map((part) => {
          const key = typeof part === "object" ? part.key : part;
          return typeof key === "number" ? key : String(key);
        }),
        message,
      })),
  });

/** The message can repeat what was sent. These are what someone logs in with. */
const SECRET_FIELDS = new Set(["id", "accountId", "token", "code", "state"]);

const loggable = ({ path, message }: Issue) => {
  const field = path.join(".");
  return SECRET_FIELDS.has(String(path.at(-1)))
    ? { path: field }
    : { path: field, message };
};

/** For a handler that decodes what it gets by itself. */
export const describeInvalid = Effect.fnUntraced(function* (
  error: HttpApiError.HttpApiSchemaError,
) {
  const invalid = issuesOf(error);
  yield* addToLog({
    invalid: error.kind,
    issues: invalid.issues.map(loggable),
  });
  return invalid;
});

/** The path, with the name of a parameter where someone's secret was. */
const loggablePath = (url: string, route: string) => {
  const parts = route.split("/");
  return new URL(url).pathname
    .split("/")
    .map((value, i) => {
      const part = parts[i] ?? "";
      return part.startsWith(":") && SECRET_FIELDS.has(part.slice(1))
        ? part
        : value;
    })
    .join("/");
};

/** An answer that doesn't fit its schema is our own mistake. */
const isInvalidAnswer = ({ kind }: HttpApiError.HttpApiSchemaError) =>
  kind === "Body" || kind === "ResponseHeaders";

/**
 * For the outermost middleware of an API. Answers a request that is invalid, or
 * that we failed on, in the shape of that API.
 */
export const answerFailures =
  <Invalid, Unexpected>(answers: {
    readonly invalid: (
      issues: Issues,
    ) => Effect.Effect<HttpServerResponse.HttpServerResponse, Invalid>;
    /** Something can be saved, also when we never heard that it was. */
    readonly unexpected: (options: {
      readonly mayBeSaved: boolean;
    }) => Unexpected;
  }) =>
  <R>(
    answer: Effect.Effect<
      HttpServerResponse.HttpServerResponse,
      Types.unhandled,
      R
    >,
    { endpoint }: { readonly endpoint: HttpApiEndpoint.Top },
  ) =>
    Effect.gen(function* () {
      const { originalUrl } = yield* HttpServerRequest.HttpServerRequest;
      yield* addToLog({
        route: endpoint.path,
        path: loggablePath(originalUrl, endpoint.path),
      });
      const mayBeSaved = yield* Ref.make(false);
      const duration = Context.get(endpoint.annotations, TimeLimit);
      return yield* answer.pipe(
        Effect.provideService(OnSaving, Ref.set(mayBeSaved, true)),
        Effect.timeoutOrElse({
          duration,
          orElse: () =>
            Effect.die(new Error(`No answer in ${Duration.format(duration)}`)),
        }),
        Effect.catch((error) =>
          Effect.gen(function* () {
            if (!HttpApiError.HttpApiSchemaError.is(error)) {
              return yield* Effect.fail(error);
            }
            if (isInvalidAnswer(error)) return yield* Effect.die(error.cause);
            const issues = yield* describeInvalid(error);
            return yield* answers.invalid(issues);
          }),
        ),
        Effect.catchCauseIf(Predicate.not(Cause.hasFails), (cause) =>
          Effect.gen(function* () {
            yield* Effect.logError("Answering failed", cause);
            yield* addToLog({ error_message: Cause.pretty(cause) });
            return yield* Effect.fail(
              answers.unexpected({ mayBeSaved: yield* Ref.get(mayBeSaved) }),
            );
          }),
        ),
      );
    });
