import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { noModelSpread } from "./no-model-spread.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const spread = { messageId: "spread" };

new RuleTester().run("no-model-spread", noModelSpread, {
  valid: [
    {
      name: "evolve",
      code: `const Closed = ($) => $.evolve({ isOpen: false });`,
    },
    {
      name: "the Model as what a Command gets",
      code: `const Saved = ($) => $.run(Save.make({ ...$.model, id }));`,
    },
  ],
  invalid: [
    {
      name: "the next Model",
      code: `
        const Closed = ($) => ({ ...$.model, isOpen: false });
        const Opened = ($) => $.set({ ...$.model, isOpen: true }).run(Load.make());
        const Toggled = ($) => ($.model.isOpen ? $.model : { ...$.model, isOpen: true });
      `,
      errors: [spread, spread, spread],
    },
  ],
});
