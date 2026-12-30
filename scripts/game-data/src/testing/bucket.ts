import { Effect, Layer, Option } from "effect";

import { Bucket, type BucketFile } from "../platform/bucket.ts";
import { SourceError } from "../platform/source-error.ts";

/** A bucket with these files. It refuses to take the ones in `refused`. */
export const makeTestBucket = (
  files: Readonly<Record<string, string>> = {},
  refused: ReadonlyArray<string> = [],
) => {
  const uploads: Array<BucketFile> = [];
  const layer = Layer.succeed(Bucket, {
    get: (key) => Effect.succeed(Option.fromUndefinedOr(files[key])),
    put: (file) =>
      refused.includes(file.key)
        ? Effect.fail(
            new SourceError({ source: "R2", problem: "Access Denied" }),
          )
        : Effect.sync(() => void uploads.push(file)),
    etags: () => Effect.succeed(new Map(Object.entries(files))),
  });
  return { layer, uploads, keys: () => uploads.map(({ key }) => key) };
};
