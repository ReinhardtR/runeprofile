import type {
  CollectionLogPage,
  CollectionLogTab,
} from "@runeprofile/runescape/collection-log";

import { difference, isSameList } from "../platform/diff.ts";
import type { CachedTab } from "./cached-log.ts";

export interface PageChange {
  readonly tab: string;
  readonly page: CollectionLogPage;
  readonly isNew: boolean;
  readonly added: ReadonlyArray<number>;
  readonly removed: ReadonlyArray<number>;
}

export interface NameChange {
  readonly id: number;
  readonly oldName: string;
  readonly newName: string;
}

export interface LogChanges {
  readonly pages: ReadonlyArray<PageChange>;
  readonly removedPages: ReadonlyArray<{
    readonly tab: string;
    readonly name: string;
  }>;
  readonly reorderedTabs: ReadonlyArray<string>;
  /** The game's page order, by tab. */
  readonly pageOrder: ReadonlyMap<string, ReadonlyArray<string>>;
  readonly newItems: ReadonlyArray<{
    readonly id: number;
    readonly name: string;
  }>;
  readonly renamedItems: ReadonlyArray<NameChange>;
  readonly notices: ReadonlyArray<string>;
}

export const isReordered = ({ isNew, added, removed }: PageChange) =>
  !isNew && added.length === 0 && removed.length === 0;

const describe = (change: PageChange) =>
  [
    change.added.length > 0 && `added: ${change.added.join(", ")}`,
    change.removed.length > 0 && `removed: ${change.removed.join(", ")}`,
    isReordered(change) && "reordered",
  ]
    .filter((part) => part !== false)
    .join("; ");

export const compareLog = (
  ourTabs: ReadonlyArray<CollectionLogTab>,
  ourItems: Readonly<Record<number, string>>,
  cached: ReadonlyArray<CachedTab>,
): LogChanges => {
  const pages: Array<PageChange> = [];
  const removedPages: Array<LogChanges["removedPages"][number]> = [];
  const reorderedTabs: Array<string> = [];
  const notices: Array<string> = [];

  for (const tab of cached) {
    const ours = ourTabs.find(({ name }) => name === tab.name)?.pages ?? [];

    for (const page of tab.pages) {
      const items = page.items.map(({ id }) => id);
      const before = ours.find(({ name }) => name === page.name);
      if (!before) {
        notices.push(
          `New collection log page found: ${page.name} in tab ${tab.name}`,
        );
        pages.push({
          tab: tab.name,
          page: { name: page.name, items },
          isNew: true,
          added: items,
          removed: [],
        });
      } else if (!isSameList(before.items, items)) {
        const change = {
          tab: tab.name,
          page: { ...before, items },
          isNew: false,
          ...difference(before.items, items),
        };
        notices.push(
          `Collection log page changed: ${page.name} (ID: ${page.id}) in tab ${tab.name} (ID: ${tab.id}) [${describe(change)}]`,
        );
        pages.push(change);
      }
    }

    const names = tab.pages.map(({ name }) => name);
    const ourNames = ours.map(({ name }) => name);
    for (const name of difference(ourNames, names).removed) {
      notices.push(`Collection log page removed: ${name} in tab ${tab.name}`);
      removedPages.push({ tab: tab.name, name });
    }
    const inBoth = {
      ours: ourNames.filter((name) => names.includes(name)),
      cached: names.filter((name) => ourNames.includes(name)),
    };
    if (!isSameList(inBoth.ours, inBoth.cached)) {
      notices.push(`Collection log page order changed in tab ${tab.name}`);
      reorderedTabs.push(tab.name);
    }
  }

  const names = new Map(
    cached
      .flatMap((tab) => tab.pages)
      .flatMap((page) => page.items)
      .flatMap(({ id, name }) => (name ? [[id, name] as const] : [])),
  );
  const items = [...names].sort(([a], [b]) => a - b);
  return {
    pages,
    removedPages,
    reorderedTabs,
    pageOrder: new Map(
      cached.map((tab) => [tab.name, tab.pages.map(({ name }) => name)]),
    ),
    newItems: items.flatMap(([id, name]) =>
      ourItems[id] ? [] : [{ id, name }],
    ),
    renamedItems: items.flatMap(([id, newName]) => {
      const oldName = ourItems[id];
      return oldName && oldName !== newName ? [{ id, oldName, newName }] : [];
    }),
    notices,
  };
};

export const hasChanges = (changes: LogChanges) =>
  changes.pages.length > 0 ||
  changes.reorderedTabs.length > 0 ||
  changes.removedPages.length > 0 ||
  changes.newItems.length > 0 ||
  changes.renamedItems.length > 0;
