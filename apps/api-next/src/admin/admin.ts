import {
  Array,
  Cache,
  Context,
  Duration,
  Effect,
  Layer,
  Option,
  Predicate,
  Schema,
} from "effect";
import { HttpClientResponse } from "effect/http";

import {
  type AccountUpdate,
  MAX_RESENT_ACTIVITIES,
  type NameGrant,
  type NewBan,
  type Resend,
  type ResendChannel,
  type ResendResult,
} from "@runeprofile/contract/admin-rpc";
import { AccountNotFound } from "@runeprofile/contract/site/errors";
import { Timestamp } from "@runeprofile/database";
import type { AccountId } from "@runeprofile/domain/account";
import { isPlaceholderUsername } from "@runeprofile/runescape/usernames";

import { Bans } from "../bans/bans.ts";
import { ActivityMessages } from "../discord/activity-messages.ts";
import { DiscordBot } from "../discord/discord-bot.ts";
import * as DiscordClient from "../discord/discord-client.ts";
import * as DiscordSql from "../discord/discord-sql.ts";
import { ShareImages } from "../models/share-images.ts";
import * as NamesSql from "../names/names-sql.ts";
import { Names, isSameName } from "../names/names.ts";
import * as Transactions from "../platform/transactions.ts";
import * as PlayersSql from "../players/players-sql.ts";
import { Players } from "../players/players.ts";
import * as AdminSql from "./admin-sql.ts";

/** Why nothing was done, to show to the admin. */
export class NotDone extends Schema.TaggedError<NotDone>()("NotDone", {
  message: Schema.String,
}) {}

const notDone = (message: string) => new NotDone({ message });

/** Each name is a request with our bot, which has to post too. */
const MAX_NAMED_CHANNELS = 25;

const Named = Schema.Struct({
  name: Schema.optional(Schema.NullOr(Schema.String)),
  guild_id: Schema.optional(Schema.String),
});

/** What the admin app does by hand to a player, by the rules of the API. */
export class Admin extends Context.Service<
  Admin,
  {
    /** The channels that hear of a player, with their names. */
    readonly listResendChannels: (
      id: AccountId,
    ) => Effect.Effect<ReadonlyArray<ResendChannel>, AccountNotFound>;
    /** Posts what they did to one of those channels again. */
    readonly resendActivities: (
      resend: Resend,
    ) => Effect.Effect<ResendResult, AccountNotFound | NotDone>;
    readonly banAccount: (ban: NewBan) => Effect.Effect<void, AccountNotFound>;
    readonly updateAccount: (
      update: AccountUpdate,
    ) => Effect.Effect<void, AccountNotFound | NotDone>;
    readonly deleteAccount: (
      id: AccountId,
    ) => Effect.Effect<void, AccountNotFound>;
    readonly giveName: (grant: NameGrant) => Effect.Effect<void, NotDone>;
  }
