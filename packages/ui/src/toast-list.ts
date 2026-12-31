import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

import { buttonClass } from "./button.ts";
import { CloseIcon } from "./icons.ts";

/** Everything below can post a toast with `$.send(ToastProvider, …)`. */
export const ToastList = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: { readonly children: C },
) =>
  ToastProvider(h, {
    props: { limit: 3 },
    view: (provider) =>
      h.div(
        h.div.class("contents").children(options.children),
        provider
          .viewport(
            h.div.class(
              "fixed inset-auto right-4 bottom-4 flex w-96 flex-col gap-2",
            ),
          )
          .children(
            provider.toasts.map((toast) =>
              provider
                .root({
                  element: h.div.class(
                    "relative flex animate-appear flex-col gap-1 rounded-box border bg-popover p-3 pr-10 text-popover-foreground shadow-popup data-[type=error]:border-destructive",
                  ),
                  toast,
                })
                .children(
                  provider
                    .title({ element: h.p.class("font-semibold"), toast })
                    .children(toast.title),
                  toast.description !== undefined &&
                    provider
                      .description({
                        element: h.p.class("text-muted-foreground"),
                        toast,
                      })
                      .children(toast.description),
                  provider
                    .close({
                      element: h.button
                        .class(
                          buttonClass({ variant: "ghost", size: "smallIcon" }),
                          "absolute top-2 right-2",
                        )
                        .attr("aria-label", `Dismiss "${toast.title}"`),
                      toast,
                    })
                    .children(CloseIcon(h).class("size-4")),
                ),
            ),
          ),
      ),
  });
