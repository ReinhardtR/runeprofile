import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Popover, PopoverProps } from "effect/ui/kit";

/** Or it has the letters of where it is written, such as the game's. */
export const overPageClass =
  "font-sans text-sm font-normal text-start text-foreground [text-shadow:none]";

export const popupClass =
  "animate-appear rounded-box border border-border-strong bg-popover shadow-popup outline-none";

const PopupMessage = UiSchema.TaggedEnum({
  Requested: { isOpen: Schema.Boolean },
});

/** Something small that opens from a button and closes by itself. */
export const Popup = Html.component({
  name: "Popup",
  props: Schema.Struct({
    side: PopoverProps.fields.side,
    align: PopoverProps.fields.align,
  }),
  model: Schema.Struct({ isOpen: Schema.Boolean }),
  message: PopupMessage,
  restore: false,
}).make({
  init: () => ({ isOpen: false }),
  update: { Requested: (_, { isOpen }) => ({ isOpen }) },
  parts: (p, { isOpen }) =>
    p.child(Popover, {
      props: { ...p.props, open: isOpen, sideOffset: 4 },
      onEmit: {
        RequestedOpen: () => PopupMessage.Requested({ isOpen: true }),
        RequestedClose: () => PopupMessage.Requested({ isOpen: false }),
        Settled: () => undefined,
      },
      parts: ({ trigger, portal, positioner, popup }) => ({
        trigger,
        portal: p.part(portal, (b) => b.class(overPageClass)),
        positioner,
        popup: p.part(popup, (b) => b.class(popupClass)),
      }),
    }),
});
