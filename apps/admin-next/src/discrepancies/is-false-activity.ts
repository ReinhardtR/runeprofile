import { DateTime, Option } from "effect";

import type { Discrepancy } from "./discrepancies-api.ts";
import type { ItemActivity } from "./discrepancies-sql.ts";

const instant = (text: string) =>
  Option.match(DateTime.make(text), {
    onNone: () => Number.NaN,
    onSome: DateTime.toEpochMillis,
  });

/**
 * Whether an activity can't be true when the difference is: they never got the
 * item, or it says they have more of a pet than there were at that moment. A
 * difference can be old, so a pet that came later still counts.
 */
export const isFalseActivity =
  ({ detectedAt, items }: Pick<Discrepancy, "detectedAt" | "items">) =>
  ({ type, itemId, count, createdAt }: ItemActivity): boolean => {
    const real = items.find((item) => item.itemId === itemId)?.realQuantity;
    if (real === undefined) return false;
    if (real === 0) return true;
    return (
      type === "pet_obtained" &&
      count > real &&
      instant(`${createdAt.replace(" ", "T")}Z`) <= instant(detectedAt)
    );
  };
