import {
  ByteSize,
  DateTime,
  Effect,
  Option,
  Schema,
  SchemaGetter,
} from "effect";
import { HttpIncomingMessage } from "effect/http";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { Activity } from "@runeprofile/domain/activity";
import { ClanRole } from "@runeprofile/domain/clan";
import { MAX_SKILL_XP } from "@runeprofile/runescape/skills";

import { isStorable } from "../paging.ts";
import { RateLimitPolicy, RefusesTooMany } from "../rate-limit-policy.ts";
import {
  AccountNotFound,
  ActivityNotFound,
  Banned,
  InvalidRoster,
  NotClanStaff,
  NotRealGame,
  Unverified,
  withCode,
} from "./errors.ts";
import { AccountIdParam, Username } from "./players.ts";

const Text = Schema.String.check(isStorable);
const Int32 = Schema.Int.check(Schema.isInt32());

/** By id. */
const numbers = <S extends Schema.Top>(value: S) =>
  Schema.Record(Schema.String, value).check(
    Schema.isPropertyNames(Schema.String.check(Schema.isPattern(/^-?\d+$/))),
  );

/** Left out when it isn't right: a detail is never worth losing a sync for. */
const detail = <S extends Schema.Top>(schema: S) =>
  Schema.optionalKey(
    schema.pipe(Schema.catchDecoding(() => Effect.succeedNone)),
  );

/** The game keeps it in a byte. We sort by the opposite of it. */
const Rank = Schema.Int.check(
  Schema.isBetween({ minimum: -128, maximum: 127 }),
);

/** A clan adds them up, and the total has to stay a number. */
const ValuableDrop = Activity.cases.valuable_drop.mapFields((fields) => ({
  ...fields,
  data: fields.data.mapFields(({ itemId, value }) => ({
    itemId,
    value: value.check(Schema.isBetween({ minimum: 0, maximum: 1e15 })),
  })),
}));

/** It ends up on every member. */
const ClanTitle = Text.check(Schema.isMaxLength(50));

const isDay = Schema.makeFilter((text: string) =>
  Option.exists(
    DateTime.make(`${text}T00:00:00Z`),
    (day) => DateTime.formatIsoDateUtc(day) === text,
  ),
);

const JoinDay = Schema.String.check(isDay);

/** With another space that looks the same, one clan could pass for two. */
const SentClanName = Schema.String.pipe(
  Schema.decodeTo(Schema.Trim.check(isStorable), {
    decode: SchemaGetter.transform((name) => name.replaceAll("\u00a0", " ")),
    encode: SchemaGetter.passthrough(),
  }),
);

const ReportedClan = Schema.Struct({
  /** Empty for who has no clan, or doesn't share it. */
  name: SentClanName,
  rank: Rank,
  icon: Int32,
  title: Text,
  joinedOn: detail(JoinDay),
  owner: detail(
    Schema.Trim.check(
      Schema.isMinLength(1),
      Schema.isMaxLength(20),
      isStorable,
    ),
  ),
});
export interface ReportedClan extends Schema.Schema.Type<typeof ReportedClan> {}

/** Everyone in a clan, as the game shows it to its staff. */
export const ClanList = Schema.Struct({
  clanName: SentClanName,
  members: Schema.Array(
    Schema.Struct({
      name: Text,
      rank: Rank,
      joinedOn: Schema.NullOr(JoinDay).pipe(
        Schema.catchDecoding(() => Effect.succeedSome(null)),
        Schema.withDecodingDefaultTypeKey(Effect.succeed(null)),
      ),
    }),
  ),
  /** How the clan calls each rank. */
  titles: numbers(Schema.Struct({ icon: Int32, title: ClanTitle })),
  /** Sent by itself, and not because someone asked for it. */
  isAutomatic: Schema.Boolean,
});
export type ClanList = typeof ClanList.Type;

export const ClanSyncResult = Schema.Struct({
  result: Schema.Literals(["applied", "waiting", "unchanged", "too_soon"]),
  leavers: Schema.Int,
  rankChanges: Schema.Int,
  /** How many on the list have no profile. */
  notOnRuneProfile: Schema.Int,
});
export type ClanSyncResult = typeof ClanSyncResult.Type;

