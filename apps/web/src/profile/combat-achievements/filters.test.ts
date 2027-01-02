import { assert, describe, it } from "@effect/vitest";

import { exampleProfile } from "../../testing/example-profile.ts";
import { filterTasks, filtersOf, searchOf } from "./filters.ts";
import { caProgress } from "./progress.ts";

describe("filters", () => {
  it("leaves filters at their default out of the URL", () => {
    const search = searchOf({ ...filtersOf({}), tierId: 3 });
    assert.deepStrictEqual(search, {
      "ca-view": undefined,
      "ca-tier": 3,
      "ca-type": undefined,
      "ca-monster": undefined,
      "ca-completed": undefined,
      "ca-bosses": undefined,
    });
  });

  it("reads back what it wrote", () => {
    const filters = {
      view: "bosses",
      tierId: 2,
      type: "Speed",
      monster: "Zulrah",
      completion: "incomplete",
      bosses: "incomplete",
    } as const;
    assert.deepStrictEqual(filtersOf(searchOf(filters)), filters);
  });

  it("only keeps the tasks that pass all of them", () => {
    const { tasks } = caProgress(exampleProfile);
    const [task] = tasks;
    assert.isDefined(task);
    const progress = {
      tasks,
      completed: new Set([task.index]),
      completedCount: 1,
    };
    assert.deepStrictEqual(
      filterTasks(progress, filtersOf({ "ca-completed": "completed" })),
      [task],
    );
    assert.isEmpty(
      filterTasks(
        progress,
        filtersOf({ "ca-completed": "completed", "ca-monster": "Nobody" }),
      ),
    );
  });
});
