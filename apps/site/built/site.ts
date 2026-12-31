import { Effect } from "effect";
import {
  Log,
  LogLevel,
  Miniflare,
  Response,
  convertV4MiniflareOptions,
} from "miniflare";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";

import { exampleSite } from "../src/testing/example-site.ts";

const SERVER = join(import.meta.dirname, "../dist/server");

const modules = ["index.js", "assets/*.{js,wasm}"]
  .flatMap((files) => globSync(files, { cwd: SERVER }))
  .map((path) => ({
    type: path.endsWith(".js")
      ? ("ESModule" as const)
      : ("CompiledWasm" as const),
    path,
    contents: readFileSync(join(SERVER, path)),
  }));

const answers: Readonly<Record<string, unknown>> = exampleSite;

/** The built site on a new worker, with an API that takes a moment. */
export const freshSite = Effect.gen(function* () {
  const logged: Array<string> = [];
  const site = yield* Effect.acquireRelease(
    Effect.sync(
      () =>
        new Miniflare(
          convertV4MiniflareOptions({
            modules,
            compatibilityDate: "2026-07-23",
            compatibilityFlags: ["nodejs_compat"],
            serviceBindings: {
              API: async (request) => {
                await setTimeout(100);
                const { pathname } = new URL(request.url);
                const answer = answers[pathname];
                return answer
                  ? Response.json(answer)
                  : new Response(null, { status: 404 });
              },
            },
            telemetry: { enabled: false },
            log: new Log(LogLevel.NONE),
            handleStructuredLogs: ({ message }) => void logged.push(message),
          }),
        ),
    ),
    (site) => Effect.promise(() => site.dispose()),
  );
  yield* Effect.promise(() => site.ready);
  return {
    logged,
    get: (path: string) =>
      Effect.promise(() =>
        site.dispatchFetch(`https://site.test${path}`, { redirect: "manual" }),
      ),
  };
});
