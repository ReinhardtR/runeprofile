import { Effect } from "effect";
import { Component, Mount, type Query } from "effect/ui";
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
  options: { readonly more: Query.More<unknown>; readonly onClick: M },
) => {
  const { _tag } = options.more;
  if (_tag === "End") return undefined;
  return h.button
    // A disabled one loses the focus of who pressed it.
    .attrs({
      type: "button",
      "aria-disabled": _tag === "Loading" ? "true" : undefined,
    })
    .on("click", () => (_tag === "Loading" ? undefined : options.onClick))
    .onMount(HandOverFocus())
    .class(buttonClass(), "w-full aria-disabled:opacity-50")
    .children(
      _tag === "Loading"
        ? "Loading..."
        : _tag === "Failed"
          ? "Couldn't load more. Try again"
          : "Show more",
    );
};
