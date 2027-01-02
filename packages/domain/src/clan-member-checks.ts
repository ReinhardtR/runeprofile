import type { AccountId } from "./account.ts";

/** What the game of one member said about who is in the clan. */
export interface MemberCheck {
  readonly accountId: AccountId;
  /** In milliseconds, like every time here. */
  readonly takenAt: number;
  /** Who says to be in the clan, and wasn't on the list. */
  readonly missing: ReadonlySet<AccountId>;
}

export const NEEDED_MEMBERS = 3;
/** So that the others have a day to say that someone is still there. */
const NEEDED_TIME = 24 * 60 * 60 * 1000;

/**
 * Whether members agree that someone left: different ones, for a day, and nobody
 * saw them in the clan since. Anyone can make up a list, so one is never enough.
 * One of their own says that they are still there, like a sync.
 */
export const hasLeft = (
  player: { readonly accountId: AccountId; readonly syncedAt: number },
  checks: ReadonlyArray<MemberCheck>,
) => {
  const isMissing = ({ accountId, missing }: MemberCheck) =>
    accountId !== player.accountId && missing.has(player.accountId);
  const later = checks.filter(({ takenAt }) => takenAt > player.syncedAt);
  const lastSeen = Math.max(
    ...later.filter((check) => !isMissing(check)).map(({ takenAt }) => takenAt),
  );
  const since = later.filter(({ takenAt }) => takenAt > lastSeen);
  const times = since.map(({ takenAt }) => takenAt);
  return (
    new Set(since.map(({ accountId }) => accountId)).size >= NEEDED_MEMBERS &&
    Math.max(...times) - Math.min(...times) >= NEEDED_TIME
  );
};
