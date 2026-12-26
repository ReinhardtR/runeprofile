import {
  QUESTS,
  QuestState,
  QuestType,
  getQuestStateFromIndex,
} from "@runeprofile/runescape";

import { Profile } from "~/core/api";
import { ScrollArea } from "~/shared/components/osrs";
import { cn } from "~/shared/utils";

const SECTIONS = [
  { type: QuestType.FREE, label: "Free Quests" },
  { type: QuestType.MEMBERS, label: "Members' Quests" },
  { type: QuestType.MINI, label: "Miniquests" },
];

const STATE_CLASS: Record<QuestState, string> = {
  [QuestState.NOT_STARTED]: "text-osrs-red",
  [QuestState.IN_PROGRESS]: "text-osrs-yellow",
  [QuestState.FINISHED]: "text-osrs-green",
};

export function QuestList({ data }: { data: Profile["quests"] }) {
  const stateById = new Map(data.map((quest) => [quest.id, quest.state]));
  const quests = QUESTS.map((quest) => ({
    ...quest,
    state: getQuestStateFromIndex(stateById.get(quest.id)),
  }));

  const completed = quests.filter((q) => q.state === QuestState.FINISHED);
  const points = completed.reduce((sum, quest) => sum + quest.points, 0);

  return (
    <div className="flex h-full flex-col p-2">
      <div
        className={cn(
          "flex justify-between text-xl",
          completed.length === quests.length
            ? "text-osrs-green"
            : "text-osrs-orange",
        )}
      >
        <span>Quest Points: {points}</span>
        <span>
          {completed.length}/{quests.length}
        </span>
      </div>
      <ScrollArea
        className="min-h-0 rounded-xs border-2 border-osrs-dark-border"
        contentClassName="flex flex-col gap-y-4 p-1.5"
      >
        {SECTIONS.map(({ type, label }) => (
          <section key={type}>
            <h3 className="pb-2 text-[21px] font-bold leading-4 text-osrs-orange">
              {label}
            </h3>
            <ul className="flex flex-col gap-y-[7px]">
              {quests
                .filter((quest) => quest.type === type)
                .map((quest) => (
                  <li
                    key={quest.id}
                    className={cn(
                      "text-lg leading-4",
                      STATE_CLASS[quest.state],
                    )}
                  >
                    {quest.name}
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </ScrollArea>
    </div>
  );
}
