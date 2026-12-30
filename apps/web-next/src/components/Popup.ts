import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Popover, PopoverProps } from "effect/ui/kit";

export const popupBox =
  "popup rounded-md border bg-popover text-popover-foreground shadow-md outline-none";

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
        portal,
        positioner,
        popup,
      }),
    }),
});
