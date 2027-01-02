import { HttpApi } from "effect/http-api";

import { ClansGroup } from "./clans.ts";
import { CompetitionsGroup, ManageCompetitionsGroup } from "./competitions.ts";
import { CustomizeGroup } from "./customize.ts";
import { GroupsGroup } from "./groups.ts";
import { HiscoresGroup } from "./hiscores.ts";
import { ManifestGroup } from "./manifest.ts";
import { MetricsGroup } from "./metrics.ts";
import { PluginGroup } from "./plugin.ts";
import { ProfilesGroup } from "./profiles.ts";
import { SearchGroup } from "./search.ts";

/** What the website, the plugin and the Discord bot use. */
export class SiteApi extends HttpApi.make("site").add(
  ProfilesGroup,
  ClansGroup,
  GroupsGroup,
  HiscoresGroup,
  ManifestGroup,
  MetricsGroup,
  PluginGroup,
  CustomizeGroup,
  CompetitionsGroup,
  ManageCompetitionsGroup,
  SearchGroup,
) {}
