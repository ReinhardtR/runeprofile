import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { noDanglingExpect } from "./no-dangling-expect.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const dangling = { messageId: "dangling" };

new RuleTester().run("no-dangling-expect", noDanglingExpect, {
  valid: [
    {
      name: "a check",
      code: `
        scene.expect(button).toExist();
        names.forEach((name) => scene.expect(name).toExist());
        function* test() { yield* play.expect(button).toBeAbsent(); }
      `,
    },
    { name: "one for later", code: `const row = scene.expect(button);` },
    { name: "vitest's own", code: `expect(value);` },
  ],
  invalid: [
    {
      name: "nothing after it",
      code: `scene.click("Add").expect(button);`,
      errors: [dangling],
    },
    {
      name: "a check that isn't called",
      code: `scene.expect(button).toExist;`,
      errors: [dangling],
    },
    {
      name: "for each of a list",
      code: `names.forEach((name) => scene.expect(name));`,
      errors: [dangling],
    },
  ],
});
