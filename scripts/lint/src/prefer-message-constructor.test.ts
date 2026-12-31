import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { preferMessageConstructor } from "./prefer-message-constructor.ts";

RuleTester.describe = describe;
RuleTester.it = it;

new RuleTester().run("prefer-message-constructor", preferMessageConstructor, {
  valid: [
    {
      name: "its constructor",
      code: `h.button.on("click", Message.Expanded());`,
    },
  ],
  invalid: [
    {
      name: "written out",
      code: `h.button.on("click", { _tag: "Expanded" });`,
      errors: [{ messageId: "literal", data: { name: "Expanded" } }],
    },
  ],
});
