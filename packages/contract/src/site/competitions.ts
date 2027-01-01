import { Schema, Struct } from "effect";
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api";

import { AccountType } from "@runeprofile/domain/account";
import {
  MAX_TITLE,
  canBeAddedUp,
  metricsNamed,
} from "@runeprofile/domain/competitions";
import { NamePerks } from "@runeprofile/domain/perks";

import { CachePolicy } from "../cache-policy.ts";
import { Time, WholeNumberParam, pageFields, pageQuery } from "../paging.ts";
import { RateLimitPolicy } from "../rate-limit-policy.ts";
import { ClanName } from "./clans.ts";
import {
  AccountNotFound,
  CompetitionNotFound,
  CompetitionOver,
  CompetitionStarted,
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
      perks: Schema.NullOr(NamePerks),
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

const params = {
  id: WholeNumberParam.check(
    Schema.isBetween({ minimum: 1, maximum: 2 ** 31 - 1 }),
  ),
};
const listQuery = pageQuery({ max: 50, default: 10 });
const playersQuery = pageQuery({ max: 100, default: 25 });

export class CompetitionsGroup extends HttpApiGroup.make("competitions").add(
  HttpApiEndpoint.get("list", "/clans/:name/competitions", {
    params: { name: ClanName },
    query: listQuery,
    success: ClanCompetitions,
    error: withCode(InvalidCursor),
  }).annotate(CachePolicy, {
    cache: "clan-competitions-v2",
    control: "public, max-age=0, s-maxage=60",
  }),
  HttpApiEndpoint.get("get", "/competitions/:id", {
    params,
    query: playersQuery,
    success: CompetitionPage,
    error: [withCode(CompetitionNotFound), withCode(InvalidCursor)],
  }).annotate(CachePolicy, {
    cache: "competitions",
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
  /** Null for who can't change the competitions of a clan. */
  HttpApiEndpoint.get("list", "/customize/competitions", {
    query: listQuery,
    success: Schema.NullOr(
      Schema.Struct({
        ...shownProfile,
        clanName: Schema.String,
        ...ClanCompetitions.fields,
      }),
    ),
    error: withCode(InvalidCursor),
  }),
  /** Null for who can't change this one. */
  HttpApiEndpoint.get("get", "/customize/competitions/:id", {
    params,
    query: playersQuery,
    success: Schema.NullOr(
      Schema.Struct({
        ...shownProfile,
        competition: CompetitionPage,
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
    ],
  }).annotate(RateLimitPolicy, "customize"),
  HttpApiEndpoint.post("cancel", "/customize/competitions/:id/cancel", {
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
