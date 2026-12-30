import { HttpApi } from "effect/http-api";

import { ClansGroup } from "./Clans.ts";

/** What the website, the plugin and the Discord bot use. */
export class SiteApi extends HttpApi.make("site").add(ClansGroup) {}
