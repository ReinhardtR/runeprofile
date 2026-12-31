import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Dialog } from "effect/ui/kit";

import { buttonClass } from "./button.ts";
import { CloseIcon } from "./icons.ts";

export const backdropClass = "fixed inset-0 animate-appear bg-black/60";

/** Open for as long as its owner draws it. */
export const Modal = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: {
    readonly title: string;
    readonly description?: string | undefined;
    readonly isWide?: boolean;
    readonly onClose: () => M | undefined;
    readonly children: C;
  },
) =>
  Dialog(h, {
    props: { open: true, modal: "trap-focus" },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: () => options.onClose(),
      Settled: () => undefined,
    },
    view: (dialog) =>
      h.div.class("contents").children(
        dialog.portal(h.div)?.children(
          dialog.backdrop(h.div.class(backdropClass)),
          dialog
            .viewport(
              h.div.class(
                "fixed inset-0 grid place-items-center overflow-y-auto p-6",
              ),
            )
            .children(
              dialog
                .popup(
                  h.div.class(
                    "holds-page relative flex w-full animate-appear flex-col gap-4 rounded-box border border-border-strong bg-popover p-box shadow-popup",
                    options.isWide === true ? "max-w-4xl" : "max-w-lg",
                  ),
                )
                .children(
                  h.div
                    .class("flex flex-col gap-2")
                    .children(
                      dialog
                        .title(h.h2.class("pr-8 text-title"))
                        .children(options.title),
                      options.description !== undefined &&
                        dialog
                          .description(
                            h.p.class(
                              "whitespace-pre-line text-muted-foreground",
                            ),
                          )
                          .children(options.description),
                    ),
                  h.div.class("flex flex-col gap-4").children(options.children),
                  dialog
                    .close(
                      h.button
                        .class(
                          buttonClass({
                            variant: "ghost",
                            size: "smallIcon",
                          }),
                          "absolute top-4 right-4",
                        )
                        .attr("aria-label", "Close"),
                    )
                    .children(CloseIcon(h).class("size-4")),
                ),
            ),
        ),
      ),
  });
