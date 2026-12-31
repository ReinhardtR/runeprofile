import {
  Array,
  Cause,
  Clock,
  Context,
  Duration,
  Effect,
  Layer,
  Number,
  Option,
  Semaphore,
} from "effect";

import type { AccountId, AccountType } from "@runeprofile/domain/account";
import type { Activity } from "@runeprofile/domain/activity";
import type { DiscordChannelSettings } from "@runeprofile/runescape/activity-filters";

import { orUndefined } from "../platform/or-undefined.ts";
import { Cards } from "./cards.ts";
import { filterActivities, parseSettings } from "./channel-settings.ts";
import { DiscordBot } from "./discord-bot.ts";
import {
  type Card,
  DiscordMessages,
  MAX_PER_MESSAGE,
  type NotPosted,
} from "./discord-messages.ts";
import * as DiscordSql from "./discord-sql.ts";
import { embedOf } from "./embeds.ts";
import * as Refusals from "./refusals.ts";

export interface PlayerNews {
  readonly accountId: AccountId;
  readonly username: string;
  readonly accountType: AccountType;
  readonly clanName: string | null;
  readonly activities: ReadonlyArray<Activity>;
}

/** What happened in one channel. */
interface ChannelResult {
  /** How many the channel wants, after its filters. */
  readonly wanted: number;
  readonly messages: number;
  readonly cards: number;
  /** We didn't try, because the channel keeps refusing us. */
  readonly isPaused: boolean;
  /** Why Discord didn't take all of it. */
  readonly error: unknown;
}

const NOTHING_POSTED = {
  messages: 0,
  cards: 0,
  isPaused: false,
  error: null,
};

/**
 * More at once is someone who comes back after months, and not what they just
 * did. Levels in every skill and a few drops still fit.
 */
const MAX_ACTIVITIES = 50;

/** What isn't drawn by then goes out as an embed, while there is time to. */
const TIME_FOR_CARDS = Duration.toMillis("10 seconds");

/** Discord's own codes. */
const UNKNOWN_CHANNEL = 10003;
const MISSING_ACCESS = 50001;
/** To post, or only to send files. */
const MISSING_PERMISSIONS = 50013;

type CardOf = (activity: Activity) => Effect.Effect<Card | undefined>;

const lacksPermission = (error: NotPosted) =>
  error._tag === "DiscordRefusal" && error.code === MISSING_PERMISSIONS;

const isAboutChannel = (error: NotPosted) =>
  lacksPermission(error) ||
  (error._tag === "DiscordRefusal" &&
    (error.code === UNKNOWN_CHANNEL || error.code === MISSING_ACCESS));

const canBeAboutImages = (error: NotPosted) =>
  lacksPermission(error) ||
  (error._tag === "DiscordRefusal" &&
    (error.status === 400 || error.status === 413));

/** Tells Discord channels what a player they watch did. */
export class ActivityMessages extends Context.Service<
  ActivityMessages,
  {
    /** Takes seconds when it draws cards, so not before the answer is sent. */
    readonly post: (news: PlayerNews) => Effect.Effect<void>;
    /**
     * To one channel, also when we stopped trying that one. None when it
     * doesn't watch them.
     */
    readonly postAgain: (
      news: PlayerNews,
      options: { readonly channel: string; readonly ignoreFilters: boolean },
    ) => Effect.Effect<Option.Option<ChannelResult>>;
  }
