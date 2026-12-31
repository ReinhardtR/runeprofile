import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Dialog } from "effect/ui/kit";

/** Slides out from behind the rail, and stays in view as the page scrolls. */
export const SideSheet = Html.component({
  name: "SideSheet",
  props: Schema.Struct({
    id: Schema.String,
    isOpen: Schema.Boolean,
  }),
  model: Schema.Null,
  message: UiSchema.TaggedEnum({ RequestedClose: {} }),
  events: UiSchema.TaggedEnum({ RequestedClose: {} }),
}).make({
  init: () => null,
  update: ($, event) => $.emit(event),
  parts: (p) =>
    p.child(Dialog, {
      props: {
        id: p.props.id,
        open: p.props.isOpen,
        modal: false,
        topLayer: false,
        nested: false,
        initialFocus: false,
      },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: ({ reason }) =>
          reason === "focus-out"
            ? undefined
            : ({ _tag: "RequestedClose" } as const),
        Settled: () => undefined,
      },
      parts: ({ portal, popup, title }) => ({
        portal,
        popup: p.part(popup, (b) =>
          b.class(
            "pointer-events-auto sticky top-0 h-dvh max-h-full w-[75vw] max-w-[400px] overflow-y-auto sm:max-w-sm overscroll-contain border-l bg-card/50 shadow-lg outline-none backdrop-blur-md [scrollbar-width:thin] data-open:animate-in data-open:slide-in-from-right data-open:duration-500 data-closed:animate-out data-closed:slide-out-to-right data-closed:duration-300",
          ),
        ),
        title: p.part(title, (b) => b.class("sr-only")),
      }),
    }),
});
