import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { noDuplicateMount } from "./no-duplicate-mount.ts";

RuleTester.describe = describe;
RuleTester.it = it;

new RuleTester().run("no-duplicate-mount", noDuplicateMount, {
  valid: [
    {
      name: "one for each element",
      code: `h.div.onMount(Size()).children(h.canvas.onMount(Draw()));`,
    },
  ],
  invalid: [
    {
      name: "two on one element",
      code: `h.canvas.onMount(Draw()).class("stage").onMount(Size());`,
      errors: [{ messageId: "second" }],
    },
  ],
});
