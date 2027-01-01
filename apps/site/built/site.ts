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

type Answers = Readonly<Record<string, unknown>>;

/**
 * The built site on a new worker, with an API that takes a moment. It has a
 * JSON answer, a `Response` or nothing for a path.
 */
export const freshSite = Effect.fnUntraced(function* (other: Answers = {}) {
  const answers: Answers = { ...exampleSite, ...other };
  const logged: Array<string> = [];
  const asked: Array<string> = [];
  const askedLate: Array<string> = [];
  let answered = 0;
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
                const { pathname } = new URL(request.url);
                asked.push(pathname);
                if (answered > 0) askedLate.push(pathname);
                await setTimeout(100);
                answered++;
                const answer = answers[pathname];
                if (!answer) return new Response(null, { status: 404 });
                return answer instanceof Response
                  ? answer.clone()
                  : Response.json(answer);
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
    asked,
    /** What waited for the answer to something else. */
    askedLate,
    get: (path: string) =>
      Effect.promise(async () => {
        const url = `https://site.test${path}`;
        const response = await site.dispatchFetch(url, { redirect: "manual" });
        const { status, headers } = response;
        // The worker only stops once every answer is read.
        return { status, headers, body: await response.text() };
      }),
  };
});
