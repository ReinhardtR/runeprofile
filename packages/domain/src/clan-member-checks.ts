import type { AccountId } from "./account.ts";
import { nameKey } from "./clan-roster.ts";
import {
  type Roster,
  type RosterProfile,
  keysOf,
  leaversIn,
  planSync,
} from "./clan-sync.ts";

/** What the game of one member said about who is in the clan. */
export interface MemberCheck {
  readonly accountId: AccountId;
  /** In milliseconds, like every time here. */
  readonly takenAt: number;
  /** Who says to be in the clan, and wasn't on the list. */
  readonly missing: ReadonlyArray<AccountId>;
}

export const NEEDED_MEMBERS = 3;
/** So that the others have a day to say that someone is still there. */
const NEEDED_TIME = 24 * 60 * 60 * 1000;

/**
 * Who isn't on a list, and can't be there with another name either. Several can
 * have a new name, also one that was someone else's. So whoever joined on the
 * day of a name that we don't know is left alone.
 */
export const missingOn = (
  roster: Roster,
  profiles: ReadonlyArray<RosterProfile>,
  ownerId: AccountId | null,
) => {
  const known = new Set(
    profiles.flatMap((profile) =>
      keysOf(profile).map((key) => `${profile.joinedOn} ${key}`),
    ),
  );
  const unknownDays = new Set(
    roster.members
      .filter(
        ({ name, joinedOn }) => !known.has(`${joinedOn} ${nameKey(name)}`),
      )
      .map(({ joinedOn }) => joinedOn),
  );
  const others = profiles.filter(
    ({ joinedOn }) => joinedOn === null || !unknownDays.has(joinedOn),
  );
  const isDayUnknown = new Set(
    unknownDays.size === 0
      ? []
      : others
          .filter(({ joinedOn }) => joinedOn === null)
          .map(({ accountId }) => accountId),
  );
  return leaversIn(planSync(roster, others, ownerId).changes).map(
    ({ accountId, syncedAt, before, after }) => ({
      accountId,
      syncedAt,
      before,
      after,
      /** Without the day, they can be any name that we don't know. */
      needsProofOfName: isDayUnknown.has(accountId),
    }),
  );
};

const RECENTLY = 2 * 24 * 60 * 60 * 1000;
const MANY = 3;
const LARGE_SHARE = 0.2;

/**
 * Whether a list misses so many who said to be in the clan just now, that a part
 * of it must be gone.
 */
export const isCutOff = (
  missing: ReadonlyArray<{ readonly accountId: AccountId }>,
  profiles: ReadonlyArray<{
    readonly accountId: AccountId;
    readonly syncedAt: number;
  }>,
  now: number,
) => {
  const recent = profiles.filter(({ syncedAt }) => now - syncedAt < RECENTLY);
  const ids = new Set(missing.map(({ accountId }) => accountId));
  const count = recent.filter(({ accountId }) => ids.has(accountId)).length;
  return count >= MANY && count > recent.length * LARGE_SHARE;
};

/**
 * Since when members agree that someone left, or null when they don't: different
 * ones, for a day, and nobody saw them in the clan since, nor did they send a
 * list themselves. Anyone can make up a list, so one is never enough.
 */
export const agreeSince = (
  player: { readonly accountId: AccountId; readonly syncedAt: number },
  checks: ReadonlyArray<MemberCheck>,
) => {
  const isMissing = ({ missing }: MemberCheck) =>
    missing.includes(player.accountId);
  const lastSeen = Math.max(
    player.syncedAt,
    ...checks
      .filter((check) => !isMissing(check))
      .map(({ takenAt }) => takenAt),
  );
  const since = checks.filter(({ takenAt }) => takenAt > lastSeen);
  const times = since.map(({ takenAt }) => takenAt);
  const first = Math.min(...times);
  const members = new Set(since.map(({ accountId }) => accountId));
  return members.size >= NEEDED_MEMBERS &&
    Math.max(...times) - first >= NEEDED_TIME
    ? first
    : null;
};
