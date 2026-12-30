import { NodeServices } from "@effect/platform-node";
import { Effect, FileSystem, Layer, Path } from "effect";

import { Checkout } from "../platform/checkout.ts";

/** Reads this repository, and keeps what is written to it apart. */
export const makeTestCheckout = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = path.resolve(import.meta.dirname, "../../../..");
  const summaries = new Map<string, string>();
  const written = new Map<string, string>();

  const read = (file: string) => {
    const text = written.get(file);
    return text === undefined
      ? fs.readFileString(path.join(root, file))
      : Effect.succeed(text);
  };
  const layer = Layer.succeed(Checkout, {
    path: (file) => file,
    read,
    write: (file, text) => Effect.sync(() => void written.set(file, text)),
    format: () => Effect.void,
    writeSummary: (name, text) =>
      Effect.sync(() => {
        summaries.set(name, text);
        return name;
      }),
  });
  return { layer, read, summaries, written };
}).pipe(Effect.provide(NodeServices.layer));
