import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { formatNumber } from "@runeprofile/ui/numbers";

import { formatFullDay } from "./days.ts";
import { Hints } from "./lists.ts";
import type { NewSlot } from "./log.ts";
import type { Message } from "./messages.ts";

export const formatOdds = (oneIn: number | undefined) =>
  oneIn === undefined ? undefined : `1 in ${formatNumber(oneIn)}`;

/** Tips that say when an item came in, and how rare it is. */
export const SlotHints = <R = never>(
  h: Html.H<Message>,
  options: {
    readonly key: string;
    readonly slots: ReadonlyArray<NewSlot>;
    readonly view: Parameters<typeof Hints<R>>[1]["view"];
  },
): View.Input<Message, R> =>
  Hints(h, {
    key: options.key,
    linesOf: (id) => {
      const slot = options.slots.find(({ itemId }) => `${itemId}` === id);
      return slot
        ? [
            slot.name,
            slot.page,
            formatOdds(slot.oneIn),
            formatFullDay(slot.day),
          ]
        : [];
    },
    view: options.view,
  });
