import { getQuestById } from "@runeprofile/runescape";

import { wikiUrl } from "~/shared/utils";

/** A quest's name, linked to its wiki page. */
export function QuestLink({ questId }: { questId: number }) {
  const quest = getQuestById(questId);
  if (!quest) return <span className="text-secondary-foreground">Unknown</span>;

  return (
    <a
      href={wikiUrl(quest.name)}
      target="_blank"
      rel="noreferrer"
      className="text-secondary-foreground hover:underline"
    >
      {quest.name}
    </a>
  );
}
