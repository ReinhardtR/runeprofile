import {
  Array,
  Cache,
  Context,
  Duration,
  Effect,
  Layer,
  Option,
  Predicate,
  Result,
  Schema,
} from "effect";
import { Headers, HttpClientResponse, HttpServerResponse } from "effect/http";

import {
  type AccountUpdate,
  MAX_RESENT_ACTIVITIES,
  type NameCheck,
  type NameGrant,
  type NewBan,
  type Resend,
  type ResendChannel,
  type ResendResult,
} from "@runeprofile/contract/admin-rpc";
import { AccountNotFound } from "@runeprofile/contract/site/errors";
import { Timestamp } from "@runeprofile/database";
import type { AccountId } from "@runeprofile/domain/account";
import { fitOf } from "@runeprofile/domain/hiscores";
import { isPlaceholderUsername } from "@runeprofile/runescape/usernames";
import { getLevelFromXP } from "@runeprofile/runescape/xp";

import { Bans } from "../bans/bans.ts";
import { ActivityMessages } from "../discord/activity-messages.ts";
import { DiscordBot } from "../discord/discord-bot.ts";
import * as DiscordClient from "../discord/discord-client.ts";
import * as DiscordSql from "../discord/discord-sql.ts";
import { HiscoreGains } from "../hiscores/hiscore-gains.ts";
import { Hiscores } from "../hiscores/hiscores.ts";
import { PlayerPictures } from "../models/player-pictures.ts";
import { ShareImages } from "../models/share-images.ts";
import * as NamesSql from "../names/names-sql.ts";
import { Names, isSameName } from "../names/names.ts";
import * as Transactions from "../platform/transactions.ts";
import { Players } from "../players/players.ts";
import * as AdminSql from "./admin-sql.ts";
import { ClanDecisions } from "./clan-decisions.ts";
import { type NotDone, notDone } from "./not-done.ts";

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
    readonly banAccount: (
      ban: NewBan,
    ) => Effect.Effect<void, AccountNotFound | NotDone>;
    readonly updateAccount: (
      update: AccountUpdate,
    ) => Effect.Effect<void, AccountNotFound | NotDone>;
    readonly deleteAccount: (
      id: AccountId,
    ) => Effect.Effect<void, AccountNotFound>;
    readonly giveName: (grant: NameGrant) => Effect.Effect<void, NotDone>;
    /** Whose XP the hiscores have for the name that this player waits for. */
    readonly checkName: (
      id: AccountId,
    ) => Effect.Effect<NameCheck, AccountNotFound | NotDone>;
    readonly clans: ClanDecisions["Service"];
    /** A small PNG, of the default player for who has no model. */
    readonly drawFace: (
      username: string,
    ) => Effect.Effect<Uint8Array<ArrayBuffer>>;
  }
>()("runeprofile/Admin") {
  static readonly layer = Layer.effect(
    Admin,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* AdminSql.make;
      const discordQueries = yield* DiscordSql.make;
      const namesQueries = yield* NamesSql.make;
      const activityMessages = yield* ActivityMessages;
      const shareImages = yield* ShareImages;
      const playerPictures = yield* PlayerPictures;
      const players = yield* Players;
      const names = yield* Names;
      const bans = yield* Bans;
      const hiscores = yield* Hiscores;
      const hiscoreGains = yield* HiscoreGains;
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
        expectsNoProfile = false,
      }: NewBan) {
        const refused = yield* queries.findRefusedName(accountId);
        const shown = yield* bans
          .ban({
            accountId,
            reason,
            note,
            removesProfile: deletesProfile,
            expectsNoProfile,
            ...Option.getOrUndefined(refused),
          })
          .pipe(
            Effect.catchTag("HasProfile", () =>
              notDone(
                "They got a real profile since you looked. Nothing was done. Look at it first.",
              ),
            ),
          );
        yield* shareImages.purge(shown);
      });

      const updateAccount = Effect.fn("Admin.updateAccount")(function* ({
        accountId,
        changes,
      }: AccountUpdate) {
        const from = yield* transaction(
          Effect.gen(function* () {
            const { username } = yield* players.lock(accountId).pipe(
              // It would show their profile again, while they stay banned.
              Effect.catchTag("Banned", () =>
                notDone("They are banned, so their profile can't be changed."),
              ),
            );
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

      const checkName = Effect.fn("Admin.checkName")(function* (id: AccountId) {
        const { pendingUsername: name } = yield* findPlayer(id);
        if (name === null) {
          return yield* notDone("This player doesn't wait for a name anymore.");
        }
        const holder = yield* namesQueries.findHolder({ name, except: id });
        // Ironmen are on this one too, and theirs can keep who changed names.
        const entry = yield* Effect.result(hiscores.find(name, "normal"));
        const found = Result.getOrElse(entry, () => Option.none());
        const compare = Effect.fnUntraced(function* (id: AccountId) {
          const skills = yield* hiscoreGains.reportedSkills(id);
          return {
            totalLevel: Array.reduce(
              skills,
              0,
              (sum, { xp }) => sum + getLevelFromXP(xp),
            ),
            fit: Option.match(found, {
              onNone: () => null,
              onSome: (entry) =>
                fitOf(
                  entry,
                  Object.fromEntries(skills.map(({ name, xp }) => [name, xp])),
                ),
            }),
          };
        });
        return {
          hiscores: Result.isFailure(entry)
            ? ("unavailable" as const)
            : Option.isSome(found)
              ? ("known" as const)
              : ("unknown" as const),
          claimant: yield* compare(id),
          holder: Option.isSome(holder)
            ? yield* compare(holder.value.id)
            : null,
        };
      });

      const deleteAccount = Effect.fn("Admin.deleteAccount")(function* (
        id: AccountId,
      ) {
        const username = yield* players.remove(id);
        if (!isPlaceholderUsername(username)) yield* names.grantFreed(username);
      });

      const drawFace = Effect.fn("Admin.drawFace")(function* (name: string) {
        const response = yield* playerPictures.serve(
          "face",
          name,
          Headers.empty,
        );
        const { body } = HttpServerResponse.toWeb(response);
        return new Uint8Array(
          yield* Effect.promise(() => new Response(body).arrayBuffer()),
        );
      });

      return Admin.of({
        listResendChannels,
        resendActivities,
        banAccount,
        updateAccount,
        deleteAccount,
        giveName,
        checkName,
        clans: yield* ClanDecisions,
        drawFace,
      });
    }),
  ).pipe(Layer.provide(ClanDecisions.layer));
}
