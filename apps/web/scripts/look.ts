// Opens a page of `pnpm dev` on a phone and on a desktop, does the steps of
// `steps.ts`, takes a picture, and prints what the browser complained about.
//
//   pnpm look /Example "click:tab=Quests"
//   pnpm look /Example fail:/activities=500 reload
//
// FULL=1 takes the whole page, and not only what fits on the screen.
import { NodeRuntime } from "@effect/platform-node";
import { Console, Effect } from "effect";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

import { SITE, browser, doSteps, short } from "./steps.ts";

const PICTURES = join(import.meta.dirname, "../.wrangler/look");
const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

const lookAt = Effect.fnUntraced(function* (
  viewport: (typeof SIZES)[number],
  path: string,
  steps: ReadonlyArray<string>,
) {
  const chrome = yield* browser;
  const page = yield* Effect.tryPromise(() =>
    chrome.newPage({ viewport, hasTouch: true }),
  );
  const heard = new Set<string>();
  page.on("pageerror", (error) => heard.add(String(error)));
  page.on("console", (message) => {
    if (/error|warning/.test(message.type())) {
      heard.add(`${message.text()} ${message.location().url}`);
    }
  });
  yield* Effect.tryPromise(() => page.goto(SITE + path));
  // What is loaded after the page itself, the 3D models for one.
  const settle = Effect.sleep("1500 millis");
  yield* settle;
  yield* doSteps(page, steps);
  yield* settle;
  const file = join(PICTURES, `${viewport.width}.png`);
  yield* Effect.tryPromise(() =>
    page.screenshot({ path: file, fullPage: Boolean(process.env["FULL"]) }),
  );
  yield* Console.log(
    [file, ...[...heard].map((line) => `  ${short(line, 300)}`)].join("\n"),
  );
}, Effect.scoped);

const look = Effect.gen(function* () {
  const [path = "/", ...steps] = process.argv.slice(2);
  yield* Effect.promise(() => mkdir(PICTURES, { recursive: true }));
  for (const size of SIZES) yield* lookAt(size, path, steps);
});

look.pipe(NodeRuntime.runMain);
