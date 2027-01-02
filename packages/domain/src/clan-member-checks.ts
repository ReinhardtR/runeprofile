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
  return leaversIn(planSync(roster, others, ownerId).changes);
};

/**
 * Whether members agree that someone left: different ones, for a day, and nobody
 * saw them in the clan since. Anyone can make up a list, so one is never enough.
 */
export const hasLeft = (
  player: { readonly accountId: AccountId; readonly syncedAt: number },
  checks: ReadonlyArray<MemberCheck>,
) => {
  const isMissing = ({ missing }: MemberCheck) =>
    missing.includes(player.accountId);
  const others = checks.filter(
    ({ accountId, takenAt }) =>
      accountId !== player.accountId && takenAt > player.syncedAt,
  );
  const lastSeen = Math.max(
    ...others
      .filter((check) => !isMissing(check))
      .map(({ takenAt }) => takenAt),
  );
  const since = others.filter(({ takenAt }) => takenAt > lastSeen);
  const times = since.map(({ takenAt }) => takenAt);
  return (
    new Set(since.map(({ accountId }) => accountId)).size >= NEEDED_MEMBERS &&
    Math.max(...times) - Math.min(...times) >= NEEDED_TIME
  );
};
