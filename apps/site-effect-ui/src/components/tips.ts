import { Schema } from "effect";
import { type Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Tooltip, TooltipProps } from "effect/ui/kit";

const TipsMessage = UiSchema.TaggedEnum({
  Showed: { id: Schema.NullOr(Schema.String) },
  Closed: {},
});

/**
 * One tooltip for everything that needs one in an area. Give every trigger its
 * own id, and draw what belongs to `shownId` in a single `Tip`.
 */
export const Tips = Html.component({
  name: "Tips",
  props: Schema.Struct({
    delay: Schema.optional(Schema.Finite),
    side: TooltipProps.fields.side,
    closeOnClick: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Struct({
    isOpen: Schema.Boolean,
    // Stays after closing, for as long as the tip fades out.
    shownId: Schema.NullOr(Schema.String),
  }),
  message: TipsMessage,
  restore: false,
}).make({
  init: () => ({ isOpen: false, shownId: null }),
  update: {
    Showed: (_, { id }) => ({ isOpen: true, shownId: id }),
    Closed: ($) => $.evolve({ isOpen: false }),
  },
  parts: (p, { isOpen, shownId }) =>
    p.child(Tooltip, {
      props: {
        ...p.props,
        delay: p.props.delay ?? 700,
        open: isOpen,
        triggerId: shownId,
        sideOffset: 4,
      },
      onEmit: {
        RequestedOpen: ({ triggerId }) => TipsMessage.Showed({ id: triggerId }),
        RequestedClose: () => TipsMessage.Closed(),
      },
      parts: ({ trigger, positioner, popup }) => ({
        shownId,
        trigger,
        positioner: p.part(positioner, (b) => b.class("popup-layer")),
        popup: p.part(popup, (b) => b.class("popup tip")),
      }),
    }),
});

/** What `Tips` gives its view, for a helper that draws a part of it. */
export type TipParts = Component.Headless.Parts<typeof Tips>;
