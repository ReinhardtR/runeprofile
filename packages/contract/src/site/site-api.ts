import { HttpApi } from "effect/http-api";

import { ClansGroup } from "./clans.ts";
import { PluginGroup } from "./plugin.ts";

/** What the website, the plugin and the Discord bot use. */
export class SiteApi extends HttpApi.make("site")
  .add(ClansGroup)
  .add(PluginGroup) {}
