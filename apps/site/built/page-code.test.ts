import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { PAGES } from "../src/testing/pages.ts";
import { freshSite } from "./site.ts";

const CLIENT = join(import.meta.dirname, "../dist/client");

const read = (file: string) =>
  readFileSync(join(CLIENT, "assets", file), "utf8");

const filesIn = (text: string, pattern: RegExp) =>
  Array.from(text.matchAll(pattern), ([, file = ""]) => file);

/** All that the browser loads to show a page. */
const codeOf = (html: string) => {
  const files = new Set(filesIn(html, /"\/assets\/([^"/]+\.js)"/g));
  // Also visits the files that are added on the way.
  for (const file of files) {
    for (const needed of filesIn(read(file), /(?:from|import)"\.\/([^"]+)"/g)) {
      files.add(needed);
    }
  }
  return [...files];
};

/** Something that is in it whatever the build calls it. */
const LARGE = {
  "the drop rates": { text: "oneInMax:", needs: ["Progress"] },
  zod: { text: "ZodError", needs: [] },
};

for (const [what, { text, needs }] of Object.entries(LARGE)) {
  it.live(`only pages that need ${what} load it`, () =>
    Effect.gen(function* () {
      const site = yield* freshSite();
      const loading = yield* Effect.filter(
        Object.entries(PAGES),
        ([, [path]]) =>
          Effect.map(site.get(path), ({ body }) =>
            codeOf(body).some((file) => read(file).includes(text)),
          ),
      );
      assert.deepStrictEqual(
        loading.map(([page]) => page),
        needs,
      );
    }),
  );
}

it.live("the code of a page is asked for right away", () =>
  Effect.gen(function* () {
    const site = yield* freshSite();
    for (const [page, [path]] of Object.entries(PAGES)) {
      const { body } = yield* site.get(path);
      const preloads = filesIn(body, /data-page="([\w-]+)"/g);
      assert.strictEqual(preloads.length > 0, page !== "NotFound", page);
    }
  }),
);
