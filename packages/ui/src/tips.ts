import { Effect, Schema } from "effect";
import { Command, type Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Tooltip, TooltipProps } from "effect/ui/kit";

import { overPageClass, popupClass } from "./layers.ts";

const Id = Schema.NullOr(Schema.String);

const TipsMessage = UiSchema.TaggedEnum({
  Showed: { id: Id },
  Clicked: { id: Id },
  Closed: {},
});

/** Whatever was clicked before loses focus, which closes its tip just after. */
const ShowAfterClosing = Command.make(
  "ShowAfterClosing",
  { args: { id: Id }, mode: "switch" },
  ({ id }) => Effect.as(Effect.yieldNow, TipsMessage.Showed({ id })),
);

/**
 * One tooltip for everything that needs one in an area. Give every trigger its
 * own id, and draw what belongs to `shownId` in a single `Tip`. With
 * `closeOnClick: false` a click shows it too, for fingers, which can't hover.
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
    shownId: Id,
  }),
  message: TipsMessage,
  restore: false,
}).make({
  init: () => ({ isOpen: false, shownId: null }),
  update: {
    Showed: (_, { id }) => ({ isOpen: true, shownId: id }),
    Clicked: ($, { id }) => $.run(ShowAfterClosing.make({ id })),
    Closed: ($) => $.evolve({ isOpen: false }),
  },
  parts: (p, { isOpen, shownId }) => {
    const { delay = 700, closeOnClick } = p.props;
    return p.child(Tooltip, {
      props: {
        ...p.props,
        delay,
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
        trigger: p.part(trigger, (b) =>
          // A link already does something else.
          b.tag === "button" && closeOnClick === false
            ? b.forward((element) => {
                const { id = null } = element.elementAttrs;
                return element.on("click", TipsMessage.Clicked({ id }));
              })
            : b,
        ),
        positioner: p.part(positioner, (b) => b.class(overPageClass)),
        popup: p.part(popup, (b) => b.class(popupClass, "px-3 py-1.5 text-xs")),
      }),
    });
  },
});

/** What `Tips` gives its view, for a helper that draws a part of it. */
export type TipParts = Component.Headless.Parts<typeof Tips>;