const MAX_RECORDS = 1000;
const MAX_BOSS_LENGTH = 100;

const isBoss = (name: string) =>
  name !== "" &&
  name.length <= MAX_BOSS_LENGTH &&
  name.isWellFormed() &&
  !name.includes("\0");

/**
 * By boss, in the words of the Chat Commands plugin. That takes them from the
 * chat, so there is a lot of nonsense among them, which is left out.
 */
const records = (isValid: (value: number) => boolean) =>
  Schema.Json.pipe(
    Schema.decodeTo(Schema.Record(Schema.String, Schema.Finite), {
      decode: SchemaGetter.transform((sent: Schema.Json) =>
        sent === null || typeof sent !== "object" || Array.isArray(sent)
          ? {}
          : Object.fromEntries(
              Object.entries(sent)
                .flatMap(([boss, value]) =>
                  typeof value === "number" && isBoss(boss) && isValid(value)
                    ? [[boss, value] as const]
                    : [],
                )
                .slice(0, MAX_RECORDS),
            ),
      ),
      encode: SchemaGetter.passthrough({ strict: false }),
    }),
    Schema.withDecodingDefaultTypeKey(Effect.succeed({})),
  );

const isInt32 = Schema.is(Int32);
const MAX_PERSONAL_BEST = 7 * 86_400;

const bossRecords = {
  killCounts: records((kills) => isInt32(kills) && kills >= 0),
  /** In seconds. */
  personalBests: records(
    (seconds) => seconds > 0 && seconds <= MAX_PERSONAL_BEST,
  ),
};

/** Raw numbers of the game. What they mean is decided here, not there. */
const variables = {
  varps: Schema.optionalKey(numbers(Int32)),
  varbits: Schema.optionalKey(numbers(Int32)),
};

export const Sync = Schema.Struct({
  id: AccountIdParam,
  username: Username,
  accountType: Int32,
  /** 1 for a player of the Hardcore Worlds. */
  hardcoreMain: Schema.optionalKey(Schema.Int),
  clan: Schema.optionalKey(ReportedClan),
  /** What made the plugin sync. */
  eventSource: Schema.optionalKey(Schema.String),
  groupName: Schema.optionalKey(Text),
  gimGroupSize: Schema.optionalKey(Schema.Int),
  ...variables,
  ...bossRecords,
  /** Plugins that send varbits leave this out, and the varps below too. */
  achievementDiaryTiers: Schema.Array(
    Schema.Struct({
      areaId: Int32,
      tierIndex: Int32,
      completedCount: Int32,
    }),
  ).pipe(Schema.withDecodingDefaultTypeKey(Effect.succeed([]))),
  combatAchievementTiers: Schema.optionalKey(numbers(Int32)),
  combatAchievementVarps: Schema.optionalKey(numbers(Int32)),
  items: numbers(Int32),
  /** What dropped since the last sync, by item. */
  itemDeltas: Schema.optionalKey(numbers(Schema.Finite)),
  quests: numbers(Int32),
  /** The game stops counting there, private servers don't. */
  skills: Schema.Record(
    Schema.String,
    Int32.check(Schema.isLessThanOrEqualTo(MAX_SKILL_XP)),
  ),
});
export interface Sync extends Schema.Schema.Type<typeof Sync> {}

const answer = <const Text extends string>(text: Text) =>
  Schema.Struct({ message: Schema.tag(text) });

/** A list of 1000 has 60 KB. */
const MAX_CLAN_LIST_SIZE = ByteSize.kibibytes(128);

/** A sync has 27 KB at most, and everything in the game at once 68 KB. */
const MAX_SYNC_SIZE = ByteSize.kibibytes(128);