>()("runeprofile/ActivityMessages") {
  static readonly layer = Layer.effect(
    ActivityMessages,
    Effect.gen(function* () {
      const queries = yield* DiscordSql.make;
      const { applicationId } = yield* DiscordBot;
      const discordMessages = yield* DiscordMessages;
      const cards = yield* Cards;
      const refusalsOf = yield* Refusals.make;

      const badgeOf = Effect.fnUntraced(function* (accountId: AccountId) {
        const account = yield* queries.findPerks(accountId);
        return Option.getOrUndefined(account)?.perks?.badge;
      }, orUndefined("Finding a badge"));

      /**
       * Gives the card of an activity, drawn when the first channel asks for
       * it. Undefined when that fails, or when time is up.
       */
      const prepareCards = Effect.fnUntraced(function* (news: PlayerNews) {
        const { accountId, username, accountType } = news;
        const start = yield* Clock.currentTimeMillis;
        const oneAtATime = yield* Semaphore.make(1);
        const player = yield* Effect.cached(
          Effect.all(
            { portrait: cards.portraitOf(username), badge: badgeOf(accountId) },
            { concurrency: "unbounded" },
          ),
        );
        const draw = Effect.fnUntraced(
          function* (activity: Activity) {
            if ((yield* Clock.currentTimeMillis) - start >= TIME_FOR_CARDS) {
              yield* Effect.logWarning("There was no time for a card");
              return undefined;
            }
            const { portrait, badge } = yield* player;
            return yield* cards.draw({
              username,
              accountType,
              badge,
              portrait,
              activity,
            });
          },
          orUndefined("Drawing a card"),
          oneAtATime.withPermits(1),
        );
        const drawings = yield* Effect.forEach(news.activities, (activity) =>
          Effect.map(
            Effect.cached(draw(activity)),
            (card) => [activity, card] as const,
          ),
        );
        const cardOf = new Map(drawings);
        return (activity: Activity) => cardOf.get(activity) ?? Effect.undefined;
      });

      const postTo = Effect.fnUntraced(function* (
        channel: string,
        news: PlayerNews,
        format: DiscordChannelSettings["format"],
        cardOf: CardOf,
        isAgain: boolean,
      ) {
        const { activities } = news;
        if (activities.length === 0) return NOTHING_POSTED;
        if (activities.length > MAX_ACTIVITIES) {
          yield* Effect.logInfo("Too many activities for a channel");
          return NOTHING_POSTED;
        }
        const refusals = yield* refusalsOf(channel);
        if (!isAgain && (yield* refusals.isPaused("posts"))) {
          return { ...NOTHING_POSTED, isPaused: true };
        }

        let takesImages = isAgain || !(yield* refusals.isPaused("images"));
        let messages = 0;
        let cards = 0;

        /** With embeds when the channel doesn't take the cards. */
        const postBatch = Effect.fnUntraced(function* (
          embeds: ReadonlyArray<ReturnType<typeof embedOf>>,
          drawn: ReadonlyArray<Card | undefined>,
        ) {
          const count = drawn.filter((card) => card !== undefined).length;
          const postWithCards = discordMessages.post(
            channel,
            embeds.map((embed, i) => drawn[i] ?? embed),
          );
          if (count === 0) return yield* postWithCards;
          yield* postWithCards.pipe(
            Effect.andThen(() => {
              cards += count;
              return refusals.accepted("images");
            }),
            Effect.catchIf(
              canBeAboutImages,
              Effect.fnUntraced(function* (error) {
                yield* discordMessages.post(channel, embeds);
                if (!lacksPermission(error)) return;
                takesImages = false;
                yield* refusals.refused("images");
              }),
            ),
          );
        });

        const postAll = Effect.gen(function* () {
          const embeds = activities.map((activity, i) =>
            embedOf(applicationId, news, activity, i),
          );
          const batches = Array.zip(
            Array.chunksOf(activities, MAX_PER_MESSAGE),
            Array.chunksOf(embeds, MAX_PER_MESSAGE),
          );
          // Draws for a message once the one before it is sent. When we run
          // out of time, that much is there.
          for (const [batch, embeds] of batches) {
            const drawn =
              format === "cards" && takesImages
                ? yield* Effect.forEach(batch, cardOf, {
                    concurrency: "unbounded",
                  })
                : [];
            yield* postBatch(embeds, drawn);
            messages += 1;
            yield* refusals.accepted("posts");
          }
          return null;
        });

        const error = yield* postAll.pipe(
          Effect.catch(
            Effect.fnUntraced(function* (error) {
              yield* Effect.logError(
                "Posting to a channel failed",
                Cause.fail(error),
              );
              if (isAboutChannel(error)) yield* refusals.refused("posts");
              return error;
            }),
          ),
        );
        yield* refusals.save;
        return { messages, cards, isPaused: false, error };
      });

      const tell = (
        { channel, settings }: DiscordSql.Watcher,
        news: PlayerNews,
        cardOf: CardOf,
        again?: { readonly ignoreFilters: boolean },
      ): Effect.Effect<ChannelResult> =>
        Effect.gen(function* () {
          const { filters, format } = yield* parseSettings(settings);
          const activities = again?.ignoreFilters
            ? news.activities
            : filterActivities(news.activities, filters);
          const posted = yield* postTo(
            channel,
            { ...news, activities },
            format,
            cardOf,
            again !== undefined,
          );
          return { ...posted, wanted: activities.length };
        }).pipe(
          // The other channels go on.
          Effect.catchDefect((error) =>
            Effect.as(
              Effect.logError("Posting to a channel broke", Cause.die(error)),
              { ...NOTHING_POSTED, wanted: 0, error },
            ),
          ),
          Effect.annotateLogs({ channel }),
        );

      const post = Effect.fn("ActivityMessages.post")(function* (
        news: PlayerNews,
      ) {
        const { accountId, clanName, activities } = news;
        if (activities.length === 0) return;
        const watchers = yield* queries.findWatchers({
          accountId,
          clan: clanName,
        });
        if (watchers.length === 0) return;

        const start = yield* Clock.currentTimeMillis;
        const cardOf = yield* prepareCards(news);
        const results = yield* Effect.forEach(
          watchers,
          (watcher) => tell(watcher, news, cardOf),
          { concurrency: "unbounded" },
        );
        yield* Effect.logInfo("Told Discord what a player did").pipe(
          Effect.annotateLogs({
            channels: results.length,
            channels_failed: results.filter(({ error }) => error).length,
            channels_paused: results.filter(({ isPaused }) => isPaused).length,
            activities: activities.length,
            messages: Number.sumAll(results.map(({ messages }) => messages)),
            cards: Number.sumAll(results.map(({ cards }) => cards)),
            duration_ms: (yield* Clock.currentTimeMillis) - start,
          }),
        );
      });

      const postAgain = Effect.fn("ActivityMessages.postAgain")(function* (
        news: PlayerNews,
        options: { readonly channel: string; readonly ignoreFilters: boolean },
      ) {
        const watchers = yield* queries.findWatchers({
          accountId: news.accountId,
          clan: news.clanName,
        });
        const watcher = watchers.find(
          ({ channel }) => channel === options.channel,
        );
        if (!watcher) return Option.none();
        const cardOf = yield* prepareCards(news);
        return Option.some(yield* tell(watcher, news, cardOf, options));
      });

      return ActivityMessages.of({ post, postAgain });
    }),
  );
}
