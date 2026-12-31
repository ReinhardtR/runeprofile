import { expect, it } from "vitest";

import { COLLECTION_LOG_ITEMS } from "./collection-log.ts";
import {
  FRONTPAGE_EVENT,
  FRONTPAGE_EVENT_ITEM_NAMES,
} from "./frontpage-event.ts";

it("names every item of the event like the Collection Log does", () => {
  const { clogItemIds = [], purpleItemIds = [] } = FRONTPAGE_EVENT ?? {};
  const ids = [...clogItemIds, ...purpleItemIds];
  expect(FRONTPAGE_EVENT_ITEM_NAMES).toEqual(
    Object.fromEntries(ids.map((id) => [id, COLLECTION_LOG_ITEMS[id]])),
  );
});
