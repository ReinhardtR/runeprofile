import { HttpApiMiddleware } from "effect/http-api";

import { Forbidden } from "./forbidden.ts";

/** On the whole API, so nothing in it compiles without. */
export class AdminOnly extends HttpApiMiddleware.Service<AdminOnly>()(
  "runeprofile/admin/AdminOnly",
  { error: Forbidden },
) {}
