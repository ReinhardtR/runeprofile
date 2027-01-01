import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { Query } from "effect/ui";

import {
  ClanBlock,
  ClanCandidate,
  ClanClaimDenial,
  ClanGrant,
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
});

/** Someone who claimed a clan, or has the owner's rank in it. */
export const Candidate = Schema.Struct({
  ...ClanPlayer.fields,
  clanName: Schema.String,
  /** When they last synced. */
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

/** Who runs a clan. */
export const ClanRun = Schema.Struct({
  /** Null when nobody claimed it yet. */
  clanId: Schema.NullOr(Schema.Int),
  name: Schema.String,
  owner: Schema.NullOr(Owner),
  claimedAt: Schema.NullOr(Timestamp),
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
    HttpApiEndpoint.post("setBlocked", "/set-blocked", {
      payload: ClanBlock,
      success,
      error,
    }),
  )
  .prefix("/clan-owners") {}
