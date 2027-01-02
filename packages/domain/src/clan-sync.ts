import { Array, Schema } from "effect";

import { AccountId } from "./account.ts";
import {
  type RosterMember,
  type RosterTitles,
  nameKey,
} from "./clan-roster.ts";
import { CLAN_OWNER_RANK } from "./clan.ts";

const MAX_NAMES = 1000;
const GAME_NAME = /^[a-z\d _\-\u00a0]{1,12}$/i;

/** What the game calls someone who lost their name, and has to choose one. */
const hasNoName = ({ name }: RosterMember) => name.startsWith("#");

export const namedMembers = (members: ReadonlyArray<RosterMember>) =>
  members.filter((member) => !hasNoName(member));

/** What the game says about a clan. */
export interface Roster {
  readonly members: ReadonlyArray<RosterMember>;
  readonly titles: RosterTitles;
}

/** Whether this can be all members of a clan. */
export const isValidRoster = ({ members }: Roster) => {
  const named = namedMembers(members);
  const keys = named.map(({ name }) => nameKey(name));
  return (
    keys.length > 0 &&
    members.length <= MAX_NAMES &&
    new Set(keys).size === keys.length &&
    keys.every((key) => key !== "") &&
    named.every(({ name }) => GAME_NAME.test(name))
  );
};

/** What a profile says about its clan. Older plugins leave some of it out. */
export const ClanFields = Schema.Struct({
  clanName: Schema.String,
  rank: Schema.NullOr(Schema.Finite),
  icon: Schema.NullOr(Schema.Finite),
  title: Schema.NullOr(Schema.String),
});
export type ClanFields = typeof ClanFields.Type;

interface Player {
  readonly accountId: AccountId;
  readonly username: string;
  /** The name that they have in the game, when someone else has it here. */
  readonly pendingUsername: string | null;
  /** When they last synced. Only compared, so in any form. */
  readonly syncedAt: string;
}

/** Someone whose profile says that they are in the clan. */
export interface RosterProfile extends Player {
  readonly clan: ClanFields;
  /** The day that they joined this clan, by their own game. */
  readonly joinedOn: string | null;
  /** After the list was taken. */
  readonly hasSyncedSince: boolean;
  /** Someone else has their `username` in the game now. */
  readonly isNameTaken: boolean;
}

/** Every name that a list can have them by. */
export const keysOf = ({
  username,
  pendingUsername,
}: Omit<Player, "accountId" | "syncedAt">) =>
  [pendingUsername, username].flatMap((name) =>
    name === null ? [] : [nameKey(name)],
  );

/** One profile that a list changed. */
export const ClanChange = Schema.Struct({
  accountId: AccountId,
  syncedAt: Schema.String,
  before: ClanFields,
  /** Null for who isn't in the clan anymore. */
  after: Schema.NullOr(ClanFields),
});
export interface ClanChange extends Schema.Schema.Type<typeof ClanChange> {}

/** Not when the one with their name can be someone else, who took it since. */
const isSurelyThem = (
  { username, pendingUsername, isNameTaken, joinedOn }: RosterProfile,
  member: RosterMember,
) =>
  nameKey(member.name) === nameKey(pendingUsername ?? username) &&
  (pendingUsername !== null || !isNameTaken) &&
  (joinedOn === null ||
    member.joinedOn === null ||
    joinedOn === member.joinedOn);

const isSame = Schema.toEquivalence(ClanFields);
const isSameOrNone = Schema.toEquivalence(Schema.NullOr(ClanFields));

const onlyOnes = <A>(all: ReadonlyArray<A>, keyOf: (one: A) => string | null) =>
  new Map(
    Object.entries(
      Array.groupBy(
        all.filter((one) => keyOf(one) !== null),
        (one) => String(keyOf(one)),
      ),
    ).flatMap(([key, [first, ...others]]) =>
      first !== undefined && others.length === 0 ? [[key, first] as const] : [],
    ),
  );

/**
 * What a list means for the profiles in the clan. It adds nobody: that is up to
 * their own plugin, as they can have turned sharing off.
 */