/** What the plugin sends about its player. */
export class PluginGroup extends HttpApiGroup.make("plugin").add(
  HttpApiEndpoint.post("sync", "/profiles", {
    payload: Sync,
    success: Schema.Struct({
      ...answer("Profile updated").fields,
      created: Schema.Boolean,
    }),
    error: [withCode(Banned), withCode(NotRealGame), withCode(Unverified)],
  })
    .annotate(HttpIncomingMessage.MaxBodySize, MAX_SYNC_SIZE)
    // The plugin keeps what it couldn't send for its next sync.
    .annotate(RateLimitPolicy, "plugin"),

  /** Right before someone shows their log in the chat. */
  HttpApiEndpoint.post("bossRecords", "/profiles/boss-records", {
    payload: Schema.Struct({
      id: AccountIdParam,
      ...variables,
      ...bossRecords,
    }),
    success: answer("Boss records updated"),
    error: [withCode(Banned), withCode(AccountNotFound)],
    // A sync brings them too.
  }).annotate(RateLimitPolicy, "plugin"),

  HttpApiEndpoint.post(
    "setDefaultClogPage",
    "/profiles/set-default-clog-page",
    {
      payload: Schema.Struct({ id: AccountIdParam, page: Text }),
      success: answer("Default collection log page set successfully"),
      error: [withCode(Banned), withCode(AccountNotFound)],
    },
  ),

  HttpApiEndpoint.post("addActivities", "/profiles/activities", {
    payload: Schema.Struct({
      id: AccountIdParam,
      activities: Schema.Array(ValuableDrop),
      /** The same when the plugin sends it again. Older versions have none. */
      requestId: Schema.optionalKey(Schema.String.check(Schema.isUUID())),
    }),
    success: answer("Activities added successfully"),
    error: [withCode(Banned), withCode(AccountNotFound)],
  })
    .annotate(RateLimitPolicy, "plugin")
    .annotate(RefusesTooMany, false),

  HttpApiEndpoint.delete(
    "deleteActivity",
    "/profiles/accounts/:id/activities/:activityId",
    {
      params: {
        id: AccountIdParam,
        activityId: Schema.String.check(Schema.isUUID()),
      },
      success: answer("Activity deleted successfully"),
      error: withCode(ActivityNotFound),
    },
  ),

  HttpApiEndpoint.delete("deleteProfile", "/profiles/:id", {
    params: { id: AccountIdParam },
    success: answer("Profile deleted successfully"),
    error: withCode(AccountNotFound),
  }),

  HttpApiEndpoint.post("syncClan", "/clans/sync", {
    payload: Schema.Struct({ id: AccountIdParam, ...ClanList.fields }),
    success: Schema.Struct({
      ...ClanSyncResult.fields,
      /** Logs them in to say yes to a list that waits. Works once. */
      url: Schema.optionalKey(Schema.String),
    }),
    error: [
      withCode(AccountNotFound),
      withCode(Banned),
      withCode(NotClanStaff),
      withCode(InvalidRoster),
    ],
  })
    .annotate(HttpIncomingMessage.MaxBodySize, MAX_CLAN_LIST_SIZE)
    .annotate(RateLimitPolicy, "plugin"),

  /** What a member sees, for a clan that nobody manages here. */
  HttpApiEndpoint.post("checkClan", "/clans/check", {
    payload: Schema.Struct({
      id: AccountIdParam,
      clanName: ClanList.fields.clanName,
      members: ClanList.fields.members,
    }),
    success: answer("Clan list received"),
    error: [
      withCode(AccountNotFound),
      withCode(Banned),
      withCode(InvalidRoster),
    ],
  })
    .annotate(HttpIncomingMessage.MaxBodySize, MAX_CLAN_LIST_SIZE)
    .annotate(RateLimitPolicy, "plugin"),

  /** Asked at login and then every hour, by every player. */
  HttpApiEndpoint.post("myClan", "/clans/mine", {
    payload: Schema.Struct({ id: AccountIdParam }),
    success: Schema.Struct({
      /** Null for who may not run it. */
      clan: Schema.NullOr(
        Schema.Struct({ name: Schema.String, role: ClanRole }),
      ),
      lastSyncAt: Schema.NullOr(Schema.String),
      /** Whether to send their list once with `checkClan`. */
      isListAsked: Schema.Boolean,
      /** When their competitions start or end, in the next day. */
      syncTimes: Schema.Array(Schema.String),
    }),
  }).annotate(RateLimitPolicy, "plugin"),
) {}
