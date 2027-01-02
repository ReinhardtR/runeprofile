import { Context, Effect, Layer, flow } from "effect";
import { HttpClient } from "effect/http";
import { HttpApi, HttpApiClient } from "effect/http-api";

import { ClansGroup } from "@runeprofile/contract/site/clans";
import { CompetitionsGroup } from "@runeprofile/contract/site/competitions";
import { GroupsGroup } from "@runeprofile/contract/site/groups";
import { HiscoresGroup } from "@runeprofile/contract/site/hiscores";
import { MetricsGroup } from "@runeprofile/contract/site/metrics";
import { ProfilesGroup } from "@runeprofile/contract/site/profiles";
import { SearchGroup } from "@runeprofile/contract/site/search";

import { ApiUrl } from "./api-url.ts";
import { Retries, retryReads } from "./retry-reads.ts";

/** Without what only the plugin uses, which would be in every download. */
export class SiteApi extends HttpApi.make("site").add(
  ProfilesGroup,
  ClansGroup,
  CompetitionsGroup,
  GroupsGroup,
  HiscoresGroup,
  MetricsGroup,
  SearchGroup,
) {}

export class SiteClient extends Context.Service<
  SiteClient,
  HttpApiClient.ForApi<typeof SiteApi>
>()("runeprofile/site/SiteClient") {
  static readonly layer = Layer.effect(
    SiteClient,
    Effect.gen(function* () {
      return yield* HttpApiClient.make(SiteApi, {
        baseUrl: yield* ApiUrl,
        transformClient: flow(
          HttpClient.timeout("10 seconds"),
          retryReads(yield* Retries),
        ),
      });
    }),
  );
}

/**
 * For a query of the site's API. Nothing refreshes by itself: visitors reload
 * the page when they want to. Only what failed is asked for again, when they
 * are back online or on the page.
 */
export const fromSite = {
  api: SiteApi,
  client: SiteClient,
  staleTime: "Infinity",
  idleTimeToLive: "Infinity",
} as const;

/** For what the first HTML can do without. */
export const inBrowser = { server: false } as const;
