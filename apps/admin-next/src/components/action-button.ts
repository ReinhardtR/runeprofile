import { Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { type Failure, messageOf } from "../api/api-error.ts";
import { ModalForm } from "./modal-form.ts";
import { failed, succeeded } from "./toasts.ts";

interface Question {
  readonly title: string;
  readonly description?: string;
  readonly isDangerous?: boolean;
}

const Message = UiSchema.TaggedEnum({
  Clicked: {},
  Cancelled: {},
  Confirmed: {},
  Succeeded: { title: Schema.String },
  Failed: { reason: Schema.String },
});

const Events = UiSchema.TaggedEnum({ Done: {} });

/** A button that does one thing, once however often it is clicked. */
export const actionButton = <P extends object, E, A, R>(options: {
  readonly name: string;
  readonly props: Schema.Codec<P, E>;
  readonly label: (props: P) => string;
  readonly isDisabled?: (props: P) => boolean;
  /** Asks first. */
  readonly ask?: (props: P) => Question;
  readonly run: (props: P) => Command.Unmatched<A, Failure, R, "Effect">;
  readonly done: (props: P, answer: A) => string;
}) => {
  const { ask, done, isDisabled, label, name, props, run } = options;
  const send = (props: P) =>
    run(props).pipe(
      Command.match({
        onSuccess: (answer: A) =>
          Message.Succeeded({ title: done(props, answer) }),
        onFailure: (failure: Failure) =>
          Message.Failed({ reason: messageOf(failure) }),
      }),
    );
  return Html.component({
    name,
    props,
    model: Schema.Struct({ isAsking: Schema.Boolean, isBusy: Schema.Boolean }),
    message: Message,
    events: Events,
  }).make({
    init: () => ({ isAsking: false, isBusy: false }),
    update: {
      Clicked: ($) => {
        if ($.model.isBusy) return $.model;
        return ask === undefined
          ? $.evolve({ isBusy: true }).run(send($.props))
          : $.evolve({ isAsking: true });
      },
      Cancelled: ($) => $.evolve({ isAsking: false }),
      Confirmed: ($) =>
        $.model.isBusy
          ? $.model
          : $.evolve({ isBusy: true }).run(send($.props)),
      Succeeded: ($, { title }) =>
        $.set({ isAsking: false, isBusy: false })
          .emit(Events.Done())
          .send(ToastProvider, succeeded(title)),
      Failed: ($, { reason }) =>
        $.set({ isAsking: false, isBusy: false }).send(
          ToastProvider,
          failed(`Not done: ${label($.props)}`, reason),
        ),
    },
    view: (h, { isAsking, isBusy }) =>
      h.span(
        h.button
          .class("button")
          .attr("type", "button")
          .disabled(isBusy || isDisabled?.(h.props) === true)
          .on("click", Message.Clicked())
          .children(label(h.props)),
        isAsking &&
          ask !== undefined &&
          ModalForm(h, {
            ...ask(h.props),
            submit: label(h.props),
            isBusy,
            onSubmit: () => Message.Confirmed(),
            onClose: () => Message.Cancelled(),
          }),
      ),
  });
};
