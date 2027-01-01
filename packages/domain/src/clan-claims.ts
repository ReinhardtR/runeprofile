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
  now.otherOwners.every((name) => seen.otherOwners.includes(name));

export const isProven = ({
  isKnownPlayer,
  agree,
  disagree,
  otherOwners,
}: ClaimEvidence): boolean =>
  isKnownPlayer &&
  agree >= ENOUGH_MEMBERS &&
  disagree === 0 &&
  otherOwners.length === 0;
