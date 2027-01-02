import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { Response } from "miniflare";

import { freshSite } from "./site.ts";

const headOf = Effect.fnUntraced(function* (address: string) {
  const site = yield* freshSite();
  const { body } = yield* site.get(address);
  return body.slice(0, body.indexOf("</head>"));
});

it.live("the list of clans is for search engines", () =>
  Effect.gen(function* () {
    const head = yield* headOf("/search/clans");
    assert.include(head, 'href="https://runeprofile.com/search/clans"');
    assert.notInclude(head, "noindex");
  }),
);

for (const address of ["/search/clans?q=ex", "/search/players"]) {
  it.live(`${address} isn't`, () =>
    Effect.gen(function* () {
      assert.include(yield* headOf(address), "noindex");
    }),
  );
}

it.live("a name without a profile isn't either", () =>
  Effect.gen(function* () {
    const nobody = { code: "AccountNotFound", message: "Account not found." };
    const site = yield* freshSite({
      "/profiles/Nobody": Response.json(nobody, { status: 404 }),
    });
    const { status, body } = yield* site.get("/Nobody");
    assert.strictEqual(status, 404);
    assert.include(body, "No profile called Nobody");
  }),
);
