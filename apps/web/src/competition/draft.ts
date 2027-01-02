import { DateTime, Option, Schema } from "effect";

import type {
  Competition,
  CompetitionPlan,
} from "@runeprofile/contract/site/competitions";
import {
  MAX_TITLE,
  TIME_PROBLEMS,
  problemWithTimes,
} from "@runeprofile/domain/competitions";

import { unitOf } from "./metrics.ts";
import { fromField, toField } from "./times.ts";

export const Kind = Schema.Literals(["skills", "bosses"]);

/** What is filled in, as it was typed. */
export const Draft = Schema.Struct({
  title: Schema.String,
  kind: Kind,
  /** Both are kept, for who looks at the other kind and comes back. */
  skills: Schema.Array(Schema.String),
  bosses: Schema.Array(Schema.String),
  startsNow: Schema.Boolean,
  startsAt: Schema.String,
  endsAt: Schema.String,
});
export type Draft = typeof Draft.Type;

/** A new one takes a week. */
export const draftOf = (
  competition: Competition | undefined,
  now: DateTime.Utc,
): Draft => {
  if (!competition) {
    return {
      title: "",
      kind: "skills",
      skills: [],
      bosses: [],
      startsNow: true,
      startsAt: toField(DateTime.add(now, { days: 1 })),
      endsAt: toField(DateTime.add(now, { days: 7 })),
    };
  }
  const { title, metrics, startsAt, endsAt } = competition;
  const isSkills = unitOf(metrics) === "XP";
  return {
    title,
    kind: isSkills ? "skills" : "bosses",
    skills: isSkills ? metrics : [],
    bosses: isSkills ? [] : metrics,
    startsNow: false,
    startsAt: toField(DateTime.makeUnsafe(startsAt)),
    endsAt: toField(DateTime.makeUnsafe(endsAt)),
  };
};

export interface DraftErrors {
  readonly metrics: string | undefined;
  readonly start: string | undefined;
  readonly end: string | undefined;
  readonly title: string | undefined;
}

const PICK_A_TIME = "Pick a date and a time.";

const titleError = (title: string) => {
  if (title === "") return "Give it a title.";
  return title.length > MAX_TITLE
    ? `A title can have up to ${MAX_TITLE} characters.`
    : undefined;
};

/** What to save, or what is wrong with it. */
export const readDraft = (
  draft: Draft,
  {
    now,
    startedAt,
  }: {
    readonly now: DateTime.Utc;
    /** For one that is running. Only its title and end can change. */
    readonly startedAt: DateTime.Utc | undefined;
  },
): { readonly plan?: CompetitionPlan; readonly errors: DraftErrors } => {
  const title = draft.title.trim();
  const metrics = draft[draft.kind];
  const end = Option.getOrUndefined(fromField(draft.endsAt));
  const later = Option.getOrUndefined(fromField(draft.startsAt));
  const start = startedAt ?? (draft.startsNow ? now : later);
  const problem =
    start &&
    end &&
    problemWithTimes(
      {
        startsAt: DateTime.toEpochMillis(start),
        endsAt: DateTime.toEpochMillis(end),
      },
      {
        now: DateTime.toEpochMillis(now),
        hasStarted: startedAt !== undefined,
      },
    );
  const isAboutStart =
    problem === "starts_in_the_past" || problem === "starts_too_late";
  // From top to bottom, as they are told in one line too.
  const errors = {
    metrics:
      metrics.length > 0
        ? undefined
        : draft.kind === "skills"
          ? "Pick at least one skill."
          : "Pick at least one boss.",
    start: start
      ? problem && isAboutStart
        ? TIME_PROBLEMS[problem]
        : undefined
      : PICK_A_TIME,
    end: end
      ? problem && !isAboutStart
        ? TIME_PROBLEMS[problem]
        : undefined
      : PICK_A_TIME,
    title: titleError(title),
  };
  const isRight = Object.values(errors).every((error) => error === undefined);
  return {
    errors,
    ...(isRight &&
      end && {
        plan: {
          title,
          metrics,
          startsAt: startedAt ?? (draft.startsNow || !later ? null : later),
          endsAt: end,
        },
      }),
  };
};
