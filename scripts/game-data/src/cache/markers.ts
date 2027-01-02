import { DateTime, Effect, Option, Schema } from "effect";

import { Bucket } from "../platform/bucket.ts";
import { asSourceError } from "../platform/source-error.ts";

const FOLDER = "meta";

const fromJson = Schema.decodeUnknownEffect(
  Schema.fromJsonString(
    Schema.Struct({
      id: Schema.optionalKey(Schema.Finite),
      sha: Schema.optionalKey(Schema.String),
    }),
  ),
);

/** What a daily job handled last, so it only runs for something new. */
export const readMarker = Effect.fn("readMarker")(function* (name: string) {
  const key = `${FOLDER}/${name}.json`;
  const text = yield* (yield* Bucket).get(key);
  if (Option.isNone(text)) return {};
  return yield* fromJson(text.value).pipe(asSourceError(`R2 ${key}`));
});

export const writeMarker = Effect.fn("writeMarker")(function* (
  name: string,
  value: { readonly id: number } | { readonly sha: string },
) {
  const processedAt = DateTime.formatIso(yield* DateTime.now);
  yield* (yield* Bucket).put({
    key: `${FOLDER}/${name}.json`,
    body: JSON.stringify({ ...value, processedAt }),
    type: "application/json",
  });
});
