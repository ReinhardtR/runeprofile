import { Record, Schema } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Html } from "effect/ui/html";

import { ActivityType } from "@runeprofile/domain/activity";
import { Loading } from "@runeprofile/ui/nothing";
import { SelectField } from "@runeprofile/ui/select-field";
import { TextField } from "@runeprofile/ui/text-field";

import { type TypedActivity, fieldsOf } from "./activity-form.ts";
import { typeLabel } from "./describe-activity.ts";
import { DropField, pickFieldFor } from "./pick-fields.ts";

/** Only for the ones that have it since long ago. */
const OLD_TYPE = "combat_achievement_tier_completed";

const LABELS: Readonly<Record<string, string>> = {
  name: "Skill",
  level: "Level",
  itemId: "Item",
  areaId: "Area",
  tier: "Tier",
  tierId: "Tier",
  taskIndex: "Combat task",
  questId: "Quest",
  xp: "XP",
  value: "Value in gp",
  count: "How many they have now",
  boss: "Boss",
  kc: "Kill count",
};

const labelOf = (type: ActivityType, name: string) =>
  type === "pet_obtained" && name === "itemId" ? "Pet" : (LABELS[name] ?? name);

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
    names.map((name) => {
      const key = `${typed.type}-${name}`;
      const label = labelOf(typed.type, name);
      const value = typed.data[name] ?? "";
      const error = errors[name];
      const onUpdate = (value: string) => options.onUpdate(name, value);
      const onEmit = {
        Picked: ({ value }: { readonly value: string }) => onUpdate(value),
      };
      const props = { label, value, error };
      const Typed = () => TextField(h, { key, label, value, error, onUpdate });
      if (typed.type === "valuable_drop" && name === "itemId") {
        return DropField(h, {
          key,
          props,
          onEmit,
          // Its number is enough when the names don't load.
          fallback: (result) =>
            AsyncResult.isFailure(result) ? Typed() : Loading(h),
        });
      }
      const Pick = pickFieldFor(typed.type, name);
      return Pick === undefined ? Typed() : Pick(h, { key, props, onEmit });
    }),
    names.length === 0 &&
      h.p
        .class("text-muted-foreground")
        .children("This kind has no other details."),
  );
};
