import { DateTime, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Competition } from "@runeprofile/contract/site/competitions";
import { ChoiceRow } from "@runeprofile/ui/choice-row";
import { labelClass } from "@runeprofile/ui/input";
import { ModalForm } from "@runeprofile/ui/modal-form";
import { Note } from "@runeprofile/ui/note";
import { TextField } from "@runeprofile/ui/text-field";

import { messageOf } from "../customize/api.ts";
import { Draft, draftOf, readDraft } from "./draft.ts";
import { ChangeCompetition, CreateCompetition } from "./manage-api.ts";
import { BossFields, SkillFields } from "./metric-fields.ts";

const Message = UiSchema.TaggedEnum({
  Changed: { draft: Draft },
  Submitted: {},
  Saved: { id: Schema.Finite },
  FailedToSave: { message: Schema.String },
  Closed: {},
});
type H = Html.H<typeof Message.Type>;

const Events = UiSchema.TaggedEnum({
  Saved: { id: Schema.Finite },
  Closed: {},
});

const startOf = (competition: Competition | undefined) =>
  competition && competition.status !== "planned"
    ? DateTime.makeUnsafe(competition.startsAt)
    : undefined;

const ErrorText = (h: H, error: string | undefined) =>
  error !== undefined &&
  h.p.key("error").class("text-xs text-danger").children(error);

const Metrics = (h: H, draft: Draft, error: string | undefined) => {
  const change = (change: Partial<Draft>) =>
    Message.Changed({ draft: { ...draft, ...change } });
  const { kind, skills, bosses } = draft;
  return h.div
    .key("metrics")
    .class("flex flex-col gap-2")
    .children(
      h.p.class(labelClass).children("What counts"),
      ChoiceRow(h, {
        label: "What counts",
        choices: [
          {
            label: "Skills",
            isPicked: kind === "skills",
            onPick: change({ kind: "skills" }),
          },
          {
            label: "Bosses",
            isPicked: kind === "bosses",
            onPick: change({ kind: "bosses" }),
          },
        ],
      }),
      kind === "skills"
        ? h.div
            .key("skills")
            .class("flex flex-col gap-1.5")
            .children(
              SkillFields(h, {
                picked: skills,
                onPick: (skills) => change({ skills }),
              }),
              ErrorText(h, error),
            )
        : h.div.key("bosses").children(
            BossFields(h, {
              picked: bosses,
              error,
              onPick: (bosses) => change({ bosses }),
            }),
          ),
    );
};

const Start = (h: H, draft: Draft, error: string | undefined) => {
  const { startsNow, startsAt } = draft;
  const change = (change: Partial<Draft>) =>
    Message.Changed({ draft: { ...draft, ...change } });
  return h.div
    .key("start")
    .class("flex flex-col gap-2")
    .children(
      h.p.class(labelClass).children("Start"),
      ChoiceRow(h, {
        label: "Start",
        choices: [
          {
            label: "Right away",
            isPicked: startsNow,
            onPick: change({ startsNow: true }),
          },
          {
            label: "Later",
            isPicked: !startsNow,
            onPick: change({ startsNow: false }),
          },
        ],
      }),
      !startsNow &&
        TextField(h, {
          key: "startsAt",
          label: "Starts at",
          type: "datetime-local",
          value: startsAt,
          error,
          onUpdate: (startsAt) => change({ startsAt }),
        }),
    );
};

/** Makes a competition, or changes one. */
export const CompetitionForm = Html.component({
  name: "CompetitionForm",
  props: Schema.Struct({
    /** Who is logged in. */
    username: Schema.String,
    /** Left out for a new one. */
    competition: Schema.optional(Competition),
  }),
  model: Schema.Struct({
    draft: Draft,
    /** From then on it says what is wrong. */
    isTried: Schema.Boolean,
    isBusy: Schema.Boolean,
    problem: Schema.NullOr(Schema.String),
  }),
  message: Message,
  events: Events,
  restore: false,
}).make({
  init: ($) => ({
    draft: draftOf($.props.competition, DateTime.nowUnsafe()),
    isTried: false,
    isBusy: false,
    problem: null,
  }),
  update: {
    Changed: ($, { draft }) => $.evolve({ draft }),
    Submitted: ($) => {
      const { username, competition } = $.props;
      const { plan } = readDraft($.model.draft, {
        now: DateTime.nowUnsafe(),
        startedAt: startOf(competition),
      });
      if ($.model.isBusy) return $.model;
      if (!plan) return $.evolve({ isTried: true, problem: null });
      const { title, metrics, startsAt, endsAt } = plan;
      const payload = { username, title, metrics, startsAt, endsAt };
      const handlers = {
        onSuccess: ({ id }: { readonly id: number }) => Message.Saved({ id }),
        onFailure: (error: Parameters<typeof messageOf>[0]) =>
          Message.FailedToSave({ message: messageOf(error) }),
      };
      return $.evolve({ isBusy: true, problem: null }).run(
        competition
          ? ChangeCompetition.make({
              params: { id: competition.id },
              payload,
            }).pipe(Command.match(handlers))
          : CreateCompetition.make({ payload }).pipe(Command.match(handlers)),
      );
    },
    Saved: ($, message) => $.evolve({ isBusy: false }).emit(message),
    FailedToSave: ($, { message }) =>
      $.evolve({ isBusy: false, problem: message }),
    Closed: ($, message) => $.emit(message),
  },
  view: (h, { draft, isTried, isBusy, problem }) => {
    const { competition } = h.props;
    const startedAt = startOf(competition);
    const { errors } = isTried
      ? readDraft(draft, { now: DateTime.nowUnsafe(), startedAt })
      : { errors: undefined };
    const change = (change: Partial<Draft>) =>
      Message.Changed({ draft: { ...draft, ...change } });
    return ModalForm(h, {
      title: competition ? "Change competition" : "New competition",
      submit: isBusy ? "Saving" : competition ? "Save" : "Create",
      isBusy,
      onSubmit: () => Message.Submitted(),
      onClose: () => Message.Closed(),
      children: [
        TextField(h, {
          key: "title",
          label: "Title",
          value: draft.title,
          error: errors?.title,
          onUpdate: (title) => change({ title }),
        }),
        !startedAt && Metrics(h, draft, errors?.metrics),
        !startedAt && Start(h, draft, errors?.start),
        TextField(h, {
          key: "endsAt",
          label: "Ends at",
          type: "datetime-local",
          value: draft.endsAt,
          error: errors?.end,
          onUpdate: (endsAt) => change({ endsAt }),
        }),
        h.p
          .key("zone")
          .class("text-xs text-muted-foreground")
          .children(
            startedAt
              ? "It has started, so what counts can't change anymore. The time is in your own time zone."
              : "Times are in your own time zone. Everyone in the clan takes part.",
          ),
        problem !== null &&
          h.div
            .key("problem")
            .children(
              Note(h, { variant: "danger", isAlert: true, children: problem }),
            ),
      ],
    });
  },
});
