import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Dialog } from "effect/ui/kit";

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
      h.div
        .class("contents")
        .children(
          dialog
            .portal(h.div)
            ?.children(
              dialog.backdrop(h.div.class("backdrop")),
              dialog
                .viewport(h.div.class("viewport"))
                .children(
                  dialog
                    .popup(
                      h.div.class(
                        "popup holds-page",
                        options.isWide === true && "popup-wide",
                      ),
                    )
                    .children(
                      dialog.title(h.h2.class("title")).children(options.title),
                      options.description !== undefined &&
                        dialog
                          .description(h.p.class("hint"))
                          .children(options.description),
                      h.div.class("stack").children(options.children),
                    ),
                ),
            ),
        ),
  });
