import type { FakeSign } from "@runeprofile/runescape/bans";
import { QUESTS, QuestState } from "@runeprofile/runescape/quests";
import { getLevelXpThreshold } from "@runeprofile/runescape/xp";

import type { ProgressReport } from "./progress.ts";

const MIN_SKILLS_SET_TO_99 = 10;
const XP_AT_99 = getLevelXpThreshold(99);

const questIdOf = (name: (typeof QUESTS)[number]["name"]) =>
  QUESTS.find((quest) => quest.name === name)?.id ?? -1;
const DESERT_TREASURE = questIdOf("Desert Treasure I");
/** Desert Treasure can't be started without it. */
const TEMPLE_OF_IKOV = questIdOf("Temple of Ikov");

/** What nobody in the real game can have, but players of private servers do. */
export const fakeSignOf = ({
  skills,
  quests,
}: Pick<ProgressReport, "skills" | "quests">): FakeSign | null => {
  const setTo99 = Object.values(skills).filter((xp) => xp === XP_AT_99);
  if (setTo99.length >= MIN_SKILLS_SET_TO_99) return "skills_set_to_99";

  const ikov = quests[TEMPLE_OF_IKOV];
  return quests[DESERT_TREASURE] === QuestState.FINISHED &&
    ikov !== undefined &&
    ikov !== QuestState.FINISHED
    ? "impossible_quests"
    : null;
};
