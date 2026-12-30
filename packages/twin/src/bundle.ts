import { Effect, FileSystem, Path, Schema } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import type { V4WorkerOptions } from "miniflare";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";
import { unstable_readConfig } from "wrangler";

import { SECRETS } from "./secrets.ts";
import type { Bindings } from "./step.ts";

export class BuildFailed extends Schema.TaggedError<BuildFailed>()(
  "BuildFailed",
  { directory: Schema.String, output: Schema.String },
) {}

export interface Bundle {
  readonly worker: Omit<V4WorkerOptions, "script" | "scriptPath"> & {
    readonly bindings: { readonly [name: string]: string };
    readonly modules: Array<{
      readonly type: "ESModule" | "CompiledWasm";
      readonly path: string;
      readonly contents: string | Uint8Array<ArrayBuffer>;
    }>;
  };
  readonly crons: ReadonlyArray<string>;
  readonly databases: ReadonlyArray<string>;
  readonly kv: ReadonlyArray<string>;
  readonly buckets: ReadonlyArray<string>;
}

const Bound = Schema.Struct({ binding: Schema.String });
/** What we need of an app's `wrangler.jsonc`. */
const WranglerConfig = Schema.Struct({
  compatibility_date: Schema.String,
  compatibility_flags: Schema.Array(Schema.String),
  triggers: Schema.Struct({
    crons: Schema.optional(Schema.Array(Schema.String)),
  }),
  vars: Schema.Record(Schema.String, Schema.String),
  hyperdrive: Schema.Array(Bound),
  kv_namespaces: Schema.Array(Bound),
  r2_buckets: Schema.Array(Bound),
  ratelimits: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      namespace_id: Schema.String,
      simple: Schema.Struct({
        limit: Schema.Finite,
        period: Schema.Literals([10, 60]),
      }),
    }),
  ),
});

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** SQL has no function for this one, so it can't be replaced in the database. */
const replaceToday = (code: string) =>
  code.replace(/\bcurrent_date\b/gi, "now()::date");

/** These would tell the real time, or go on after a step without us knowing. */
const UNKNOWN =
  /\b(current_timestamp|localtimestamp|current_time)\b|import\s*{[^}]*\bwaitUntil\b[^}]*}\s*from\s*["']cloudflare:workers["']/i;

/** Where an app of ours is. */
export const directoryOf = (app: string) => here(`../../../apps/${app}`);

/** Where our own way into an app is, with more to ask of it than it has. */
export const startOf = (name: string) => here(`./worker/apps/${name}.ts`);

/** A worker, built by its own wrangler and with its own bindings. */
export const make = Effect.fn("Bundle.make")(function* (
  directory: string,
  start?: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const output = yield* fs.makeTempDirectoryScoped({ prefix: "twin-" });

  const build = ChildProcess.make(
    "pnpm",
    ["exec", "wrangler", "deploy", "--dry-run", "--outdir", output].concat(
      start ?? [],
    ),
    {
      cwd: directory,
      env: { WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" },
      extendEnv: true,
      stderr: "pipe",
    },
  );
  const text = yield* spawner.string(build, { includeStderr: true });
  const files = yield* fs.readDirectory(output);
  const main = files.find((file) => file.endsWith(".js"));
  if (main === undefined) {
    return yield* new BuildFailed({ directory, output: text });
  }

  const code = replaceToday(yield* fs.readFileString(path.join(output, main)));
  const unknown = UNKNOWN.exec(code)?.[0];
  if (unknown !== undefined) {
    return yield* new BuildFailed({
      directory,
      output: `The bench can't follow "${unknown}"`,
    });
  }
  const wasm = yield* Effect.forEach(
    files.filter((file) => file.endsWith(".wasm")),
    (file) =>
      Effect.map(fs.readFile(path.join(output, file)), (contents) => ({
        type: "CompiledWasm" as const,
        path: file,
        contents: new Uint8Array(contents),
      })),
  );

  const config = yield* Schema.decodeUnknownEffect(WranglerConfig)(
    unstable_readConfig({ config: path.join(directory, "wrangler.jsonc") }),
  );
  const bindings: Bindings = {
    kv: config.kv_namespaces.map(({ binding }) => binding),
    buckets: config.r2_buckets.map(({ binding }) => binding),
    limits: config.ratelimits.map(({ name }) => name),
  };
  const bench = yield* fs.readFileString(here("./worker/bench.ts"));
  // An app can take its bindings from here before any request comes in.
  const workers = `
    import { env as real } from "cloudflare:workers";
    import { watchEnv } from "./bench.js";
    export * from "cloudflare:workers";
    export const env = watchEnv(real, ${JSON.stringify(bindings)});
  `;
  const entry = `
    import { wrap } from "./bench.js";
    import { env } from "./workers.js";
    import worker from "./${main}";
    export * from "./${main}";
    export default wrap(worker, env);
  `;
  const esModule = (path: string, contents: string) => ({
    type: "ESModule" as const,
    path,
    contents,
  });

  return {
    worker: {
      modules: [
        esModule("entry.js", entry),
        esModule("bench.js", stripTypeScriptTypes(bench)),
        esModule("workers.js", workers),
        esModule(
          main,
          code.replaceAll(/(["'])cloudflare:workers\1/g, '"./workers.js"'),
        ),
        ...wasm,
      ],
      compatibilityDate: config.compatibility_date,
      compatibilityFlags: [...config.compatibility_flags],
      bindings: { ...config.vars, ...SECRETS },
      kvNamespaces: [...bindings.kv],
      r2Buckets: [...bindings.buckets],
      ratelimits: Object.fromEntries(
        config.ratelimits.map(({ name, namespace_id, simple }) => [
          name,
          { namespace_id, simple },
        ]),
      ),
    },
    crons: config.triggers.crons ?? [],
    databases: config.hyperdrive.map(({ binding }) => binding),
    kv: bindings.kv,
    buckets: bindings.buckets,
  } satisfies Bundle;
});
