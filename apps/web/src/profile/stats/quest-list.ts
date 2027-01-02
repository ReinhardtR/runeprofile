import type { Html } from "effect/ui/html";

import type { Profile } from "@runeprofile/contract/site/profiles";
import {
  QUESTS,
  QuestState,
  QuestType,
  getQuestStateFromIndex,
} from "@runeprofile/runescape";

import { ScrollArea } from "../../components/scroll-area.ts";

const SECTIONS = [
  { type: QuestType.FREE, label: "Free Quests" },
  { type: QuestType.MEMBERS, label: "Members' Quests" },
  { type: QuestType.MINI, label: "Miniquests" },
];

const COLORS: Record<QuestState, string> = {
  [QuestState.NOT_STARTED]: "text-osrs-red",
  [QuestState.IN_PROGRESS]: "text-osrs-yellow",
  [QuestState.FINISHED]: "text-osrs-green",
};

const toQuests = (progress: Profile["quests"]) => {
  const states = new Map(progress.map((quest) => [quest.id, quest.state]));
  return QUESTS.map((quest) => ({
    ...quest,
    state: getQuestStateFromIndex(states.get(quest.id)),
  }));
};

export const QuestList = <M>(h: Html.H<M>, progress: Profile["quests"]) => {
  const quests = toQuests(progress);
  const finished = quests.filter((q) => q.state === QuestState.FINISHED);
  const points = finished.reduce((sum, quest) => sum + quest.points, 0);
  const isDone = finished.length === quests.length;

  return h.div.class("flex h-full flex-col p-2").children(
    h.div
      .class(
        "flex justify-between text-game-lg",
        isDone ? "text-osrs-green" : "text-osrs-orange",
      )
      .children(
        h.span(`Quest Points: ${points}`),
        h.span(`${finished.length}/${quests.length}`),
      ),
    ScrollArea(h, {
      label: "Quests",
      class: "min-h-0 rounded-tag border-2 border-osrs-groove",
      contentClass: "flex flex-col gap-y-4 p-1.5",
      children: SECTIONS.map(({ type, label }) =>
        h.section
          .key(label)
          .children(
            h.h3
              .class("pb-2 text-[21px] font-bold leading-4 text-osrs-orange")
              .children(label),
            h.ul
              .class("flex flex-col gap-y-[7px]")
              .children(
                quests
                  .filter((quest) => quest.type === type)
                  .map((quest) =>
                    h.li
                      .key(`${quest.id}`)
                      .class("text-game leading-4", COLORS[quest.state])
                      .children(quest.name),
                  ),
              ),
          ),
      ),
    }),
  );
};
