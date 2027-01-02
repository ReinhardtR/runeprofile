import { Effect, Schema, Stream } from "effect";
import { Multipart } from "effect/http";
import { HttpApiError } from "effect/http-api";

import { RequestTooLarge } from "@runeprofile/contract/site/errors";

import { describeInvalid } from "./failures.ts";

const readPart = (
  part: Multipart.Part,
): Effect.Effect<readonly [string, unknown], Multipart.MultipartError> =>
  Multipart.isFile(part)
    ? Effect.map(part.contentEffect, (bytes) => [
        part.key,
        { name: part.name, bytes },
      ])
    : Effect.succeed([part.key, part.value]);

const readParts = Effect.fnUntraced(
  function* (parts: Stream.Stream<Multipart.Part, Multipart.MultipartError>) {
    const values = yield* parts.pipe(
      Stream.mapEffect(readPart),
      Stream.runCollect,
    );
    return Object.fromEntries(values);
  },
  Effect.catch(({ reason }) => {
    // Something else than a form misses everything.
    if (reason._tag === "Parse") return Effect.succeed({});
    return reason._tag === "InternalError"
      ? Effect.die(reason)
      : Effect.fail(new RequestTooLarge());
  }),
);

/** A form with files, each as `{ name, bytes }`. */
export const readForm = Effect.fnUntraced(function* <A, I>(
  parts: Stream.Stream<Multipart.Part, Multipart.MultipartError>,
  schema: Schema.Codec<A, I>,
) {
  const form = yield* readParts(parts);
  return yield* Schema.decodeUnknownEffect(schema)(form).pipe(
    (decoding) => HttpApiError.HttpApiSchemaError.wrap("Payload", decoding),
    Effect.catch((error) =>
      Effect.flatMap(describeInvalid(error), Effect.fail),
    ),
  );
});
