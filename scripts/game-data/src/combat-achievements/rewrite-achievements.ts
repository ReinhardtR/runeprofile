import type { CachedAchievements, CachedTask } from "./cached-achievements.ts";

const singleQuote = (text: string) =>
  `'${text.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;

/** The quotes prettier would choose. */
const quote = (text: string) =>
  text.includes("'") && !text.includes('"') ? `"${text}"` : singleQuote(text);

/** The lines prettier would break an array of numbers into. */
const wrap = (numbers: ReadonlyArray<number>) => {
  const lines: Array<string> = [];
  let line = " ";
  for (const number of numbers) {
    const next = ` ${number},`;
    if (line.length + next.length > 80) {
      lines.push(line);
      line = " ";
    }
    line += next;
  }
  return [...lines, line].join("\n");
};

const renderTask = (task: CachedTask) => {
  const fields = [
    `index: ${task.index}`,
    `tierId: ${task.tierId}`,
    `name: ${singleQuote(task.name)}`,
    `description: ${singleQuote(task.description)}`,
    `type: ${singleQuote(task.type)}`,
    `monster: ${singleQuote(task.monster)}`,
    ...(task.gimExemptMaxGroupSize === undefined
      ? []
      : [`gimExemptMaxGroupSize: ${task.gimExemptMaxGroupSize}`]),
  ];
  return `  { ${fields.join(", ")} },`;
};

/** Replaces the generated lists. Gives the name of one that isn't there. */
export const rewriteAchievements = (
  source: string,
  { tasks, bosses, varps }: CachedAchievements,
): { readonly text: string } | { readonly missing: string } => {
  const lists = [
    ["COMBAT_ACHIEVEMENT_VARPS", wrap(varps)],
    [
      "COMBAT_ACHIEVEMENT_BOSSES",
      bosses.map((name) => `  ${quote(name)},`).join("\n"),
    ],
    [
      "COMBAT_ACHIEVEMENT_TASKS: CombatAchievementTask[]",
      tasks.map(renderTask).join("\n"),
    ],
  ] as const;

  let text = source;
  for (const [name, body] of lists) {
    const opening = `export const ${name} = [`;
    const closing = "\n] as const;";
    const start = text.indexOf(opening);
    const end = text.indexOf(closing, start);
    if (start === -1 || end === -1) return { missing: name };
    text = `${text.slice(0, start)}${opening}\n${body}${text.slice(end)}`;
  }
  return { text };
};
