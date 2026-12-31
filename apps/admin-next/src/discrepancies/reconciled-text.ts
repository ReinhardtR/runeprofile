import { plural } from "@runeprofile/ui/numbers";

import type { Reconciled } from "./discrepancies-api.ts";

export const reconciledText = ({
  activitiesRemoved,
  itemsChanged,
  itemsRemoved,
}: Reconciled): string =>
  [
    itemsRemoved > 0 && `${plural(itemsRemoved, "item")} deleted`,
    itemsChanged > 0 &&
      `${plural(itemsChanged, "quantity", "quantities")} changed`,
    activitiesRemoved > 0 &&
      `${plural(activitiesRemoved, "activity", "activities")} deleted`,
  ]
    .filter((part) => part !== false)
    .join(", ") || "nothing changed";
