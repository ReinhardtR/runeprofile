import { AccountTypes } from "./account-types.ts";
import { FAKE_SIGNS, type FakeSign } from "./bans.ts";
import { QUESTS, QuestState } from "./quests.ts";
import { SKILLS } from "./skills.ts";
import { getLevelFromXP, getLevelXpThreshold } from "./xp.ts";

const XP_AT_99 = getLevelXpThreshold(99);
const HOUR_MS = 3_600_000;
const SKILLS_SHOWN = 5;

export type FakeProfile = {
  sign: FakeSign;
  accountType: number;
  clan?: { readonly name: string | null } | undefined;
  skills: Readonly<Record<string, number>>;
  quests: Readonly<Record<number, number>>;
  items: Readonly<Record<number, number>>;
  /** Null when they don't know the name. */
  hiscores: {
    readonly skills: ReadonlyArray<{ name: string; xp: number }>;
  } | null;
  /** Of the profile that already has this name. Undefined if we couldn't look. */
  sameNameUpdatedAt: Date | null | undefined;
};

const count = (amount: number, what: string) =>
  `${amount.toLocaleString("en")} ${what}${amount === 1 ? "" : "s"}`;

const ago = (time: Date, now: Date) => {
  const hours = Math.floor((now.getTime() - time.getTime()) / HOUR_MS);
  if (hours < 1) return "less than an hour ago";
  return `${hours < 48 ? count(hours, "hour") : count(Math.floor(hours / 24), "day")} ago`;
};

/** What tells a real player from a fake one, to show to an admin. */
export function describeFakeProfile(
  profile: FakeProfile,
  now: Date,
): Record<string, string> {
  const { sign, skills, quests, items, hiscores, sameNameUpdatedAt } = profile;
  const official = new Map(
    hiscores?.skills.map(({ name, xp }) => [name.toLowerCase(), xp]),
  );
  // Not the names that were sent, which can be anything.
  const levels = SKILLS.map((name) => {
    const xp = skills[name] ?? 0;
    const officialXp = Math.max(0, official.get(name.toLowerCase()) ?? 0);
    return {
      name,
      xp,
      officialXp,
      level: getLevelFromXP(xp),
      officialLevel: getLevelFromXP(officialXp),
    };
  });
  const totalOf = (key: "xp" | "officialXp" | "level" | "officialLevel") =>
    levels.reduce((sum, skill) => sum + skill[key], 0);
  const compared = (synced: number, known: number, isAtLeast: boolean) => {
    const official = `${isAtLeast ? "at least " : ""}${known.toLocaleString("en")}`;
    return `${synced.toLocaleString("en")}${hiscores ? ` (hiscores ${official})` : ""}`;
  };
  // The hiscores don't say what someone has in a skill they aren't ranked in.
  const hasUnranked = levels.some(({ officialXp }) => officialXp === 0);
  const overallXp = Math.max(0, official.get("overall") ?? 0);

  const setTo99 = Object.values(skills).filter((xp) => xp === XP_AT_99);
  const furthestOff = levels
    .filter(
      ({ officialXp, level, officialLevel }) =>
        officialXp > 0 && level !== officialLevel,
    )
    .sort(
      (a, b) =>
        Math.abs(b.level - b.officialLevel) -
        Math.abs(a.level - a.officialLevel),
    )
    .slice(0, SKILLS_SHOWN)
    .map(
      ({ name, level, officialLevel }) =>
        `${name} ${level} (hiscores ${officialLevel})`,
    );
  const questsDone = QUESTS.filter(
    ({ id }) => quests[id] === QuestState.FINISHED,
  ).length;
  const itemsLogged = Object.values(items).filter((amount) => amount > 0);

  return {
    Sign: FAKE_SIGNS[sign],
    "Set to exactly 99": count(setTo99.length, "skill"),
    "Account type":
      AccountTypes.find(({ id }) => id === profile.accountType)?.name ??
      "Unknown",
    "Total level": compared(
      totalOf("level"),
      totalOf("officialLevel"),
      hasUnranked,
    ),
    "Total XP": compared(
      totalOf("xp"),
      overallXp || totalOf("officialXp"),
      hasUnranked && overallXp === 0,
    ),
    Hiscores: hiscores ? "Known, with other XP" : "Unknown name",
    ...(hiscores &&
      furthestOff.length > 0 && { "Furthest off": furthestOff.join("\n") }),
    Quests: `${questsDone} of ${QUESTS.length} done`,
    "Collection log": count(itemsLogged.length, "item"),
    Clan: profile.clan?.name?.trim() || "None",
    "Profile with this name":
      sameNameUpdatedAt === undefined
        ? "Couldn't be looked up"
        : sameNameUpdatedAt
          ? `Yes, of another account, last updated ${ago(sameNameUpdatedAt, now)}`
          : "No",
  };
}
