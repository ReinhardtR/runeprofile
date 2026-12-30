import {
  type Quest,
  QuestDifficulty,
  QuestType,
} from "@runeprofile/runescape/quests";

const DIFFICULTY_NAMES: Readonly<Record<QuestDifficulty, string>> = {
  [QuestDifficulty.NOVICE]: "NOVICE",
  [QuestDifficulty.INTERMEDIATE]: "INTERMEDIATE",
  [QuestDifficulty.EXPERIENCED]: "EXPERIENCED",
  [QuestDifficulty.MASTER]: "MASTER",
  [QuestDifficulty.GRANDMASTER]: "GRANDMASTER",
  [QuestDifficulty.SPECIAL]: "SPECIAL",
};

const TYPE_NAMES: Readonly<Record<QuestType, string>> = {
  [QuestType.FREE]: "FREE",
  [QuestType.MEMBERS]: "MEMBERS",
  [QuestType.MINI]: "MINI",
};

const typeText = (type: QuestType) =>
  type === QuestType.MINI ? "miniquest" : TYPE_NAMES[type].toLowerCase();

const describeChange = (before: Quest, after: Quest) =>
  [
    before.name !== after.name && `name: "${before.name}" → "${after.name}"`,
    before.points !== after.points &&
      `points: ${before.points} → ${after.points}`,
    before.type !== after.type &&
      `type: ${typeText(before.type)} → ${typeText(after.type)}`,
    before.difficulty !== after.difficulty &&
      `difficulty: ${DIFFICULTY_NAMES[before.difficulty]} → ${DIFFICULTY_NAMES[after.difficulty]}`,
  ].filter((part) => part !== false);

export const compareQuests = (
  ours: ReadonlyArray<Quest>,
  cached: ReadonlyArray<Quest>,
) => {
  const before = new Map(ours.map((quest) => [quest.id, quest]));
  const after = new Set(cached.map(({ id }) => id));
  return {
    added: cached.filter(({ id }) => !before.has(id)),
    changed: cached.flatMap((quest) => {
      const existing = before.get(quest.id);
      const changes = existing ? describeChange(existing, quest) : [];
      return changes.length > 0 ? [{ quest, changes }] : [];
    }),
    removed: ours.filter(({ id }) => !after.has(id)),
  };
};

export type QuestChanges = ReturnType<typeof compareQuests>;

export const hasChanges = ({ added, changed, removed }: QuestChanges) =>
  added.length + changed.length + removed.length > 0;

const section = (
  title: string,
  lines: ReadonlyArray<string>,
  note: ReadonlyArray<string> = [],
) =>
  lines.length === 0
    ? []
    : [`### ${title} (${lines.length})\n`, ...note, ...lines, ""];

export const summarizeQuests = (changes: QuestChanges): string =>
  [
    "## Quests Update Summary\n",
    ...section(
      "New Quests",
      changes.added.map(
        ({ id, name, points, difficulty, type }) =>
          `- \`${id}\` **${name}** — ${points} qp, ${DIFFICULTY_NAMES[difficulty]}, ${typeText(type)}`,
      ),
    ),
    ...section(
      "Changed Quests",
      changes.changed.map(
        ({ quest, changes }) =>
          `- \`${quest.id}\` **${quest.name}**: ${changes.join(", ")}`,
      ),
    ),
    ...section(
      "Removed Quests",
      changes.removed.map(({ id, name }) => `- \`${id}\` **${name}**`),
      [
        "> These exist in RuneProfile but not in the game cache's quest table; they are removed from the registry on `--write`.\n",
      ],
    ),
  ].join("\n");

/** The game's quest list ignores these when it sorts by name. */
const LEADING_ARTICLE = /^(?:The|An?)\s+/;
const sortName = ({ name }: Quest) => name.replace(LEADING_ARTICLE, "");

const renderQuest = (quest: Quest) =>
  `  { id: ${quest.id}, name: ${JSON.stringify(quest.name)}, points: ${quest.points}, difficulty: QuestDifficulty.${DIFFICULTY_NAMES[quest.difficulty]}, type: QuestType.${TYPE_NAMES[quest.type]} },`;

const START = "export const QUESTS = [";
const END = "] as const satisfies Quest[];";

/** Nothing when the list isn't in the text. */
export const rewriteQuests = (
  source: string,
  quests: ReadonlyArray<Quest>,
): string | undefined => {
  const start = source.indexOf(START);
  const end = source.indexOf(END);
  if (start === -1 || end === -1) return undefined;
  const body = [QuestType.FREE, QuestType.MEMBERS, QuestType.MINI].flatMap(
    (type) => [
      `  // ${TYPE_NAMES[type]} quests`,
      ...quests
        .filter((quest) => quest.type === type)
        .sort((a, b) => sortName(a).localeCompare(sortName(b)))
        .map(renderQuest),
    ],
  );
  return `${source.slice(0, start)}${START}\n${body.join("\n")}\n${source.slice(end)}`;
};
