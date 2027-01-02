import { Array, Order, Schema } from "effect";

import { AccountId } from "./account.ts";
import { type RosterMember, nameKey } from "./clan-roster.ts";
import type { RosterProfile } from "./clan-sync.ts";
import { judgeEntry } from "./hiscore-checks.ts";
import type { HiscoreEntry } from "./hiscores.ts";
import type { Progress } from "./progress.ts";

/** What the hiscores said so far about who isn't on a list. */
export const NameSearch = Schema.Struct({
  /** In milliseconds. */
  startedAt: Schema.Finite,
  /** They still have their name, or there is no way to tell who they are now. */
  left: Schema.Array(AccountId),
  /** They lost it, and can be on the list with another one. */
  lost: Schema.Array(AccountId),
  /** The keys of names on the list that are none of them. */
  others: Schema.Array(Schema.String),
  /** The keys of names that weren't there, once for each time. */
  misses: Schema.Array(Schema.String),
  /** Who was found, by the names they had with us. */
  renamed: Schema.Array(
    Schema.Struct({ before: Schema.String, now: Schema.String }),
  ),
});
export type NameSearch = typeof NameSearch.Type;

const MAX_AGE = 6 * 60 * 60_000;

/**
 * What a new list doesn't have to look up again. Not for long, as the hiscores
 * can be behind on who changed their name.
 */
export const searchFrom = (
  last: NameSearch | undefined,
  now: number,
): NameSearch =>
  last && now - last.startedAt < MAX_AGE
    ? last
    : {
        startedAt: now,
        left: [],
        lost: [],
        others: [],
        misses: [],
        renamed: last?.renamed ?? [],
      };

/** The hiscores are wrong about that at times. */
const MAX_MISSES = 3;

/** Less is often the same for two players, as quests give it. */
const MIN_XP = 50_000;
const MAX_XP = 200_000_000;
const MIN_SAME_SKILLS = 5;

const tellingSkills = (saved: Progress["skills"]) =>
  saved.filter(({ xp }) => xp >= MIN_XP && xp < MAX_XP);

/** Whether someone has enough XP to know them by. */
export const canBeKnown = (saved: Progress["skills"]) =>
  tellingSkills(saved).length >= MIN_SAME_SKILLS;

/**
 * Whether these can only be numbers of the same player. Nobody has exactly the
 * XP of someone else in many skills, and who plays on only trains a few.
 */
export const isSamePlayer = (
  hiscores: HiscoreEntry,
  saved: Progress["skills"],
) => {
  if (judgeEntry(hiscores, saved, Infinity).result !== "theirs") return false;
  const now = new Map(hiscores.skills.map(({ name, xp }) => [name, xp]));
  const telling = tellingSkills(saved);
  const same = telling.filter(({ name, xp }) => now.get(name) === xp).length;
  return same >= MIN_SAME_SKILLS && same >= telling.length / 2;
};

/** Whether their name is gone, or has XP that can't be theirs. */
export const hasLostName = (
  hiscores: HiscoreEntry | null,
  saved: Progress["skills"],
  /** How old our numbers are. */
  hours: number,
) =>
  hiscores === null || judgeEntry(hiscores, saved, hours).result !== "theirs";

/** Who waits for a name themselves is up to their next sync. */
const canSearch = ({ pendingUsername }: RosterProfile) =>
  pendingUsername === null;

const canBe = (profile: RosterProfile, { joinedOn }: RosterMember) =>
  joinedOn === null ||
  (profile.joinedOn === null
    ? joinedOn <= profile.syncedAt.slice(0, 10)
    : joinedOn === profile.joinedOn);

/** Like their own plugin sends it. */
const spelled = (name: string) => name.replaceAll("\u00a0", " ");

/** The game has none that start or end with a gap, or have two in a row. */
const isRealName = (name: string) =>
  !/^[ _-]|[ _-]$|[ _-]{2}/.test(spelled(name));

const lettersOf = (name: string) => name.toLowerCase().replace(/[^a-z]/g, "");

type Question =
  /** Whether they still have their name. */
  | { readonly about: "profile"; readonly profile: RosterProfile }
  /** Whether it is the new name of one of these. */
  | {
      readonly about: "name";
      readonly name: string;
      readonly profiles: Array.NonEmptyReadonlyArray<RosterProfile>;
    };

/** What to ask the hiscores next, or null when there is nothing left. */
export const nextQuestion = (
  search: NameSearch,
  missing: ReadonlyArray<RosterProfile>,
  /** Who is on the list, and has no profile. */
  unknown: ReadonlyArray<RosterMember>,
): Question | null => {
  const left = new Set(search.left);
  const lost = new Set(search.lost);
  const searched = missing.filter(canSearch);
  const profile = searched.find(
    ({ accountId }) => !left.has(accountId) && !lost.has(accountId),
  );
  if (profile) return { about: "profile", profile };

  const others = new Set(search.others);
  const missesOf = (key: string) =>
    search.misses.filter((miss) => miss === key).length;
  const lostOnes = searched.filter(({ accountId }) => lost.has(accountId));
  const letters = new Set(lostOnes.map(({ username }) => lettersOf(username)));
  const names = unknown.flatMap((member) => {
    const profiles = lostOnes.filter((profile) => canBe(profile, member));
    const key = nameKey(member.name);
    return isRealName(member.name) &&
      !others.has(key) &&
      missesOf(key) < MAX_MISSES &&
      Array.isReadonlyArrayNonEmpty(profiles)
      ? [{ about: "name" as const, name: spelled(member.name), profiles }]
      : [];
  });
  const [first] = Array.sortBy(
    Order.mapInput(Order.Number, ({ name }: (typeof names)[number]) =>
      missesOf(nameKey(name)),
    ),
    // Many only change a space or a number.
    Order.mapInput(
      Order.Boolean,
      ({ name }: (typeof names)[number]) => !letters.has(lettersOf(name)),
    ),
  )(names);
  return first ?? null;
};
