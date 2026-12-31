import type { Reconciled } from "./discrepancies-api.ts";

export const reconciledText = ({
  activitiesRemoved,
  itemsChanged,
  itemsRemoved,
}: Reconciled): string =>
  `${itemsRemoved} items deleted, ${itemsChanged} changed, ${activitiesRemoved} activities deleted`;
