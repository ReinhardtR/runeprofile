import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { noOverriddenKitAttributes } from "./no-overridden-kit-attributes.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const owned = (kit: string, attribute: string) => ({
  messageId: "owned",
  data: { kit, attribute },
});

new RuleTester().run(
  "no-overridden-kit-attributes",
  noOverriddenKitAttributes,
  {
    valid: [
      {
        name: "through props, and attributes the kit leaves alone",
        code: `
          import { Button } from "effect/ui/kit";
          Button(h, { props: { type: "submit" } }).attr("aria-label", "Save").children("Save");
        `,
      },
      {
        name: "a button of our own",
        code: `
          import { Button } from "../components/button.ts";
          Button(h, {}).attr("type", "submit");
        `,
      },
    ],
    invalid: [
      {
        name: "after the call and on the element",
        code: `
          import { Button, DialogTrigger } from "effect/ui/kit";
          Button(h).class("primary").attr("type", "submit").disabled(isSaving);
          DialogTrigger(h, { element: h.button.attrs({ type: "button", title: "Menu" }) });
        `,
        errors: [
          owned("Button", "type"),
          owned("Button", "disabled"),
          owned("DialogTrigger", "type"),
        ],
      },
    ],
  },
);
