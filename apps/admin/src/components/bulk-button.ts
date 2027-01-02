import { Array, Effect, Predicate, Schema } from "effect";
import { Command, Query, UiSchema, type View } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { buttonClass } from "@runeprofile/ui/button";
import { Modal } from "@runeprofile/ui/modal";
import { ModalForm } from "@runeprofile/ui/modal-form";
import { succeeded } from "@runeprofile/ui/toasts";

import type { Question } from "./action-button.ts";
import { yes } from "./yes.ts";

/** What happened to one of them, in words. */
export const Outcome = Schema.Struct({
  isDone: Schema.Boolean,
  text: Schema.String,
});
export interface Outcome extends Schema.Schema.Type<typeof Outcome> {}

const Message = UiSchema.TaggedEnum({
  Clicked: {},
  Cancelled: {},
  Confirmed: { keys: Schema.Array(Schema.String) },
  Answered: { outcome: Outcome },
  ClickedStop: {},
  Refreshed: {},
  ClosedReport: {},
});

const Events = UiSchema.TaggedEnum({
  Handled: { key: Schema.String },
});

interface Choice<T, M> {
  /** As they were when it was opened. */
  readonly items: ReadonlyArray<T>;
  /** With the keys of what to do it to. */
  readonly onConfirm: (keys: ReadonlyArray<string>) => M;
  readonly onClose: () => M;
}

/**
 * Does the same to a whole list, one after the other, so that it can stop in
 * between and one that fails doesn't take the others along.
 */
export const bulkButton = <T, E, R, V = never>(options: {
  readonly name: string;
  readonly item: Schema.Codec<T, E>;
  readonly keyOf: (item: T) => string;
  readonly label: (count: number) => string;
  readonly ask:
    | ((count: number) => Question)
    | {
        /** To do it to only some of them. */
        readonly choose: <M>(
          h: Html.H<M>,
          choice: Choice<T, M>,
        ) => View.Input<M, V>;
      };
  /** When all of them went well. */
  readonly done: (count: number) => string;
  readonly run: (item: T) => Command.Issued<Outcome, R, Outcome, "Effect">;
  /** Asked for again at the end, and not after each of them. */
  readonly refreshes: ReadonlyArray<Query.Target>;
}) => {
  const { ask, item, keyOf, label, name, refreshes, run } = options;
  const Refresh = Command.make("Refresh", {}, () =>
    Effect.as(Query.invalidate(...refreshes), Message.Refreshed()),
  );
  const send = (item: T) =>
    run(item).pipe(Command.map((outcome) => Message.Answered({ outcome })));
  const question = (
    h: Html.H<typeof Message.Type>,
    items: ReadonlyArray<T>,
  ) => {
    const onConfirm = (keys: ReadonlyArray<string>) =>
      Message.Confirmed({ keys });
    const onClose = () => Message.Cancelled();
    return Predicate.isFunction(ask)
      ? ModalForm(h, {
          ...ask(items.length),
          submit: yes(label(items.length)),
          isBusy: false,
          onSubmit: () => onConfirm(items.map(keyOf)),
          onClose,
        })
      : ask.choose(h, { items, onConfirm, onClose });
  };
  return Html.component({
    name,
    props: Schema.Struct({ items: Schema.Array(item) }),
    model: Schema.Struct({
      step: Schema.Literals(["idle", "asking", "running", "stopping"]),
      /** As they were when it was clicked, and then only the chosen ones. */
      items: Schema.Array(item),
      done: Schema.Int,
      problems: Schema.Array(Schema.String),
      hasReport: Schema.Boolean,
    }),
    message: Message,
    restore: false,
    events: Events,
  }).make({
    init: () => ({
      step: "idle",
      items: [],
      done: 0,
      problems: [],
      hasReport: false,
    }),
    update: {
      Clicked: ($) => $.evolve({ step: "asking", items: $.props.items }),
      Cancelled: ($) => $.evolve({ step: "idle" }),
      Confirmed: ($, { keys }) => {
        const items = $.model.items.filter((item) =>
          keys.includes(keyOf(item)),
        );
        const [first] = items;
        return $.model.step !== "asking" || first === undefined
          ? $.model
          : $.set({
              step: "running",
              items,
              done: 0,
              problems: [],
              hasReport: false,
            }).run(send(first));
      },
      ClickedStop: ($) =>
        $.model.step === "running" ? $.evolve({ step: "stopping" }) : $.model,
      Answered: ($, { outcome }) => {
        const { items, step } = $.model;
        const current = items[$.model.done];
        if (current === undefined) return $.model;
        const done = $.model.done + 1;
        const next = items[done];
        const evolved = $.evolve({
          done,
          problems: (problems) =>
            outcome.isDone ? problems : Array.append(problems, outcome.text),
        });
        const told = outcome.isDone
          ? evolved.emit(Events.Handled({ key: keyOf(current) }))
          : evolved;
        return step === "running" && next !== undefined
          ? told.run(send(next))
          : told.run(Refresh.make());
      },
      Refreshed: ($) => {
        const { done, items, problems } = $.model;
        const isAll = done === items.length;
        const well = done - problems.length;
        const next = $.evolve({ step: "idle", hasReport: problems.length > 0 });
        return problems.length > 0
          ? next
          : next.send(
              ToastProvider,
              succeeded(
                isAll
                  ? options.done(well)
                  : `Stopped after ${well} of ${items.length}`,
              ),
            );
      },
      ClosedReport: ($) => $.evolve({ hasReport: false }),
    },
    view: (h, { done, hasReport, items, problems, step }) => {
      const count = h.props.items.length;
      const isRunning = step === "running" || step === "stopping";
      return h.span.class("empty:hidden").children(
        isRunning
          ? h.span
              .key("running")
              .class("flex items-center gap-2")
              .children(
                h.span
                  .attr("role", "status")
                  .class("text-muted-foreground tabular-nums")
                  .children(`${done} of ${items.length}`),
                h.button
                  .class(buttonClass())
                  .attr("type", "button")
                  .disabled(step === "stopping")
                  .on("click", Message.ClickedStop())
                  .children("Stop"),
              )
          : count > 1 &&
              h.button
                .key("start")
                .class(buttonClass())
                .attr("type", "button")
                .on("click", Message.Clicked())
                .children(label(count)),
        step === "asking" && question(h, items),
        hasReport &&
          Modal(h, {
            title: `${done - problems.length} done, ${problems.length} not`,
            description:
              done < items.length
                ? `You stopped after ${done} of ${items.length}.`
                : undefined,
            onClose: () => Message.ClosedReport(),
            children: [
              h.ul
                .class("flex max-h-96 flex-col gap-2 overflow-y-auto")
                .children(
                  problems.map((problem) =>
                    h.li.key(problem).children(problem),
                  ),
                ),
            ],
          }),
      );
    },
  });
};
