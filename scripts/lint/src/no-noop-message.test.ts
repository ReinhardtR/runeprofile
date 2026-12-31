import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { noNoopMessage } from "./no-noop-message.ts";

RuleTester.describe = describe;
RuleTester.it = it;

new RuleTester().run("no-noop-message", noNoopMessage, {
  valid: [
    {
      name: "messages that say what happened",
      code: `UiSchema.TaggedEnum({ ClickedSave: {}, FailedSave: {} });`,
    },
  ],
  invalid: [
    {
      name: "one that says nothing",
      code: `UiSchema.TaggedEnum({ ClickedSave: {}, NoOp: {} });`,
      errors: [{ messageId: "noop", data: { name: "NoOp" } }],
    },
  ],
});
