import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Form } from "effect/ui/kit";

import { buttonClass } from "./button.ts";
import { Modal } from "./modal.ts";

/** A question with one answer that does something, with or without fields. */
export const ModalForm = <M, C extends View.Children<M> = readonly []>(
  h: Html.H<M>,
  options: {
    readonly title: string;
    readonly description?: string;
    readonly submit: string;
    readonly isDangerous?: boolean;
    readonly isDisabled?: boolean;
    readonly isBusy: boolean;
    readonly onSubmit: () => M;
    readonly onClose: () => M;
    readonly children?: C;
  },
) =>
  Modal(h, {
    title: options.title,
    description: options.description,
    // Or nobody would hear how it ended.
    onClose: () => (options.isBusy ? undefined : options.onClose()),
    children: [
      Form(h, {
        onEmit: { Submitted: () => options.onSubmit() },
        view: (form) =>
          form.root(h.form.class("flex flex-col gap-4")).children(
            options.children,
            h.div.class("flex flex-wrap justify-end gap-2").children(
              h.button
                .class(buttonClass())
                .attr("type", "button")
                .disabled(options.isBusy)
                .on("click", options.onClose())
                .children("Cancel"),
              h.button
                .class(
                  buttonClass({
                    variant:
                      options.isDangerous === true ? "danger" : "primary",
                  }),
                )
                .attr("type", "submit")
                .disabled(options.isBusy || options.isDisabled === true)
                .children(options.submit),
            ),
          ),
      }),
    ],
  });
