import { Schema } from "effect";
import { Component, UiSchema } from "effect/ui";

export const PlayerSearchMessage = UiSchema.TaggedEnum({
  OpenedSearch: {},
  ToggledSearch: {},
  ClosedSearch: {},
});

/** Whether the search for a player is open, for the whole site. */
export const PlayerSearch = Component.define({
  name: "PlayerSearch",
  model: Schema.Struct({
    isOpen: Schema.Boolean,
    /** Until then there is no need for the dialog. */
    wasOpened: Schema.Boolean,
  }),
  message: PlayerSearchMessage,
  shares: {
    value: ({ model }) => model,
    receives: ["OpenedSearch", "ToggledSearch", "ClosedSearch"],
  },
  restore: false,
}).make({
  init: () => ({ isOpen: false, wasOpened: false }),
  update: {
    OpenedSearch: () => ({ isOpen: true, wasOpened: true }),
    ToggledSearch: ($) => ({ isOpen: !$.model.isOpen, wasOpened: true }),
    ClosedSearch: ($) => $.evolve({ isOpen: false }),
  },
});
