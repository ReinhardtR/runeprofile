import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { noModuleLevelMutableState } from "./no-module-level-mutable-state.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const state = (name: string) => ({ messageId: "state", data: { name } });

new RuleTester().run(
  "no-module-level-mutable-state",
  noModuleLevelMutableState,
  {
    valid: [
      {
        name: "kept by what the mount acquires",
        code: `
          export const HoldPage = Mount.make("HoldPage", {}, () => {
            let before = "";
            return Effect.acquireRelease(hold, release);
          });
        `,
      },
      { name: "a file without components", code: `let web;` },
    ],
    invalid: [
      {
        name: "next to a mount",
        code: `
          let holders = 0;
          export const HoldPage = Mount.make("HoldPage", {}, () => hold(holders++));
        `,
        errors: [state("holders")],
      },
      {
        name: "next to a component, exported",
        code: `
          export let last = null;
          export const Page = Html.component({ name: "Page" }).make({});
        `,
        errors: [state("last")],
      },
    ],
  },
);
