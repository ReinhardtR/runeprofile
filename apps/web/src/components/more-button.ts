import { Effect } from "effect";
import { Component, Mount, type Query, type View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";

const controls = () => [
  ...document.querySelectorAll<HTMLElement>("main :is(a[href], button)"),
];

/**
 * The button goes when there is no more. Whoever pressed it goes on at the
 * first of what came, instead of at the top of the page.
 */
const HandOverFocus = Mount.make(
  "HandOverFocus",
  {},
  (button: HTMLButtonElement) => {
    let before: HTMLElement | undefined;
    const onClick = () => {
      const all = controls();
      before = all[all.indexOf(button) - 1];
    };
    return Effect.acquireRelease(
      Effect.sync(() => button.addEventListener("click", onClick)),
      () =>
        Effect.sync(() => {
          const { activeElement, body } = document;
          const isLost = activeElement === body || activeElement === button;
          const last = before;
          if (!last || !isLost) return;
          // What came is only there after the button went.
          queueMicrotask(() => {
            const all = controls();
            const next = all[all.indexOf(last) + 1];
            if (last.isConnected) next?.focus({ preventScroll: true });
          });
        }),
    ).pipe(Effect.as(Component.noop));
  },
);

/** Under a list, for as long as there is more of it. */
export const MoreButton = <M>(
  h: Html.H<M>,
  options: {
    /** Left out when it is all here, and only has to be shown. */
    readonly more?: Query.More<unknown>;
    readonly onClick: M;
    readonly label?: string;
    /** Instead of "Loading...", without words of its own. */
    readonly spinner?: View.Input<M>;
  },
) => {
  const { label = "Show more", more, spinner } = options;
  if (more?._tag === "End") return undefined;
  // Not `disabled` then: that loses the focus of who pressed it.
  const isLoading = more?._tag === "Loading";
  return h.button
    .attrs({
      type: "button",
      "aria-disabled": isLoading ? "true" : undefined,
      "aria-label": isLoading && spinner !== undefined ? label : undefined,
    })
    .on("click", () => (isLoading ? undefined : options.onClick))
    .onMount(HandOverFocus())
    .class(buttonClass(), "w-full aria-disabled:opacity-50")
    .children(
      isLoading
        ? (spinner ?? "Loading...")
        : more?._tag === "Failed"
          ? "Couldn't load more. Try again"
          : label,
    );
};
