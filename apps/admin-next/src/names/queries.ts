import { Layer } from "effect";
import { UiHttpApi } from "effect/ui";

import { AccountsTag } from "../accounts/account.ts";
import { inBrowser, target } from "../api/admin-client.ts";
import { NamesTag } from "./names-api.ts";

export class ListNameClaims extends UiHttpApi.QueryService<ListNameClaims>()(
  "names/ListNameClaims",
  { ...inBrowser, group: "names", endpoint: "list", tags: [NamesTag] },
) {}

export class GiveStaleNames extends UiHttpApi.CommandService<GiveStaleNames>()(
  "names/GiveStaleNames",
  {
    ...target,
    group: "names",
    endpoint: "giveStale",
    invalidates: () => [AccountsTag, NamesTag],
  },
) {}

export const layer = Layer.mergeAll(ListNameClaims.layer, GiveStaleNames.layer);
