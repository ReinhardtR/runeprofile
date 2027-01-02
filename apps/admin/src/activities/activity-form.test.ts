import { assert, describe, it } from "@effect/vitest";

import type { Activity } from "@runeprofile/domain/activity";

import { Timestamp } from "../api/timestamp.ts";
import { formOf, newActivityForm, readForm } from "./activity-form.ts";

const NOW = Timestamp.make("2026-01-15 12:00:00");
const { time, type } = newActivityForm(NOW);

describe("the form of an activity", () => {
  it("reads numbers and names as what they are", () => {
    assert.deepStrictEqual(
      readForm({
        date: "2026-01-15",
        time,
        type,
        data: { name: "Attack", level: " 99 " },
      }),
      {
        activity: { type: "level_up", data: { name: "Attack", level: 99 } },
        createdAt: NOW,
        errors: {},
      },
    );
  });

  it("says what is missing, also for a date that doesn't exist", () => {
    const { activity, errors } = readForm({
      date: "2026-02-30",
      time,
      type,
      data: {},
    });
    assert.isNull(activity);
    assert.deepStrictEqual(errors, {
      name: "Fill this in.",
      level: "Fill this in.",
      createdAt: "This isn't a real date and time.",
    });
  });

  it("gives back every kind as it was, also what the game doesn't have", () => {
    const saved: ReadonlyArray<Activity> = [
      { type: "maxed", data: {} },
      { type: "quest_completed", data: { questId: 1 } },
      { type: "pet_obtained", data: { itemId: 13262, count: 1 } },
    ];
    for (const { data, type } of saved) {
      const form = formOf({ id: "1", createdAt: NOW, type, data });
      assert.isNotNull(form);
      assert.deepStrictEqual(readForm(form).activity, { type, data });
    }
    assert.isNull(
      formOf({
        id: "1",
        createdAt: NOW,
        type: "quest_state_changed",
        data: {},
      }),
    );
  });
});
