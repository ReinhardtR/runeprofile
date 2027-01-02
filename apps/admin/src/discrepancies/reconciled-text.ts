import { plural } from "@runeprofile/ui/numbers";

import type { Reconciled } from "./discrepancies-api.ts";

export const reconciledText = ({
  activitiesRemoved,
  itemsRemoved,
}: Reconciled): string =>
  [
    itemsRemoved > 0 && `${plural(itemsRemoved, "item")} deleted`,
    activitiesRemoved > 0 &&
      `${plural(activitiesRemoved, "activity", "activities")} deleted`,
  ]
    .filter((part) => part !== false)
    .join(", ") || "nothing changed";
