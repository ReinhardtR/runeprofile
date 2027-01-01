import { Effect, Schema } from "effect";
import { Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

const Message = UiSchema.TaggedEnum({ Looked: { isMac: Schema.Boolean } });

const LookForMac = Mount.make("LookForMac", {}, () =>
  Effect.sync(() => /Mac/.test(navigator.userAgent)),
);

/** For `aria-keyshortcuts` on the button that these are in. */
export const SEARCH_KEYS = "Control+K Meta+K";

/** The keys that open the search. The server can't know them, so until the
 * browser says which, their place is empty. */
export const SearchKeys = Html.component({
  name: "SearchKeys",
  model: Schema.Struct({ isMac: Schema.NullOr(Schema.Boolean) }),
  message: Message,
  restore: false,
}).make({
  init: () => ({ isMac: null }),
  update: (_, { isMac }) => ({ isMac }),
  view: (h, { isMac }) =>
    h.kbd
      .class(
        "ml-auto rounded-tag border border-border-strong px-1.5 font-sans text-xs font-semibold max-sm:hidden",
        isMac === null && "invisible",
      )
      .attr("aria-hidden", "true")
      .onMount(Mount.map(LookForMac(), (isMac) => Message.Looked({ isMac })))
      .children(isMac ? "⌘K" : "Ctrl K"),
});
