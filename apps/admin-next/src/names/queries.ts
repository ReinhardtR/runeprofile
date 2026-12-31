import { Layer } from "effect";
import { UiHttpApi } from "effect/ui";

import { inBrowser } from "../api/admin-client.ts";
import { GiveFreeName } from "./give-names.ts";
import { NamesTag } from "./names-api.ts";

export class ListNameClaims extends UiHttpApi.QueryService<ListNameClaims>()(
  "names/ListNameClaims",
  { ...inBrowser, group: "names", endpoint: "list", tags: [NamesTag] },
) {}

export const layer = Layer.mergeAll(ListNameClaims.layer, GiveFreeName.layer);
