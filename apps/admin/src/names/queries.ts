import { Layer } from "effect";
import { UiHttpApi } from "effect/ui";

import { inBrowser } from "../api/admin-client.ts";
import { CheckFreeName } from "./free-names-dialog.ts";
import { GiveFreeName } from "./give-names.ts";
import { NamesTag } from "./names-api.ts";

export class ListNameClaims extends UiHttpApi.QueryService<ListNameClaims>()(
  "names/ListNameClaims",
  { ...inBrowser, group: "names", endpoint: "list", tags: [NamesTag] },
) {}

export class CheckName extends UiHttpApi.QueryService<CheckName>()(
  "names/CheckName",
  { ...inBrowser, group: "names", endpoint: "check", tags: [NamesTag] },
) {}

export const layer = Layer.mergeAll(
  ListNameClaims.layer,
  CheckName.layer,
  CheckFreeName.layer,
  GiveFreeName.layer,
);
