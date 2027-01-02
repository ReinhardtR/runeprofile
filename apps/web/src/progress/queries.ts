import { UiHttpApi } from "effect/ui";

import { fromSite } from "../api/site-client.ts";

export class GetProgress extends UiHttpApi.QueryService<GetProgress>()(
  "GetProgress",
  { ...fromSite, group: "profiles", endpoint: "progress" },
) {}
