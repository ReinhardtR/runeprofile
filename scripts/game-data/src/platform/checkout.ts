import {
  Context,
  Effect,
  FileSystem,
  Layer,
  Path,
  PlatformError,
} from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { SourceError } from "./source-error.ts";

interface Folders {
  readonly root: string;
  readonly summaries: string;
}

/** The files of this repository, and the summaries a workflow reads. */
export class Checkout extends Context.Service<
  Checkout,
  {
    readonly path: (file: string) => string;
    readonly read: (
      file: string,
    ) => Effect.Effect<string, PlatformError.PlatformError>;
    readonly write: (
      file: string,
      text: string,
    ) => Effect.Effect<void, PlatformError.PlatformError>;
    readonly format: (
      file: string,
    ) => Effect.Effect<void, PlatformError.PlatformError | SourceError>;
    /** Gives the path it was written to. */
    readonly writeSummary: (
      name: string,
      text: string,
    ) => Effect.Effect<string, PlatformError.PlatformError>;
  }
>()("runeprofile/Checkout") {
  static readonly layerAt = ({ root, summaries }: Folders) =>
    Layer.effect(
      Checkout,
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const paths = yield* Path.Path;
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
        const path = (file: string) => paths.join(root, file);

        return Checkout.of({
          path,
          read: (file) => fs.readFileString(path(file)),
          write: (file, text) => fs.writeFileString(path(file), text),
          format: Effect.fn("Checkout.format")(function* (file) {
            const exitCode = yield* spawner.exitCode(
              ChildProcess.make("pnpm", ["prettier", "--write", path(file)], {
                cwd: root,
                stdin: "inherit",
                stdout: "inherit",
                stderr: "inherit",
              }),
            );
            if (exitCode !== 0) {
              return yield* new SourceError({
                source: "prettier",
                problem: `exit code ${exitCode} for ${file}`,
              });
            }
          }),
          writeSummary: Effect.fn("Checkout.writeSummary")(
            function* (name, text) {
              const file = paths.join(summaries, `${name}-changes-summary.txt`);
              yield* fs.writeFileString(file, text);
              return file;
            },
          ),
        });
      }),
    );

  static readonly layer = Layer.unwrap(
    Effect.map(Path.Path, (path) =>
      Checkout.layerAt({
        root: path.resolve(import.meta.dirname, "../../../.."),
        summaries: "/tmp",
      }),
    ),
  );
}
