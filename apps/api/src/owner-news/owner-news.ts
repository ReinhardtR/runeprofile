import {
  Config,
  Context,
  DateTime,
  Effect,
  Layer,
  Option,
  Redacted,
  Schedule,
} from "effect";
import { HttpClient, HttpClientRequest } from "effect/http";

import { HARDCORE_MAIN_ACCOUNT_TYPE_ID } from "@runeprofile/runescape/account-types";
import type { SupportTier } from "@runeprofile/runescape/cosmetics";
import {
  type FakeProfile,
  describeFakeProfile,
} from "@runeprofile/runescape/fake-profile-report";

import { NO_MENTIONS } from "../discord/no-mentions.ts";
import { RateLimiters } from "../platform/rate-limiters.ts";
import { clanUrl, profileUrl } from "../platform/site.ts";

const TIER_NAMES: Record<SupportTier, string> = {
  supporter: "Supporter",
  clan: "Clan Supporter",
};

const ADMIN = "https://admin.runeprofile.com";

/** Discord ends a link at the first bracket. */
const link = (text: string, url: string) =>
  `[${text}](${url.replace(/[()]/g, (bracket) => (bracket === "(" ? "%28" : "%29"))})`;

const linksOf = (username: string, profile: FakeProfile) =>
  [
    link(
      "Hiscores",
      `https://secure.runescape.com/m=hiscore_oldschool${profile.accountType === HARDCORE_MAIN_ACCOUNT_TYPE_ID ? "_hardcore_mains" : ""}/hiscorepersonal?user1=${encodeURIComponent(username)}`,
    ),
    ...(profile.sameNameUpdatedAt
      ? [link("Profile with this name", profileUrl(username))]
      : []),
  ].join(" · ");

