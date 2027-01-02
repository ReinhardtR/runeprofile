import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { Query } from "effect/ui";

import {
  ClanBlock,
  ClanCandidate,
  ClanClaimDenial,
  ClanGrant,
  ClanNameReturn,
  ClanOwnerCheck,
  ClanTakeover,
} from "@runeprofile/contract/admin-rpc";
import { AccountId, StoredAccountType } from "@runeprofile/domain/account";
import { ClanClaimStatus } from "@runeprofile/domain/clan";

import { MaybeDone } from "../api/maybe-done.ts";
import { NotDone } from "../api/not-done.ts";
import { Timestamp } from "../api/timestamp.ts";

export const ClanOwnersTag = Query.Tag("clan-owners");

const ClanPlayer = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
  bannedName: Schema.NullOr(Schema.String),
  accountType: StoredAccountType,
});

const Owner = Schema.Struct({
  ...ClanPlayer.fields,
  /** Without that they can't run it. */
  isGameOwner: Schema.Boolean,
  /** Since when it is theirs. */
  claimedAt: Schema.NullOr(Timestamp),
  /** When their profile was made. */
  createdAt: Timestamp,
  /** When they last synced. */
  updatedAt: Timestamp,
});
export interface Owner extends Schema.Schema.Type<typeof Owner> {}

/** Someone who claimed a clan, or has the owner's rank in it. */
export const Candidate = Schema.Struct({
  ...ClanPlayer.fields,
  clanName: Schema.String,
  createdAt: Timestamp,
  updatedAt: Timestamp,
  isGameOwner: Schema.Boolean,
  isClanBlocked: Schema.Boolean,
  memberCount: Schema.Finite,
  owner: Schema.NullOr(Owner),
  /** Another clan that is theirs. */
  owns: Schema.NullOr(Schema.String),
  claim: Schema.NullOr(
    Schema.Struct({ status: ClanClaimStatus, createdAt: Timestamp }),
  ),
});
export interface Candidate extends Schema.Schema.Type<typeof Candidate> {}

export const BlockedClan = Schema.Struct({
  clanId: Schema.Int,
  name: Schema.String,
  blockedAt: Timestamp,
  memberCount: Schema.Finite,
});
export interface BlockedClan extends Schema.Schema.Type<typeof BlockedClan> {}

/** One that went to who claimed it a month ago, without one of us. */
export const GivenClan = Schema.Struct({
  clanId: Schema.Int,
  name: Schema.String,
  givenAt: Timestamp,
  owner: ClanPlayer,
  memberCount: Schema.Finite,
});
export interface GivenClan extends Schema.Schema.Type<typeof GivenClan> {}

/** One whose name another clan got. It has everything else that it had. */
export const NamelessClan = Schema.Struct({
  clanId: Schema.Int,
  /** The last one it had. */
  name: Schema.String,
  lostAt: Timestamp,
  isBlocked: Schema.Boolean,
  owner: Schema.NullOr(ClanPlayer),
  isNameFree: Schema.Boolean,
});
export interface NamelessClan extends Schema.Schema.Type<typeof NamelessClan> {}

/** Who runs a clan. */
export const ClanRun = Schema.Struct({
  /** Null when nobody claimed it yet. */
  clanId: Schema.NullOr(Schema.Int),
  name: Schema.String,
  owner: Schema.NullOr(Owner),
  /** Whether that went without one of us, after a month. */
  isGivenByTime: Schema.Boolean,
  staff: Schema.Array(ClanPlayer),
  blockedAt: Schema.NullOr(Timestamp),
  /** When the last list of the game was made that the clan uses. */
  listedAt: Schema.NullOr(Timestamp),
  /** Everyone who claimed it or has the owner's rank, without the owner. */
  candidates: Schema.Array(Candidate),
});
export interface ClanRun extends Schema.Schema.Type<typeof ClanRun> {}

const success = HttpApiSchema.NoContent;
const error = [NotDone, MaybeDone] as const;

export class ClanOwnersApi extends HttpApiGroup.make("clanOwners")
  .add(
    /** Every claim that wasn't granted, also those that we turned down. */
    HttpApiEndpoint.get("listClaims", "/", {
      success: Schema.Array(Candidate),
    }),
    HttpApiEndpoint.get("listBlocked", "/list-blocked", {
      success: Schema.Array(BlockedClan),
    }),
    /** The last one first. */
    HttpApiEndpoint.get("listGiven", "/list-given", {
      success: Schema.Array(GivenClan),
    }),
    /** The one that lost its name last first. */
    HttpApiEndpoint.get("listNameless", "/list-nameless", {
      success: Schema.Array(NamelessClan),
    }),
    /** Also for a clan that nobody claimed. */
    HttpApiEndpoint.post("find", "/find", {
      payload: Schema.Struct({ name: Schema.String }),
      success: ClanRun,
    }),
    /** What speaks for and against someone with the owner's rank. */
    HttpApiEndpoint.post("check", "/check", {
      payload: ClanCandidate,
      success: ClanOwnerCheck,
      error: NotDone,
    }),
    HttpApiEndpoint.post("give", "/give", {
      payload: ClanGrant,
      success,
      error,
    }),
    HttpApiEndpoint.post("deny", "/deny", {
      payload: ClanClaimDenial,
      success,
      error,
    }),
    /** They can't claim it again, and their staff and lists go too. */
    HttpApiEndpoint.post("takeBack", "/take-back", {
      payload: ClanTakeover,
      success,
      error,
    }),
    /** Only when no other clan has the name now. */
    HttpApiEndpoint.post("giveNameBack", "/give-name-back", {
      payload: ClanNameReturn,
      success,
      error,
    }),
    HttpApiEndpoint.post("setBlocked", "/set-blocked", {
      payload: ClanBlock,
      success,
      error,
    }),
  )
  .prefix("/clan-owners") {}
