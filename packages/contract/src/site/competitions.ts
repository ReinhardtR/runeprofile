import { Schema, Struct } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { AccountType } from "@runeprofile/domain/account";
import {
  MAX_TITLE,
  canBeAddedUp,
  metricsNamed,
} from "@runeprofile/domain/competitions";
import { ModelPerks } from "@runeprofile/domain/perks";

import { CachePolicy } from "../cache-policy.ts";
import { Time, WholeNumberParam, cursorQuery, pageFields } from "../paging.ts";
import { RateLimitPolicy } from "../rate-limit-policy.ts";
import { ClanName, Member } from "./clans.ts";
import {
  AccountNotFound,
  CompetitionNotFound,
  CompetitionOver,
  CompetitionStarted,
  CompetitionsPaused,
  InvalidCompetition,
  InvalidCursor,
  NotClanStaff,
  NotInCompetition,
  NotLoggedIn,
  OtherProfile,
  TooManyCompetitions,
  withCode,
} from "./errors.ts";

export const CompetitionStatus = Schema.Literals([
  "planned",
  "running",
  /** Over, but the hiscores can still change the results. */
  "provisional",
  "final",
]);
export type CompetitionStatus = typeof CompetitionStatus.Type;

export const Competition = Schema.Struct({
  id: Schema.Finite,
  title: Schema.String,
  /** The names of skills, or of bosses like the hiscores have them. */
  metrics: Schema.Array(Schema.String),
  startsAt: Schema.String,
  endsAt: Schema.String,
  status: CompetitionStatus,
});
export interface Competition extends Schema.Schema.Type<typeof Competition> {}

export const Competitor = Schema.Struct({
  username: Schema.String,
  /** Null for who has no RuneProfile. */
  profile: Schema.NullOr(
    Schema.Struct({
      accountType: AccountType,
      perks: Schema.NullOr(ModelPerks),
    }),
  ),
  /** Null for who gained nothing, or who we have no numbers of. */
  rank: Schema.NullOr(Schema.Finite),
  /** Null when we have no numbers. */
  gained: Schema.NullOr(Schema.Finite),
  /** In the order of the metrics. */
  gains: Schema.Array(Schema.NullOr(Schema.Finite)),
  /** From when on it's counted, for who that isn't the start for. */
  countedFrom: Schema.NullOr(Schema.String),
  /** After the end, whether the hiscores agree. */
  isConfirmed: Schema.Boolean,
});
export interface Competitor extends Schema.Schema.Type<typeof Competitor> {}

export const CompetitionPage = Schema.Struct({
  ...Competition.fields,
  clanName: Schema.String,
  /** Of everyone, not only this page. */
  total: Schema.Finite,
  totalGained: Schema.Finite,
  /** How many we have no numbers of. */
  unknown: Schema.Finite,
  /** Most gained first. */
  players: Schema.Array(Competitor),
  ...pageFields("players"),
});
export interface CompetitionPage extends Schema.Schema.Type<
  typeof CompetitionPage
> {}

export const Leader = Schema.Struct(
  Struct.pick(Competitor.fields, ["username", "profile", "rank", "gained"]),
);
export interface Leader extends Schema.Schema.Type<typeof Leader> {}

/** One in a list, with who is ahead. */
export const ListedCompetition = Schema.Struct({
  ...Competition.fields,
  /** How many take part. That isn't known before the start. */
  total: Schema.Finite,
  /** The first three. Nobody is there without a gain. */
  leaders: Schema.Array(Leader),
});
export interface ListedCompetition extends Schema.Schema.Type<
  typeof ListedCompetition
> {}

export const ClanCompetitions = Schema.Struct({
  /** What is running or planned, first to start first. On every page. */
  open: Schema.Array(ListedCompetition),
  /** What is over, last to end first. */
  ended: Schema.Array(ListedCompetition),
  ...pageFields("ended competitions"),
});
export interface ClanCompetitions extends Schema.Schema.Type<
  typeof ClanCompetitions
> {}

/** What only the owner of the clan and their staff get to see of a player. */
export const ManagedCompetitor = Schema.Struct({
  ...Competitor.fields,
  /** Their name when they came in, when they have another one now. */
  formerName: Schema.NullOr(Schema.String),
});
export interface ManagedCompetitor extends Schema.Schema.Type<
  typeof ManagedCompetitor
> {}

export const ManagedCompetition = Schema.Struct({
  ...CompetitionPage.fields,
  players: Schema.Array(ManagedCompetitor),
});
export interface ManagedCompetition extends Schema.Schema.Type<
  typeof ManagedCompetition
> {}

const params = {
  id: WholeNumberParam.check(
    Schema.isBetween({ minimum: 1, maximum: 2 ** 31 - 1 }),
  ),
};

