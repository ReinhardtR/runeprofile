import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { noRawEventAttribute } from "./no-raw-event-attribute.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const raw = (name: string, event: string) => ({
  messageId: "raw",
  data: { name, event },
});

new RuleTester().run("no-raw-event-attribute", noRawEventAttribute, {
  valid: [
    {
      name: "a handler, and an attribute that only looks like one",
      code: `h.button.on("click", Message.Clicked()).attr("data-online", "true");`,
    },
  ],
  invalid: [
    {
      name: "as an attribute or a property",
      code: `
        h.button.attr("onclick", "save()");
        h.input.attrs({ "aria-label": "Name", onKeyDown: "search()" });
        h.div.prop("onscroll", save);
      `,
      errors: [
        raw("onclick", "click"),
        raw("onKeyDown", "keydown"),
        raw("onscroll", "scroll"),
      ],
    },
  ],
});
