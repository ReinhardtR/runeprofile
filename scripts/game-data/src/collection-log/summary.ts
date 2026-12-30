import { type LogChanges, type PageChange, isReordered } from "./changes.ts";

const count = (sign: string, items: ReadonlyArray<number>) =>
  items.length > 0
    ? [`${sign}${items.length} item${items.length > 1 ? "s" : ""}`]
    : [];

const updatedPage = (change: PageChange) => {
  const details = [
    ...count("+", change.added),
    ...count("-", change.removed),
    ...(isReordered(change) ? ["reordered"] : []),
  ];
  return `- **${change.page.name}** in tab *${change.tab}* (${details.join(", ")})`;
};

const section = (
  title: string,
  lines: ReadonlyArray<string>,
  note?: string,
): ReadonlyArray<string> =>
  lines.length === 0
    ? []
    : [
        `### ${title} (${lines.length})\n`,
        ...lines,
        "",
        ...(note ? [`> **Note:** ${note}\n`] : []),
      ];

export const summarizeLog = (changes: LogChanges): string => {
  const reorderedOnly = changes.reorderedTabs.filter(
    (tab) => !changes.pages.some((change) => change.tab === tab),
  );
  return [
    "## Collection Log Update Summary\n",
    ...section(
      "New Pages",
      changes.pages
        .filter(({ isNew }) => isNew)
        .map(
          ({ tab, page }) =>
            `- **${page.name}** in tab *${tab}* (${page.items.length} items)`,
        ),
      "New pages need manual additions for `hiscore` and `aliases` properties.",
    ),
    ...section(
      "Updated Pages",
      changes.pages.filter(({ isNew }) => !isNew).map(updatedPage),
    ),
    ...section(
      "Removed Pages",
      changes.removedPages.map(
        ({ tab, name }) => `- **${name}** in tab *${tab}*`,
      ),
      "These pages are gone from the cache and have been deleted. Their items remain in `COLLECTION_LOG_ITEMS` in case they are shared with other pages — remove any now-orphaned entries manually.",
    ),
    ...section(
      "Reordered Pages",
      reorderedOnly.map((tab) => `- Pages reordered in tab *${tab}*`),
    ),
    ...section(
      "New Items",
      changes.newItems.map(({ id, name }) => `- \`${id}\`: ${name}`),
    ),
    ...section(
      "Item Name Changes",
      changes.renamedItems.map(
        ({ id, oldName, newName }) =>
          `- \`${id}\`: ~~${oldName}~~ → ${newName}`,
      ),
    ),
  ].join("\n");
};

const block = (title: string, lines: ReadonlyArray<string>) =>
  lines.length === 0 ? [] : [`\n=== ${title} ===\n`, ...lines];

/** The same changes, to copy into the file by hand. */
export const copyPasteLog = (changes: LogChanges): ReadonlyArray<string> => [
  ...block(
    "COPY-PASTE PAGE OBJECTS",
    changes.pages.flatMap(({ tab, page, isNew }) => [
      `// ${isNew ? "NEW" : "UPDATED"} page in tab: ${tab}`,
      `${JSON.stringify(page, null, 2)},`,
      "",
    ]),
  ),
  ...block(
    "REMOVED PAGES",
    changes.removedPages.length === 0
      ? []
      : [
          "// Re-run with --write to delete these stale pages, or",
          "// remove them manually from COLLECTION_LOG_TABS:",
          ...changes.removedPages.map(
            ({ tab, name }) => `//   - ${name} (tab: ${tab})`,
          ),
          "",
        ],
  ),
  ...block(
    "PAGES OUT OF ORDER",
    changes.reorderedTabs.length === 0
      ? []
      : [
          "// Re-run with --write to reorder pages to match the cache, or",
          "// fix the page order manually in these tabs:",
          ...changes.reorderedTabs.map(
            (tab) => `//   - ${tab}: ${changes.pageOrder.get(tab)?.join(", ")}`,
          ),
          "",
        ],
  ),
  ...block("COLLECTION_LOG_ITEMS UPDATES", [
    ...(changes.newItems.length === 0
      ? []
      : [
          "// NEW ITEMS - Add these to COLLECTION_LOG_ITEMS:",
          ...changes.newItems.map(({ id, name }) => `  ${id}: "${name}",`),
          "",
        ]),
    ...(changes.renamedItems.length === 0
      ? []
      : [
          "// NAME CHANGES - Update these in COLLECTION_LOG_ITEMS:",
          ...changes.renamedItems.map(
            ({ id, oldName, newName }) =>
              `  ${id}: "${newName}", // was: "${oldName}"`,
          ),
          "",
        ]),
  ]),
];
