import { HttpApi } from "effect/http-api";

import { ClansGroup } from "./Clans.ts";
import { GroupsGroup } from "./Groups.ts";
import { HiscoresGroup } from "./Hiscores.ts";
import { ManifestGroup } from "./Manifest.ts";
import { MetricsGroup } from "./Metrics.ts";
import { ProfilesGroup } from "./Profiles.ts";

/** What the website, the plugin and the Discord bot use. */
export class SiteApi extends HttpApi.make("site").add(
  ProfilesGroup,
  ClansGroup,
  GroupsGroup,
  HiscoresGroup,
  ManifestGroup,
  MetricsGroup,
) {}