export const planSync = (
  roster: Roster,
  profiles: ReadonlyArray<RosterProfile>,
  /** Who claimed the clan. Only their own plugin says that they don't own it. */
  ownerId: AccountId | null,
) => {
  const byKey = new Map(
    roster.members.map((member) => [nameKey(member.name), member]),
  );
  const listed = profiles.map((profile) => ({
    profile,
    member: keysOf(profile)
      .flatMap((key) => byKey.get(key) ?? [])
      .at(0),
  }));
  const missing = listed.flatMap(({ profile, member }) =>
    member ? [] : [profile],
  );
  const found = new Set(listed.map(({ member }) => member));

  // Probably the same player with another name, when the day fits nobody else.
  const daysOfNames = onlyOnes(
    roster.members.filter((member) => !found.has(member)),
    ({ joinedOn }) => joinedOn,
  );
  const daysOfProfiles = onlyOnes(missing, ({ joinedOn }) => joinedOn);
  const isRenamed = ({ accountId, joinedOn }: RosterProfile) =>
    joinedOn !== null &&
    daysOfNames.has(joinedOn) &&
    daysOfProfiles.get(joinedOn)?.accountId === accountId;

  const canChange = ({ accountId, hasSyncedSince }: RosterProfile) =>
    !hasSyncedSince && accountId !== ownerId;

  const changeOf = (
    { accountId, syncedAt, clan }: RosterProfile,
    after: ClanFields | null,
  ): ClanChange => ({ accountId, syncedAt, before: clan, after });

  const newRanks = listed.flatMap(({ profile, member }) => {
    if (!member || !canChange(profile)) return [];
    if (!isSurelyThem(profile, member)) return [];
    const { rank } = member;
    const title = roster.titles[rank];
    // A list makes nobody the owner, as anyone can make one up. Without a title
    // they wouldn't show as a member.
    const isUnknown = !title?.title || rank === CLAN_OWNER_RANK;
    if (isUnknown) return [];
    const after = { ...profile.clan, rank, ...title };
    return isSame(profile.clan, after) ? [] : [changeOf(profile, after)];
  });
  const leavers = missing
    .filter((profile) => canChange(profile) && !isRenamed(profile))
    .map((profile) => changeOf(profile, null));

  return {
    changes: [...leavers, ...newRanks],
    renamed: missing.filter(isRenamed).map(({ accountId }) => accountId),
    /** Who can have another name on the list, of those that it can change. */
    missing: missing.filter(canChange),
  };
};

export const leaversIn = (changes: ReadonlyArray<ClanChange>) =>
  changes.filter(({ after }) => after === null);

const MANY_LEAVERS = 10;
const LARGE_SHARE = 0.2;

/** Whether so many would leave that someone has to look at it first. */
export const isDrastic = (
  changes: ReadonlyArray<ClanChange>,
  profiles: number,
) => {
  const { length } = leaversIn(changes);
  return length > MANY_LEAVERS && length > profiles * LARGE_SHARE;
};

/**
 * What to give back: nothing to who synced since, or has a clan again. The clan
 * can have a new name since, and another one its old name.
 */
export const planUndo = (
  clanName: string,
  changes: ReadonlyArray<ClanChange>,
  now: ReadonlyArray<{
    readonly accountId: AccountId;
    readonly syncedAt: string;
    readonly clan: ClanFields | null;
  }>,
) => {
  const byId = new Map(now.map((player) => [player.accountId, player]));
  return changes.flatMap(({ accountId, syncedAt, before, after }) => {
    const player = byId.get(accountId);
    return player?.syncedAt === syncedAt && isSameOrNone(player.clan, after)
      ? [{ accountId, clan: { ...before, clanName } }]
      : [];
  });
};

/** Whether someone is on a list, by one of their names. */
export const isOnRoster = (
  { members }: Roster,
  player: Pick<Player, "username" | "pendingUsername">,
) => {
  const keys = new Set(keysOf(player));
  return members.some(({ name }) => keys.has(nameKey(name)));
};
