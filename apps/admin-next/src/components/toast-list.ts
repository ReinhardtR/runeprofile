import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";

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
        provider.viewport(h.div.class("toasts")).children(
          provider.toasts.map((toast) =>
            provider.root({ element: h.div.class("toast"), toast }).children(
              provider
                .title({ element: h.strong, toast })
                .children(toast.title),
              toast.description !== undefined &&
                provider
                  .description({ element: h.p, toast })
                  .children(toast.description),
              provider
                .close({
                  element: h.button.class("link").attr("aria-label", "Dismiss"),
                  toast,
                })
                .children("×"),
            ),
          ),
        ),
      ),
  });
