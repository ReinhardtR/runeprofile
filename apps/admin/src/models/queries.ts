import { UiHttpApi } from "effect/ui";

import { inBrowser } from "../api/admin-client.ts";

export class FindModel extends UiHttpApi.QueryService<FindModel>()(
  "models/FindModel",
  { ...inBrowser, group: "models", endpoint: "find" },
) {}
