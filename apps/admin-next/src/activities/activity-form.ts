import { Record, Result, Schema } from "effect";

import { Activity, ActivityType } from "@runeprofile/domain/activity";

import { readFields } from "../components/read-fields.ts";
import { NewActivity, type SavedActivity } from "./activities-api.ts";

/** What is typed so far, which doesn't have to make sense yet. */
export const TypedActivity = Schema.Struct({
  type: ActivityType,
  data: Schema.Record(Schema.String, Schema.String),
});
export interface TypedActivity extends Schema.Schema.Type<
  typeof TypedActivity
> {}

export const ActivityForm = Schema.Struct({
  ...TypedActivity.fields,
  date: Schema.String,
  time: Schema.String,
});
export interface ActivityForm extends Schema.Schema.Type<typeof ActivityForm> {}

export const fieldsOf = (
  type: ActivityType,
): Readonly<Record<string, Schema.Decoder<unknown>>> =>
  type === "maxed" ? {} : Activity.cases[type].fields.data.fields;

/** `now` as `2026-01-15 12:00:00`. */
export const newActivityForm = (now: string): ActivityForm => ({
  date: now.slice(0, 10),
  time: now.slice(11, 19),
  type: "level_up",
  data: {},
});

const isType = Schema.is(ActivityType);
const isObject = Schema.is(Schema.Record(Schema.String, Schema.Json));

const textOf = (value: Schema.Json) =>
  typeof value === "string" ? value : JSON.stringify(value);

/** Null for one of a type that we don't know. */
export const formOf = ({
  createdAt,
  data,
  type,
}: SavedActivity): ActivityForm | null =>
  isType(type)
    ? {
        date: createdAt.slice(0, 10),
        time: createdAt.slice(11, 19),
        type,
        data: isObject(data) ? Record.map(data, textOf) : {},
      }
    : null;

const readActivity = Schema.decodeUnknownResult(Activity);

export const readTyped = ({ data, type }: TypedActivity) => {
  const { errors, values } = readFields(fieldsOf(type), data);
  return {
    errors,
    activity: Record.isEmptyRecord(errors)
      ? Result.getOrElse(readActivity({ type, data: values }), () => null)
      : null,
  };
};

const isMoment = Schema.is(NewActivity.fields.createdAt);

export const readForm = ({ date, time, ...typed }: ActivityForm) => {
  const { activity, errors } = readTyped(typed);
  const createdAt = `${date} ${time.length === 5 ? `${time}:00` : time}`;
  return {
    activity,
    createdAt,
    errors: isMoment(createdAt)
      ? errors
      : { ...errors, createdAt: "This isn't a real date and time." },
  };
};
