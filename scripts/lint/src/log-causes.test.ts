import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";

import { logCauses } from "./log-causes.ts";

RuleTester.describe = describe;
RuleTester.it = it;

const bare = (name: string) => [{ messageId: "bare", data: { name } }];

new RuleTester().run("log-causes", logCauses, {
  valid: [
    {
      name: "a cause",
      code: `Effect.catchCause((cause) => Effect.logError("Failed", cause));`,
    },
    {
      name: "an error that is made into a cause",
      code: `Effect.catch((error) => Effect.logError("Failed", Cause.fail(error)));`,
    },
    {
      name: "a part of the error",
      code: `Effect.catch((error) => Effect.logError("Failed", error.status));`,
    },
    {
      name: "something else",
      code: `Effect.flatMap((status) => Effect.logError("Failed", status));`,
    },
  ],
  invalid: [
    {
      name: "an error",
      code: `Effect.catch((error) => Effect.logError("Failed", error));`,
      errors: bare("error"),
    },
    {
      name: "a defect, next to what we go on with",
      code: `Effect.catchDefect((defect) => Effect.as(Effect.logError("Failed", defect), null));`,
      errors: bare("defect"),
    },
    {
      name: "an error in a generator",
      code: `Effect.catch(Effect.fnUntraced(function* (error) { yield* Effect.logWarning("Failed", error); }));`,
      errors: bare("error"),
    },
    {
      name: "an error of one kind",
      code: `Effect.catchTags({ Down: (down) => Effect.logError("Failed", down) });`,
      errors: bare("down"),
    },
  ],
});
