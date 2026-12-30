import { HttpApi } from "effect/http-api";

import { EdgeCache } from "../EdgeCache.ts";
import { ClansGroup } from "./Clans.ts";
import { Failures } from "./Errors.ts";

/** What the website, the plugin and the Discord bot use. */
export class SiteApi extends HttpApi.make("site")
  .add(ClansGroup)
  .middleware(EdgeCache)
  .middleware(Failures) {}
