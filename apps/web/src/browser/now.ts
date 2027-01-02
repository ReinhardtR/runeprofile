import { Schema } from "effect";
import { Component, UiSchema } from "effect/ui";

import { clock } from "./clock.ts";

/**
 * What time it is, for a page that counts down. Null until the browser takes
 * over: the server has another clock, and doesn't know where the visitor is.
 */
export const Now = Component.define({
  name: "Now",
  model: Schema.NullOr(Schema.Finite),
  message: UiSchema.TaggedEnum({ Ticked: { now: Schema.Finite } }),
  shares: ({ model }) => model,
  restore: false,
}).make({
  init: () => null,
  update: { Ticked: (_, { now }) => now },
  subscriptions: () => [
    clock("15 seconds", (now) => ({ _tag: "Ticked" as const, now })),
  ],
});

/**
 * For what a link loads ahead: a page isn't on the screen then, so its clock
 * isn't there yet.
 */
export const nowIfKnown = { provider: Now, optional: true } as const;