/** Names are typed by others, so they can't bring links or formatting. */
const plain = (text: string) =>
  text
    .trim()
    .slice(0, 200)
    .replace(/[\\*_~`|<>[\]()#:]/g, "\\$&");

interface News {
  readonly title: string;
  readonly url?: string;
  /** Sent as it is, so never with text of others. */
  readonly description?: string;
  readonly fields: { readonly [name: string]: string };
}

/** What we want to hear about ourselves, in our own Discord. */
export class OwnerNews extends Context.Service<
  OwnerNews,
  {
    /** Says whether we heard it. */
    readonly clanReview: (
      clanName: string,
      username: string,
    ) => Effect.Effect<boolean>;
    /** When we have to look at who owns a clan. */
    readonly clanClaim: (
      clanName: string,
      username: string,
    ) => Effect.Effect<void>;
    /** When someone got a clan that they waited for, without one of us. */
    readonly clanGiven: (
      clanName: string,
      username: string,
    ) => Effect.Effect<void>;
    /** When members say that most of their clan left. */
    readonly clanEmptied: (
      clanName: string,
      removed: number,
    ) => Effect.Effect<void>;
    readonly newMember: (member: {
      readonly name: string | null;
      readonly tier: SupportTier | null;
    }) => Effect.Effect<void>;
    /** Says whether we heard it. */
    readonly patreonConnected: (
      username: string,
      tier: SupportTier,
    ) => Effect.Effect<boolean>;
    readonly refusedProfile: (
      username: string,
      profile: FakeProfile,
      next: string,
    ) => Effect.Effect<void>;
    readonly automaticBan: (
      username: string,
      profile: FakeProfile,
      daysRefused: number,
    ) => Effect.Effect<void>;
  }
>()("runeprofile/OwnerNews") {
  static readonly layer = Layer.effect(
    OwnerNews,
    Effect.gen(function* () {
      const limiters = yield* RateLimiters;
      const httpClient = (yield* HttpClient.HttpClient).pipe(
        HttpClient.timeout("5 seconds"),
        // Discord says when it takes more.
        HttpClient.retryTransient({
          schedule: Schedule.exponential("1 second").pipe(
            Schedule.while(HttpClient.retryAfterAtMost("10 seconds")),
          ),
        }),
      );
      const webhook = yield* Config.option(
        Config.Redacted("CLAN_REVIEW_WEBHOOK_URL"),
      );

      const tellOwner = Effect.fn("OwnerNews.tellOwner")(
        function* (news: News) {
          const url = Option.match(webhook, {
            onNone: () => "",
            onSome: Redacted.value,
          });
          if (url === "") return false;
          const { status } = yield* HttpClientRequest.post(url).pipe(
            HttpClientRequest.bodyJsonUnsafe({
              ...NO_MENTIONS,
              embeds: [
                {
                  title: news.title,
                  url: news.url,
                  description: news.description,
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
          if (status < 300) return true;
          yield* Effect.logError("Owner news failed", status);
          return false;
        },
        (telling) =>
          telling.pipe(
            // Work in the background gets 24.
            Effect.timeout("20 seconds"),
            // Not the error: it has the URL, which lets anyone post there.
            Effect.catch((error) =>
              Effect.logError(
                "Owner news failed",
                error._tag === "TimeoutError" ? error._tag : error.reason._tag,
              ).pipe(Effect.as(false)),
            ),
          ),
      );

      /** Anyone can cause these. The admin app shows all of them. */
      const tellOfFake = Effect.fnUntraced(function* (news: News) {
        if (yield* limiters.allows("fakeProfileNews", "all")) {
          yield* tellOwner(news);
        } else {
          yield* Effect.logWarning("Too much news about fake profiles");
        }
      });

      return OwnerNews.of({
        clanReview: (clanName, username) =>
          tellOwner({
            title: "A clan page waits for approval",
            url: `${ADMIN}/?show=clan-pages`,
            fields: { Clan: clanName, "Sent in by": username },
          }),
        clanClaim: (clanName, username) =>
          Effect.asVoid(
            tellOwner({
              title: "A clan waits for its owner",
              url: `${ADMIN}/?show=clan-claims`,
              fields: { Clan: clanName, "Claimed by": username },
            }),
          ),
        clanGiven: (clanName, username) =>
          Effect.asVoid(
            tellOwner({
              title: "A clan went to who claimed it a month ago",
              url: `${ADMIN}/players?tab=clans-given`,
              fields: { Clan: clanName, Owner: username },
            }),
          ),
        clanEmptied: (clanName, removed) =>
          Effect.asVoid(
            tellOwner({
              title: "Members say that most of their clan left",
              url: clanUrl(clanName),
              fields: { Clan: clanName, Removed: String(removed) },
            }),
          ),
        newMember: ({ name, tier }) =>
          Effect.asVoid(
            tellOwner({
              title: "New Patreon member",
              fields: {
                Name: name?.trim() || "Hidden",
                Tier: tier ? TIER_NAMES[tier] : "Not known yet",
              },
            }),
          ),
        patreonConnected: (username, tier) =>
          tellOwner({
            title: "Patreon connected to a profile",
            url: profileUrl(username),
            fields: { Profile: username, Tier: TIER_NAMES[tier] },
          }),
        refusedProfile: Effect.fn("OwnerNews.refusedProfile")(
          function* (username, profile, next) {
            const now = yield* DateTime.nowAsDate;
            yield* tellOfFake({
              title: "New profile refused, it looks fake",
              url: `${ADMIN}/?show=refused`,
              description: `${linksOf(username, profile)}\n${next}`,
              fields: { Name: username, ...describeFakeProfile(profile, now) },
            });
          },
        ),
        automaticBan: Effect.fn("OwnerNews.automaticBan")(
          function* (username, profile, daysRefused) {
            const now = yield* DateTime.nowAsDate;
            yield* tellOfFake({
              title: "Account banned, it kept looking fake",
              url: `${ADMIN}/players?q=${encodeURIComponent(username)}`,
              description: `${linksOf(username, profile)}\nRefused on ${daysRefused} different days. Can be undone in the admin app.`,
              fields: { Name: username, ...describeFakeProfile(profile, now) },
            });
          },
        ),
      });
    }),
  );
}
