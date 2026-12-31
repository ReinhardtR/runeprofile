import { Record, Schema } from "effect";
import type { Html } from "effect/ui/html";

import { ActivityType } from "@runeprofile/domain/activity";
import { SelectField } from "@runeprofile/ui/select-field";
import { TextField } from "@runeprofile/ui/text-field";

import { type TypedActivity, fieldsOf } from "./activity-form.ts";
import { typeLabel } from "./describe-activity.ts";

/** Only for the ones that have it since long ago. */
const OLD_TYPE = "combat_achievement_tier_completed";

const LABELS: Readonly<Record<string, string>> = {
  name: "Skill, or Overall for the total",
  level: "Level",
  itemId: "Item ID",
  areaId: "Area ID",
  tier: "Tier, 0 is easy and 3 is elite",
  tierId: "Tier ID",
  taskIndex: "Task index",
  questId: "Quest ID",
  xp: "XP",
  value: "Value in gp",
  count: "How many they have now",
  boss: "Boss, as on the hiscores",
  kc: "Kill count",
};

const isType = Schema.is(ActivityType);

/** The type of an activity, and what belongs to that type. */
export const ActivityFields = <M>(
  h: Html.H<M>,
  options: {
    readonly typed: TypedActivity;
    readonly errors: Readonly<Record<string, string>>;
    readonly onPickType: (type: ActivityType) => M;
    readonly onUpdate: (name: string, value: string) => M;
  },
) => {
  const { errors, typed } = options;
  const names = Record.keys(fieldsOf(typed.type));
  const items = ActivityType.literals
    .filter((type) => type !== OLD_TYPE || type === typed.type)
    .map((value) => ({ value, label: typeLabel(value) }));
  return h.div.class("flex flex-col gap-4").children(
    SelectField(h, {
      key: "type",
      props: { label: "Kind", value: typed.type, items },
      onEmit: {
        Picked: ({ value }) =>
          isType(value) ? options.onPickType(value) : undefined,
      },
    }),
    names.map((name) =>
      TextField(h, {
        key: `${typed.type}-${name}`,
        label: LABELS[name] ?? name,
        value: typed.data[name] ?? "",
        error: errors[name],
        onUpdate: (value) => options.onUpdate(name, value),
      }),
    ),
    names.length === 0 &&
      h.p
        .class("text-muted-foreground")
        .children("This kind has no other details."),
  );
};
