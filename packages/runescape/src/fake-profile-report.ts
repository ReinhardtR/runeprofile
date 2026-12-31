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
  /** When the profile that already has this name last synced. */
  sameNameSyncedAt: Date | null;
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
  const { sign, skills, quests, items, hiscores, sameNameSyncedAt } = profile;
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
    levels.reduce((sum, skill) => sum + skill[key], 0).toLocaleString("en");
  const compared = (synced: string, known: string) =>
    hiscores ? `${synced} (hiscores ${known})` : synced;

  const setTo99 = levels.filter(({ xp }) => xp === XP_AT_99).length;
  const furthestOff = levels
    .filter(({ level, officialLevel }) => level !== officialLevel)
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
    "Set to exactly 99": `${setTo99} of ${SKILLS.length} skills`,
    "Account type":
      AccountTypes.find(({ id }) => id === profile.accountType)?.name ??
      "Unknown",
    "Total level": compared(totalOf("level"), totalOf("officialLevel")),
    "Total XP": compared(totalOf("xp"), totalOf("officialXp")),
    Hiscores: hiscores ? "Known, with other XP" : "Unknown name",
    ...(hiscores &&
      furthestOff.length > 0 && { "Furthest off": furthestOff.join("\n") }),
    Quests: `${questsDone} of ${QUESTS.length} done`,
    "Collection log": count(itemsLogged.length, "item"),
    Clan: profile.clan?.name || "None",
    "Profile with this name": sameNameSyncedAt
      ? `Yes, on another account that synced ${ago(sameNameSyncedAt, now)}`
      : "No",
  };
}
