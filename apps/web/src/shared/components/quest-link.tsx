import { getQuestById } from "@runeprofile/runescape";

import { WikiLink } from "~/shared/components/wiki-link";

/** A quest's name, linked to its wiki page. */
export function QuestLink({ questId }: { questId: number }) {
  const quest = getQuestById(questId);
  if (!quest) return <span className="text-secondary-foreground">Unknown</span>;
  return <WikiLink name={quest.name} />;
}
