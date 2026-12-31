import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Dialog } from "effect/ui/kit";

const Message = UiSchema.TaggedEnum({ RequestedClose: {} });

/** Slides out from behind the rail, and stays in view as the page scrolls. */
export const SideSheet = Html.component({
  name: "SideSheet",
  props: Schema.Struct({
    id: Schema.String,
    isOpen: Schema.Boolean,
  }),
  model: Schema.Null,
  message: Message,
  events: Message,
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
          reason === "focus-out" ? undefined : Message.RequestedClose(),
        Settled: () => undefined,
      },
      parts: ({ portal, popup, title }) => ({
        portal,
        popup: p.part(popup, (b) =>
          b.class(
            "pointer-events-auto sticky top-0 h-dvh max-h-full w-[75vw] max-w-sm overflow-y-auto overscroll-contain border-l bg-background/80 shadow-popup outline-none backdrop-blur-md transition-transform duration-300 [scrollbar-width:thin] data-closed:translate-x-full starting:translate-x-full",
          ),
        ),
        title: p.part(title, (b) => b.class("sr-only")),
      }),
    }),
});
