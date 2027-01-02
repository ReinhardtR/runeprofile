import { DateTime, Option, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Form } from "effect/ui/kit";

import { CompetitionPage } from "@runeprofile/contract/site/competitions";
import { boxClass } from "@runeprofile/ui/box";
import { buttonClass } from "@runeprofile/ui/button";
import { ChoiceRow } from "@runeprofile/ui/choice-row";
import { labelClass } from "@runeprofile/ui/input";
import { Note } from "@runeprofile/ui/note";
import { SelectField } from "@runeprofile/ui/select-field";
import { TextField } from "@runeprofile/ui/text-field";

import { messageOf } from "../customize/api.ts";
import { AppRoute } from "../routes.ts";
import { CompetitionPreview } from "./competition-preview.ts";
import { Draft, type DraftErrors, draftOf, readDraft } from "./draft.ts";
import { ChangeCompetition, CreateCompetition } from "./manage-api.ts";
import { BossFields, SkillFields } from "./metric-fields.ts";
import { fromField } from "./times.ts";

const Message = UiSchema.TaggedEnum({
  Changed: { draft: Draft },
  Submitted: {},
  Saved: { id: Schema.Finite },
  FailedToSave: { message: Schema.String },
});
type H = Html.H<typeof Message.Type>;

const Events = UiSchema.TaggedEnum({ Saved: { id: Schema.Finite } });

/** Also of one that started while the form was open. */
const startOf = (competition: CompetitionPage | undefined) => {
  if (!competition) return undefined;
  const startsAt = DateTime.makeUnsafe(competition.startsAt);
  const hasStarted =
    competition.status !== "planned" || !DateTime.isFutureUnsafe(startsAt);
  return hasStarted ? startsAt : undefined;
};

const isoIn = (field: string) =>
  Option.getOrUndefined(Option.map(fromField(field), DateTime.formatIso));

