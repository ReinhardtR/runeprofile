// @vitest-environment happy-dom
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { HtmlHydrate, HtmlServer } from "effect/ui/html";
import { vi } from "vitest";

import { SearchKeys } from "./search-keys.ts";

const BROWSERS = {
  "⌘K": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
  "Ctrl K": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
};

describe("the keys that search", () => {
  for (const [keys, userAgent] of Object.entries(BROWSERS)) {
    it.live(`are ${keys} on ${userAgent}`, () =>
      Effect.gen(function* () {
        vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
        const { html, state } = yield* HtmlServer.renderToHtml(SearchKeys, {});
        const container = document.createElement("div");
        container.innerHTML = html;
        document.body.replaceChildren(container);
        const shown = container.querySelector("kbd");
        assert.include(shown?.className, "invisible");

        yield* HtmlHydrate.hydrateEffect(SearchKeys, {}, container, state);
        yield* Effect.sleep("20 millis");
        assert.strictEqual(container.textContent, keys);
        assert.notInclude(shown?.className, "invisible");
      }),
    );
  }
});