>()("runeprofile/Admin") {
  static readonly layer = Layer.effect(
    Admin,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* AdminSql.make;
      const discordQueries = yield* DiscordSql.make;
      const namesQueries = yield* NamesSql.make;
      const playersQueries = yield* PlayersSql.make;
      const activityMessages = yield* ActivityMessages;
      const shareImages = yield* ShareImages;
      const players = yield* Players;
      const names = yield* Names;
      const bans = yield* Bans;
      const discord = yield* DiscordClient.make((yield* DiscordBot).token);

      const findPlayer = Effect.fnUntraced(function* (id: AccountId) {
        const player = yield* queries.findPlayer(id);
        return yield* Effect.mapError(
          Effect.fromOption(player),
          () => new AccountNotFound(),
        );
      });

      /** Nothing for what the bot can't see anymore. */
      const ask = (path: string) =>
        discord.get(path).pipe(
          Effect.flatMap(HttpClientResponse.filterStatusOk),
          Effect.flatMap(HttpClientResponse.schemaBodyJson(Named)),
          Effect.timeout("4 seconds"),
          Effect.orElseSucceed((): typeof Named.Type => ({})),
        );

      const listResendChannels = Effect.fn("Admin.listResendChannels")(
        function* (accountId: AccountId) {
          const { clanName } = yield* findPlayer(accountId);
          const watches = yield* discordQueries.findWatches({
            accountId,
            clan: clanName,
          });
          const guilds = yield* Cache.make({
            capacity: MAX_NAMED_CHANNELS,
            timeToLive: Duration.infinity,
            lookup: (id: string) => ask(`/guilds/${id}`),
          });
          return yield* Effect.forEach(
            watches,
            Effect.fnUntraced(function* ({ channelId, via }, i) {
              const channel =
                i < MAX_NAMED_CHANNELS
                  ? yield* ask(`/channels/${channelId}`)
                  : {};
              const guild =
                channel.guild_id === undefined
                  ? {}
                  : yield* Cache.get(guilds, channel.guild_id);
              return {
                channelId,
                via,
                channelName: channel.name ?? null,
                guildName: guild.name ?? null,
              };
            }),
          );
        },
      );

      const resendActivities = Effect.fn("Admin.resendActivities")(function* ({
        accountId,
        channelId,
        ignoreFilters,
        activityIds,
      }: Resend) {
        const ids = Array.dedupe(activityIds);
        if (ids.length === 0) return yield* notDone("No activities selected.");
        if (ids.length > MAX_RESENT_ACTIVITIES) {
          return yield* notDone(
            `Select at most ${MAX_RESENT_ACTIVITIES} activities per resend.`,
          );
        }
        const player = yield* findPlayer(accountId);
        const activities = (yield* queries.findActivities({
          accountId,
          ids,
        })).filter(Predicate.isNotNull);
        if (activities.length === 0) {
          return yield* notDone(
            "None of the selected activities could be resent.",
          );
        }
        const posted = yield* activityMessages.postAgain(
          { accountId, ...player, activities },
          { channel: channelId, ignoreFilters },
        );
        const activitiesNotFound = ids.length - activities.length;
        if (Option.isNone(posted)) {
          return {
            channels: [],
            skipped: "no_watching_channels" as const,
            activitiesNotFound,
          };
        }
        const { wanted, messages, error } = posted.value;
        yield* Effect.logInfo("Posted what a player did again").pipe(
          Effect.annotateLogs({
            channel: channelId,
            activities: activities.length,
            messages,
          }),
        );
        return {
          channels: [
            {
              channelId,
              activityCount: wanted,
              messagesSent: messages,
              ...(error !== null && {
                error: Predicate.isError(error)
                  ? error.message
                  : "Posting broke. The log says why.",
              }),
            },
          ],
          activitiesNotFound,
        };
      });

      const banAccount = Effect.fn("Admin.banAccount")(function* ({
        accountId,
        reason,
        note,
        deletesProfile,
      }: NewBan) {
        const refused = yield* queries.findRefusedName(accountId);
        const shown = yield* bans.ban({
          accountId,
          reason,
          note,
          removesProfile: deletesProfile,
          ...Option.getOrUndefined(refused),
        });
        yield* shareImages.purge(shown);
      });

      const updateAccount = Effect.fn("Admin.updateAccount")(function* ({
        accountId,
        changes,
      }: AccountUpdate) {
        const from = yield* transaction(
          Effect.gen(function* () {
            const account = yield* playersQueries.lock(accountId);
            if (Option.isNone(account)) return yield* new AccountNotFound();
            const { username } = account.value;
            if (changes.username !== undefined) {
              const holder = yield* namesQueries.findHolder({
                name: changes.username,
                except: accountId,
              });
              if (Option.isSome(holder)) {
                return yield* notDone("Username is already taken.");
              }
            }
            yield* queries.update({ id: accountId, changes });
            yield* queries.stopWaiting(accountId);
            return username;
          }),
        );
        const to = changes.username ?? from;
        yield* names.moveFiles([{ id: accountId, from, to }]);
        if (!isSameName(from, to) && !isPlaceholderUsername(from)) {
          yield* names.grantFreed(from);
        }
      });

      const giveName = Effect.fn("Admin.giveName")(function* ({
        accountId,
        username,
        pendingUsername,
        holder,
      }: NameGrant) {
        const isGiven = yield* names.give(
          { id: accountId, username, pendingUsername },
          holder && {
            id: holder.id,
            updatedAt: Timestamp.Timestamp.make(holder.updatedAt),
          },
        );
        if (!isGiven) {
          return yield* notDone(
            "Something about this name changed since you looked. Nothing was done.",
          );
        }
      });

      return Admin.of({
        listResendChannels,
        resendActivities,
        banAccount,
        updateAccount,
        deleteAccount: players.remove,
        giveName,
      });
    }),
  );
}
