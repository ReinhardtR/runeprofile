import { assert, describe, it } from "@effect/vitest";
import { Router } from "effect/ui";
import { Story } from "effect/ui/testing";

import { AppRoute } from "../routes.ts";
import { Message } from "./messages.ts";
import { ProgressPage } from "./progress-page.ts";

const route = AppRoute.Progress({
  params: { username: "Example" },
  search: {},
});
const DAYS = { from: 20_480, to: 20_484 };

describe("the days on the progress page", () => {
  it("are of the period that was picked last, in whatever order", () => {
    Story.explore(
      ProgressPage,
      { route },
      {
        messages: ({ stepsBack }) => [
          Message.PickedPeriod({ period: "week" }),
          Message.PickedView({ view: "log" }),
          Message.PickedDays({ days: DAYS }),
          Message.PickedCalendarDay({ day: DAYS.to }),
          Message.ClearedDays(),
          ...(stepsBack < 3 ? [Message.Stepped({ steps: 1 })] : []),
          ...(stepsBack > 0 ? [Message.Stepped({ steps: -1 })] : []),
        ],
        commands: [[Router.PatchSearch, { success: ["navigated"] }]],
        transition: ({ message, after }) => {
          if (message._tag === "PickedPeriod") {
            assert.deepStrictEqual(after, { stepsBack: 0, selection: null });
          }
          // The days that were picked can be outside of the new period.
          if (message._tag === "Stepped") assert.isNull(after.selection);
        },
        invariant: ({ model }) => model.stepsBack >= 0,
        depth: 5,
      },
    );
  });
});
