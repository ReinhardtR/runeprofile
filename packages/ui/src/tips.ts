import { Effect, Schema, Stream } from "effect";
import { Command, type Component, Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import { Tooltip, TooltipProps } from "effect/ui/kit";

import { overPageClass, popupClass } from "./layers.ts";

const Id = Schema.NullOr(Schema.String);

const TipsMessage = UiSchema.TaggedEnum({
  Showed: { id: Id },
  Clicked: { id: Id },
  Tapped: { id: Id },
  Closed: {},
});

/** Whatever was clicked before loses focus, which closes its tip just after. */
const ShowAfterClosing = Command.make(
  "ShowAfterClosing",
  { args: { id: Id }, mode: "switch" },
  ({ id }) => Effect.as(Effect.yieldNow, TipsMessage.Showed({ id })),
);

/**
 * For a tip that a finger opened. The tooltip listens for a mouse, and an iPhone
 * only makes a tap into one on something that can be pressed.
 */
const WatchOutside = Mount.makeStream(
  "WatchOutside",
  { args: { id: Id } },
  (tip: HTMLElement, { id }) => {
    const tapped = id === null ? null : document.getElementById(id);
    const area = tapped?.dataset["tooltipTrigger"];
    const isOutside = (target: EventTarget | null) =>
      !(target instanceof Element) ||
      (!tip.contains(target) &&
        target.closest<HTMLElement>("[data-tooltip-trigger]")?.dataset[
          "tooltipTrigger"
        ] !== area);
    return Stream.merge(
      Stream.fromEventListener<PointerEvent>(document, "pointerdown", {
        capture: true,
      }).pipe(Stream.filter(({ target }) => isOutside(target))),
      Stream.fromEventListener<KeyboardEvent>(document, "keydown", {
        capture: true,
      }).pipe(Stream.filter(({ key }) => key === "Escape")),
    ).pipe(Stream.map(() => TipsMessage.Closed()));
  },
);

/**
 * One tooltip for everything that needs one in an area. Give every trigger its
 * own id, and draw what belongs to `shownId` in a single `Tip`. With
 * `closeOnClick: false` a click shows it too, for fingers, which can't hover.
 *
 * A link or button that already does something else can have `opensOnTap`: a
 * finger then gets the tip first. So while `isTapped`, draw a way to do that in
 * the tip, and let the button itself do nothing when the click is a touch.
 */
export const Tips = Html.component({
  name: "Tips",
  props: Schema.Struct({
    delay: Schema.optional(Schema.Finite),
    side: TooltipProps.fields.side,
    closeOnClick: Schema.optional(Schema.Boolean),
    opensOnTap: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Struct({
    isOpen: Schema.Boolean,
    isTapped: Schema.Boolean,
    shownId: Id,
  }),
  message: TipsMessage,
  restore: false,
}).make({
  init: () => ({ isOpen: false, isTapped: false, shownId: null }),
  update: {
    Showed: (_, { id }) => ({ isOpen: true, isTapped: false, shownId: id }),
    Clicked: ($, { id }) => $.run(ShowAfterClosing.make({ id })),
    Tapped: (_, { id }) => ({ isOpen: true, isTapped: true, shownId: id }),
    Closed: ($) => $.evolve({ isOpen: false }),
  },
  parts: (p, model) => {
    const { shownId } = model;
    const isTapped = model.isOpen && model.isTapped;
    const { delay = 700, closeOnClick, opensOnTap, ...props } = p.props;
    return p.child(Tooltip, {
      props: {
        ...props,
        closeOnClick,
        delay,
        open: model.isOpen,
        triggerId: shownId,
        sideOffset: 4,
      },
      onEmit: {
        RequestedOpen: ({ triggerId }) => TipsMessage.Showed({ id: triggerId }),
        // What was tapped loses focus to the link in the tip.
        RequestedClose: () => (isTapped ? undefined : TipsMessage.Closed()),
      },
      parts: ({ trigger, positioner, popup }) => ({
        shownId,
        isTapped,
        trigger: p.part(trigger, (b) => {
          const isButton = b.tag === "button";
          const showsOnClick = isButton && closeOnClick === false;
          return showsOnClick || opensOnTap
            ? b.forward((element) => {
                const { id = null } = element.elementAttrs;
                return element.on(
                  "click",
                  ({ pointerType }) =>
                    pointerType === "touch"
                      ? TipsMessage.Tapped({ id })
                      : showsOnClick
                        ? TipsMessage.Clicked({ id })
                        : undefined,
                  { preventDefault: !isButton },
                );
              })
            : b;
        }),
        positioner: p.part(positioner, (b) => {
          const part = b.class(overPageClass);
          return isTapped ? part.onMount(WatchOutside({ id: shownId })) : part;
        }),
        popup: p.part(popup, (b) => b.class(popupClass, "px-3 py-1.5 text-xs")),
      }),
    });
  },
});

/** What `Tips` gives its view, for a helper that draws a part of it. */
export type TipParts = Component.Headless.Parts<typeof Tips>;
