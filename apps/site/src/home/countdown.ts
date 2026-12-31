import { DateTime, Duration, Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { clock } from "../browser/clock.ts";

const Message = UiSchema.TaggedEnum({ Ticked: { now: Schema.Finite } });

const pad = (value: number) => `${value}`.padStart(2, "0");

/** Gone once the moment is there. */
export const Countdown = Html.component({
  name: "Countdown",
  props: Schema.Struct({ to: Schema.String }),
  // Null until the browser takes over, since the server's clock is another one.
  model: Schema.Struct({ now: Schema.NullOr(Schema.Finite) }),
  message: Message,
  restore: false,
}).make({
  init: () => ({ now: null }),
  update: { Ticked: (_, { now }) => ({ now }) },
  subscriptions: () => [clock("1 second", (now) => Message.Ticked({ now }))],
  view: (h, { now }) => {
    const left =
      now === null
        ? undefined
        : DateTime.toEpochMillis(DateTime.makeUnsafe(h.props.to)) - now;
    const parts =
      left === undefined ? undefined : Duration.parts(Duration.millis(left));
    const units = [
      { name: "Days", value: parts?.days },
      { name: "Hours", value: parts?.hours },
      { name: "Minutes", value: parts?.minutes },
      { name: "Seconds", value: parts?.seconds },
    ];
    return h.div.class("contents").children(
      (left === undefined || left > 0) &&
        h.div
          .class("flex w-fit flex-col gap-y-2 rounded-3xl bg-background/80 p-3")
          .children(
            h.p
              .class(
                "px-1 text-xs font-bold uppercase tracking-widest text-primary",
              )
              .children("Launches in"),
            h.div.class("flex flex-row gap-x-2").children(
              units.map(({ name, value }) =>
                h.div
                  .key(name)
                  .class(
                    "flex w-16 flex-col items-center rounded-2xl bg-black/60 py-2",
                  )
                  .children(
                    h.p
                      .class(
                        "font-runescape text-3xl leading-none text-osrs-yellow solid-text-shadow",
                      )
                      .children(value === undefined ? "--" : pad(value)),
                    h.p
                      .class("text-xs font-semibold text-muted-foreground")
                      .children(name),
                  ),
              ),
            ),
          ),
    );
  },
});
