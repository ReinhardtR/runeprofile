import { Config, Context, Effect, Layer, Option, Redacted } from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";

import type { FakeSign } from "@runeprofile/domain/bans";
import { FAKE_SIGNS } from "@runeprofile/runescape/bans";
import type { SupportTier } from "@runeprofile/runescape/cosmetics";

const TIER_NAMES: Record<SupportTier, string> = {
  supporter: "Supporter",
  clan: "Clan Supporter",
};

const BANS_PAGE = "https://admin.runeprofile.com/bans";

/** Names are typed by others, so they can't bring links or formatting. */
const plain = (text: string) =>
  text
    .trim()
    .slice(0, 100)
    .replace(/[\\*_~`|<>[\]()#:]/g, "\\$&");

interface News {
  readonly title: string;
  readonly url?: string;
  readonly fields: { readonly [name: string]: string };
}

/** What we want to hear about ourselves, in our own Discord. */
export class OwnerNews extends Context.Service<
  OwnerNews,
  {
    readonly clanReview: (
      clanName: string,
      username: string,
    ) => Effect.Effect<void>;
    readonly newMember: (member: {
      readonly name: string | null;
      readonly tier: SupportTier | null;
    }) => Effect.Effect<void>;
    readonly patreonConnected: (
      username: string,
      tier: SupportTier,
    ) => Effect.Effect<void>;
    readonly refusedProfile: (
      username: string,
      why: { readonly sign: FakeSign; readonly isOnHiscores: boolean },
    ) => Effect.Effect<void>;
    readonly automaticBan: (
      username: string,
      sign: FakeSign,
    ) => Effect.Effect<void>;
  }
>()("runeprofile/OwnerNews") {
  static readonly layer = Layer.effect(
    OwnerNews,
    Effect.gen(function* () {
      const httpClient = yield* HttpClient.HttpClient;
      const webhook = yield* Config.option(
        Config.Redacted("CLAN_REVIEW_WEBHOOK_URL"),
      );

      const tellOwner = Effect.fn("OwnerNews.tellOwner")(
        function* (news: News) {
          const url = Option.match(webhook, {
            onNone: () => "",
            onSome: Redacted.value,
          });
          if (url === "") return;
          const { status } = yield* HttpClientRequest.post(url).pipe(
            HttpClientRequest.bodyJsonUnsafe({
              // Nor do they get to ping anyone.
              allowed_mentions: { parse: [] },
              embeds: [
                {
                  title: news.title,
                  url: news.url,
                  fields: Object.entries(news.fields).map(([name, value]) => ({
                    name,
                    value: plain(value),
                    inline: true,
                  })),
                },
              ],
            }),
            httpClient.execute,
          );
          if (status >= 300)
            yield* Effect.logError("Owner news failed", status);
        },
        (telling) =>
          telling.pipe(
            Effect.timeout("10 seconds"),
            // Not the error: it has the URL, which lets anyone post there.
            Effect.catch((error) =>
              Effect.logError(
                "Owner news failed",
                error._tag === "TimeoutError" ? error._tag : error.reason._tag,
              ),
            ),
          ),
      );

      return OwnerNews.of({
        clanReview: (clanName, username) =>
          tellOwner({
            title: "A clan page waits for approval",
            url: "https://admin.runeprofile.com/clan-pages",
            fields: { Clan: clanName, "Sent in by": username },
          }),
        newMember: ({ name, tier }) =>
          tellOwner({
            title: "New Patreon member",
            fields: {
              Name: name?.trim() || "Hidden",
              Tier: tier ? TIER_NAMES[tier] : "Not known yet",
            },
          }),
        patreonConnected: (username, tier) =>
          tellOwner({
            title: "Patreon connected to a profile",
            url: `https://runeprofile.com/${encodeURIComponent(username)}`,
            fields: { Profile: username, Tier: TIER_NAMES[tier] },
          }),
        refusedProfile: (username, { sign, isOnHiscores }) =>
          tellOwner({
            title: "New profile refused, it looks fake",
            url: BANS_PAGE,
            fields: {
              Name: username,
              Sign: FAKE_SIGNS[sign],
              Hiscores: isOnHiscores ? "Known, with other XP" : "Unknown name",
            },
          }),
        automaticBan: (username, sign) =>
          tellOwner({
            title: "Account banned, it kept looking fake",
            url: BANS_PAGE,
            fields: { Name: username, Sign: FAKE_SIGNS[sign] },
          }),
      });
    }),
  );
}
