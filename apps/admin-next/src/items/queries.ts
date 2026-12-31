import { Layer } from "effect";
import { UiHttpApi } from "effect/ui";

import { inBrowser, target } from "../api/admin-client.ts";
import { ItemsTag } from "./items-api.ts";

export class ListItems extends UiHttpApi.QueryService<ListItems>()(
  "items/ListItems",
  { ...inBrowser, group: "items", endpoint: "list", tags: [ItemsTag] },
) {}

export class SetItemQuantity extends UiHttpApi.CommandService<SetItemQuantity>()(
  "items/SetItemQuantity",
  {
    ...target,
    group: "items",
    endpoint: "setQuantity",
    invalidates: () => [ItemsTag],
  },
) {}

export class RemoveItems extends UiHttpApi.CommandService<RemoveItems>()(
  "items/RemoveItems",
  {
    ...target,
    group: "items",
    endpoint: "remove",
    invalidates: () => [ItemsTag],
  },
) {}

export class ClearItems extends UiHttpApi.CommandService<ClearItems>()(
  "items/ClearItems",
  {
    ...target,
    group: "items",
    endpoint: "clear",
    invalidates: () => [ItemsTag],
  },
) {}

export const layer = Layer.mergeAll(
  ListItems.layer,
  SetItemQuantity.layer,
  RemoveItems.layer,
  ClearItems.layer,
);