/** Anyone can ask, so how long a page is isn't up to them. */
export class CompetitionsGroup extends HttpApiGroup.make("competitions").add(
  HttpApiEndpoint.get("list", "/clans/:name/competitions", {
    params: { name: ClanName },
    query: cursorQuery,
    success: ClanCompetitions,
    error: withCode(InvalidCursor),
  })
    .annotate(RateLimitPolicy, "clanSearch")
    .annotate(CachePolicy, {
      cache: "clan-competitions-v2",
      query: Object.keys(cursorQuery),
      control: "public, max-age=0, s-maxage=60",
    }),
  HttpApiEndpoint.get("get", "/competitions/:id", {
    params,
    query: cursorQuery,
    success: CompetitionPage,
    error: [withCode(CompetitionNotFound), withCode(InvalidCursor)],
  })
    .annotate(RateLimitPolicy, "clanSearch")
    .annotate(CachePolicy, {
      cache: "competitions-v2",
      query: Object.keys(cursorQuery),
      control: "public, max-age=0, s-maxage=60",
    }),
) {}

const Title = Schema.Trim.check(
  Schema.isBetweenLength(1, MAX_TITLE),
  // Nothing that can't be seen, or that turns the text around it.
  Schema.isPattern(/^\P{C}*$/u),
);

const Metrics = Schema.Array(Schema.String).check(
  Schema.makeFilter((names) => {
    const metrics = metricsNamed(names);
    return (
      (metrics.length === names.length && canBeAddedUp(metrics)) ||
      "Expected skills or bosses, not both"
    );
  }),
);

export const CompetitionPlan = Schema.Struct({
  title: Title,
  metrics: Metrics,
  /** Null to start now, or to keep the start of one that has started. */
  startsAt: Schema.NullOr(Time),
  endsAt: Time,
});
export interface CompetitionPlan extends Schema.Schema.Type<
  typeof CompetitionPlan
> {}

/** Every tab shares the login, so a tab says which profile it shows. */
const shownProfile = { username: Schema.String };

const notStaff = [
  withCode(NotLoggedIn),
  withCode(AccountNotFound),
  withCode(OtherProfile),
  withCode(NotClanStaff),
] as const;

/**
 * For the owner of a clan and their staff. What they read here isn't cached, so
 * they see what they just changed.
 */
export class ManageCompetitionsGroup extends HttpApiGroup.make(
  "manageCompetitions",
).add(
  /** What everyone gets of these is up to 10 minutes old. */
  HttpApiEndpoint.get("members", "/customize/clan/members", {
    success: Schema.Struct({ members: Schema.Array(Member) }),
    error: [withCode(NotLoggedIn), withCode(NotClanStaff)],
  }),
  /** Null for who can't change the competitions of a clan. */
  HttpApiEndpoint.get("list", "/customize/competitions", {
    query: cursorQuery,
    success: Schema.NullOr(
      Schema.Struct({
        ...shownProfile,
        /**
         * While we can't ask the hiscores. None can be made or started then, and
         * planned ones are put off.
         */
        isPaused: Schema.Boolean,
        clanName: Schema.String,
        ...ClanCompetitions.fields,
      }),
    ),
    error: withCode(InvalidCursor),
  }),
  /** Null for who can't change this one. */
  HttpApiEndpoint.get("get", "/customize/competitions/:id", {
    params,
    query: cursorQuery,
    success: Schema.NullOr(
      Schema.Struct({
        ...shownProfile,
        competition: ManagedCompetition,
        /** The names of who they took out. */
        removed: Schema.Array(Schema.String),
      }),
    ),
    error: withCode(InvalidCursor),
  }),
  HttpApiEndpoint.post("create", "/customize/competitions", {
    payload: Schema.Struct({ ...shownProfile, ...CompetitionPlan.fields }),
    success: Competition,
    error: [
      ...notStaff,
      withCode(InvalidCompetition),
      withCode(TooManyCompetitions),
      withCode(CompetitionsPaused),
    ],
  }).annotate(RateLimitPolicy, "customize"),
  HttpApiEndpoint.post("change", "/customize/competitions/:id", {
    params,
    payload: Schema.Struct({ ...shownProfile, ...CompetitionPlan.fields }),
    success: Competition,
    error: [
      ...notStaff,
      withCode(CompetitionNotFound),
      withCode(CompetitionStarted),
      withCode(CompetitionOver),
      withCode(InvalidCompetition),
      /** Only for one that would start now. */
      withCode(CompetitionsPaused),
    ],
  }).annotate(RateLimitPolicy, "customize"),
  /** For good, also one that is over. */
  HttpApiEndpoint.post("delete", "/customize/competitions/:id/delete", {
    params,
    payload: Schema.Struct(shownProfile),
    error: [...notStaff, withCode(CompetitionNotFound)],
  }).annotate(RateLimitPolicy, "customize"),
  HttpApiEndpoint.post("setPlayer", "/customize/competitions/:id/players", {
    params,
    payload: Schema.Struct({
      ...shownProfile,
      player: Schema.String.check(Schema.isBetweenLength(1, 20)),
      isRemoved: Schema.Boolean,
    }),
    error: [
      ...notStaff,
      withCode(CompetitionNotFound),
      withCode(NotInCompetition),
    ],
  }).annotate(RateLimitPolicy, "customize"),
) {}
