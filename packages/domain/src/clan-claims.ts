import { Schema } from "effect";

/** How many members have to agree before a claim needs no admin. */
export const ENOUGH_MEMBERS = 5;

/**
 * What speaks for and against someone owning the clan they are in. Everyone
 * sends their own data, so it is other members who have to back it up. They only
 * know the owner's name, and a free name can be taken by any profile, so the
 * profile has to have that name for a while too.
 */
export const ClaimEvidence = Schema.Struct({
  /** Both the profile and its name are older than a month. */
  isKnownPlayer: Schema.Boolean,
  /** Members whose game named them lately, with a profile that isn't new. */
  agree: Schema.Int,
  /**
   * Members whose game named someone else lately. Also who a list took off, and
   * who is still in the clan that this looks like the new name of.
   */
  disagree: Schema.Int,
  /** Members who synced lately, while their game named nobody. */
  silent: Schema.Int,
  /** The same for staff, who know who owns it. Also who a list took off. */
  silentStaff: Schema.Int,
  /** Others in either clan who have the rank of the owner. */
  otherOwners: Schema.Array(Schema.String),
});
export interface ClaimEvidence extends Schema.Schema.Type<
  typeof ClaimEvidence
> {}

/** Whether nothing speaks more against it, or less for it, than it did. */
export const isNoWorse = (now: ClaimEvidence, seen: ClaimEvidence): boolean =>
  (now.isKnownPlayer || !seen.isKnownPlayer) &&
  now.agree >= seen.agree &&
  now.disagree <= seen.disagree &&
  now.silentStaff <= seen.silentStaff &&
  now.otherOwners.every((name) => seen.otherOwners.includes(name));

/** Whether nobody says that it's someone else's. */
export const isUndisputed = ({
  isKnownPlayer,
  disagree,
  otherOwners,
}: ClaimEvidence): boolean =>
  isKnownPlayer && disagree === 0 && otherOwners.length === 0;

export const isProven = (evidence: ClaimEvidence): boolean =>
  isUndisputed(evidence) &&
  evidence.agree >= ENOUGH_MEMBERS &&
  evidence.silentStaff === 0;

/**
 * Whether the clan that we knew by this name is gone from the game, so another
 * one can have it. Members who don't say who owns theirs can still be in it.
 */
export const isAbandoned = (evidence: ClaimEvidence): boolean =>
  isProven(evidence) && evidence.silent === 0;
