import type { Query } from "effect/ui";
import type { Html } from "effect/ui/html";

import { buttonClass } from "@runeprofile/ui/button";

/** Under a list, for as long as there is more of it. */
export const MoreButton = <M>(
  h: Html.H<M>,
  options: { readonly more: Query.More<unknown>; readonly onClick: M },
) => {
  const { _tag } = options.more;
  if (_tag === "End") return undefined;
  return h.button
    .attr("type", "button")
    .disabled(_tag === "Loading")
    .on("click", options.onClick)
    .class(buttonClass(), "w-full")
    .children(
      _tag === "Loading"
        ? "Loading..."
        : _tag === "Failed"
          ? "Couldn't load more. Try again"
          : "Show more",
    );
};
