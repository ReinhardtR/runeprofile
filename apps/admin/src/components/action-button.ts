import { Predicate, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import {
  type ButtonSize,
  type ButtonVariant,
  buttonClass,
} from "@runeprofile/ui/button";
import type { TrashIcon } from "@runeprofile/ui/icons";
import { ModalForm } from "@runeprofile/ui/modal-form";
import { failed, succeeded } from "@runeprofile/ui/toasts";

import { type Failure, whatFailed } from "../api/api-error.ts";
import { yes } from "./yes.ts";

export interface Question {
  readonly title: string;
  readonly description?: string;
  readonly isDangerous?: boolean;
}

const Message = UiSchema.TaggedEnum({
  Clicked: {},
  Cancelled: {},
  Confirmed: {},
  Succeeded: { title: Schema.String },
  Failed: { title: Schema.String, reason: Schema.String },
});

const Events = UiSchema.TaggedEnum({ Done: {} });

/** A button that does one thing, once however often it is clicked. */
export const actionButton = <P extends object, E, A, R>(options: {
  readonly name: string;
  readonly props: Schema.Codec<P, E>;
  readonly label: (props: P) => string;
  /** The label and what it is about, for who can't see what is next to it. */
  readonly fullLabel?: (props: P) => string;
  /** Instead of the label, that is then only for who can't see it. */
  readonly icon?: typeof TrashIcon;
  readonly variant?: ButtonVariant | ((props: P) => ButtonVariant);
  readonly size?: ButtonSize;
  readonly isDisabled?: (props: P) => boolean;
  /** Asks first, unless this has no question. */
  readonly ask?: (props: P) => Question | null;
  readonly run: (props: P) => Command.Unmatched<A, Failure, R, "Effect">;
  readonly done: (props: P, answer: A) => string;
}) => {
  const { done, fullLabel, icon, isDisabled, label, name, props, run } =
    options;
  const ask = (props: P) => options.ask?.(props) ?? null;
  const nameOf = fullLabel ?? label;
  const send = (props: P) =>
    run(props).pipe(
      Command.match({
        onSuccess: (answer: A) =>
          Message.Succeeded({ title: done(props, answer) }),
        onFailure: (failure: Failure) =>
          Message.Failed(
            whatFailed(failure, {
              failed: `Not done: ${nameOf(props)}`,
              unsure: `Maybe done: ${nameOf(props)}`,
            }),
          ),
      }),
    );
  return Html.component({
    name,
    props,
    model: Schema.Struct({ isAsking: Schema.Boolean, isBusy: Schema.Boolean }),
    message: Message,
    restore: false,
    events: Events,
  }).make({
    init: () => ({ isAsking: false, isBusy: false }),
    update: {
      Clicked: ($) => {
        if ($.model.isBusy) return $.model;
        return ask($.props) === null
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
      Failed: ($, { reason, title }) =>
        $.set({ isAsking: false, isBusy: false }).send(
          ToastProvider,
          failed(title, reason),
        ),
    },
    view: (h, { isAsking, isBusy }) => {
      const question = isAsking ? ask(h.props) : null;
      const { variant = "secondary" } = options;
      return h.span.class("contents").children(
        h.button
          .class(
            buttonClass({
              variant: Predicate.isFunction(variant)
                ? variant(h.props)
                : variant,
              size:
                options.size ?? (icon === undefined ? "normal" : "smallIcon"),
            }),
          )
          .attrs({
            type: "button",
            "aria-label": (fullLabel ?? (icon && label))?.(h.props),
            title: icon && label(h.props),
          })
          .disabled(isBusy || isDisabled?.(h.props) === true)
          // The second click of a double click can land on what took its place.
          .on("click", ({ clickCount }) =>
            clickCount > 1 ? undefined : Message.Clicked(),
          )
          .children(icon?.(h).class("size-4") ?? label(h.props)),
        question !== null &&
          ModalForm(h, {
            ...question,
            submit: yes(label(h.props)),
            isBusy,
            onSubmit: () => Message.Confirmed(),
            onClose: () => Message.Cancelled(),
          }),
      );
    },
  });
};