const Metrics = (h: H, draft: Draft, error: string | undefined) => {
  const change = (change: Partial<Draft>) =>
    Message.Changed({ draft: { ...draft, ...change } });
  const { kind, skills, bosses } = draft;
  return h.div
    .key("metrics")
    .class("flex flex-col gap-2")
    .children(
      h.div
        .class("flex flex-wrap items-center justify-between gap-x-4")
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
        ),
      kind === "skills"
        ? h.div
            .key("skills")
            .class("flex flex-col gap-1.5")
            .children(
              SkillFields(h, {
                picked: skills,
                onPick: (skills) => change({ skills }),
              }),
              error !== undefined &&
                h.p.class("text-xs text-danger").children(error),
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

const Times = (
  h: H,
  draft: Draft,
  options: {
    readonly errors: DraftErrors | undefined;
    readonly hasStarted: boolean;
  },
) => {
  const { errors, hasStarted } = options;
  const { startsNow, startsAt, endsAt } = draft;
  const change = (change: Partial<Draft>) =>
    Message.Changed({ draft: { ...draft, ...change } });
  return h.div
    .key("times")
    .class("grid items-start gap-x-4 gap-y-5 sm:grid-cols-2")
    .children(
      !hasStarted &&
        h.div
          .key("start")
          .class("flex flex-col gap-5")
          .children(
            SelectField(h, {
              props: {
                label: "Starts",
                value: startsNow ? "now" : "later",
                items: [
                  { value: "now", label: "Right away" },
                  { value: "later", label: "On another day or time" },
                ],
              },
              onEmit: ({ value }) => change({ startsNow: value === "now" }),
            }),
            !startsNow &&
              TextField(h, {
                key: "startsAt",
                label: "Starts at",
                type: "datetime-local",
                value: startsAt,
                error: errors?.start,
                onUpdate: (startsAt) => change({ startsAt }),
              }),
          ),
      TextField(h, {
        key: "endsAt",
        label: "Ends",
        type: "datetime-local",
        value: endsAt,
        error: errors?.end,
        onUpdate: (endsAt) => change({ endsAt }),
      }),
    );
};

/** Makes a competition or changes one, next to what the clan will see of it. */
export const CompetitionForm = Html.component({
  name: "CompetitionForm",
  props: Schema.Struct({
    /** Who is logged in. */
    username: Schema.String,
    clanName: Schema.String,
    /** Left out for a new one. */
    competition: Schema.optional(CompetitionPage),
    /** What is filled in stays, for when it's possible again. */
    isDisabled: Schema.Boolean,
  }),
  model: Schema.Struct({
    draft: Draft,
    /** From then on it says what is wrong. */
    isTried: Schema.Boolean,
    isBusy: Schema.Boolean,
    isSaved: Schema.Boolean,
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
    isSaved: false,
    problem: null,
  }),
  update: {
    Changed: ($, { draft }) => $.evolve({ draft, isSaved: false }),
    Submitted: ($) => {
      const { username, competition, isDisabled } = $.props;
      const { plan } = readDraft($.model.draft, {
        now: DateTime.nowUnsafe(),
        startedAt: startOf(competition),
      });
      if ($.model.isBusy || $.model.isSaved || isDisabled) return $.model;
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
    Saved: ($, message) =>
      $.evolve({ isBusy: false, isTried: false, isSaved: true }).emit(message),
    FailedToSave: ($, { message }) =>
      $.evolve({ isBusy: false, problem: message }),
  },
  view: (h, { draft, isTried, isBusy, isSaved, problem }) => {
    const { clanName, competition, isDisabled } = h.props;
    const startedAt = startOf(competition);
    const { errors } = isTried
      ? readDraft(draft, { now: DateTime.nowUnsafe(), startedAt })
      : { errors: undefined };
    const wrong = Object.values(errors ?? {}).filter(
      (error) => error !== undefined,
    );
    const label = competition ? (isSaved ? "Saved" : "Save") : "Create";

    return h.div
      .class(
        "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]",
      )
      .children(
        Form(h, {
          onEmit: { Submitted: () => Message.Submitted() },
          view: (form) =>
            form
              .root(h.form.class(boxClass, "flex min-w-0 flex-col gap-6"))
              .children(
                !startedAt && Metrics(h, draft, errors?.metrics),
                Times(h, draft, { errors, hasStarted: !!startedAt }),
                TextField(h, {
                  key: "title",
                  label: "Title",
                  value: draft.title,
                  error: errors?.title,
                  onUpdate: (title) =>
                    Message.Changed({ draft: { ...draft, title } }),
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
                  h.div.key("problem").children(
                    Note(h, {
                      variant: "danger",
                      isAlert: true,
                      children: problem,
                    }),
                  ),
                // What is wrong can be far above the button.
                wrong.length > 0 &&
                  h.p
                    .key("wrong")
                    .attr("role", "alert")
                    .class("text-danger")
                    .children(`Not saved yet. ${wrong.join(" ")}`),
                h.div
                  .key("buttons")
                  .class("flex flex-wrap gap-2")
                  .children(
                    // Not `disabled` for what passes: that loses the focus.
                    h.button
                      .attrs({
                        type: "submit",
                        "aria-disabled": isBusy || isSaved ? "true" : undefined,
                      })
                      .disabled(isDisabled)
                      .class(
                        buttonClass({ variant: "primary" }),
                        "aria-disabled:opacity-50",
                      )
                      .children(isBusy ? "Saving" : label),
                    h.a
                      .attr("href", AppRoute.ManageCompetitions.href())
                      .class(buttonClass())
                      .children(isSaved ? "Back" : "Cancel"),
                  ),
              ),
        }),
        CompetitionPreview(h, {
          props: {
            clanName,
            title: draft.title.trim(),
            metrics: draft[draft.kind],
            startsAt: startedAt
              ? competition?.startsAt
              : draft.startsNow
                ? undefined
                : isoIn(draft.startsAt),
            endsAt: isoIn(draft.endsAt),
            standing: startedAt &&
              competition && {
                total: competition.total,
                leaders: competition.players.slice(0, 3),
              },
          },
        }),
      );
  },
});
