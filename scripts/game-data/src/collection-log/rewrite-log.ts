import {
  type ArrayLiteralExpression,
  type Expression,
  type ObjectLiteralExpression,
  Project,
  SyntaxKind,
} from "ts-morph";

import type { LogChanges } from "./changes.ts";

const quote = (text: string) => `"${text.replace(/"/g, '\\"')}"`;

const initializerOf = (object: ObjectLiteralExpression, property: string) =>
  object
    .getProperty(property)
    ?.asKind(SyntaxKind.PropertyAssignment)
    ?.getInitializer();

const nameOf = (element: Expression): string | undefined => {
  const object = element.asKind(SyntaxKind.ObjectLiteralExpression);
  return object && initializerOf(object, "name")?.getText();
};

const findNamed = (list: ArrayLiteralExpression, name: string) =>
  list
    .getElements()
    .find((element) => nameOf(element) === `"${name}"`)
    ?.asKind(SyntaxKind.ObjectLiteralExpression);

const reorder = (
  pages: ArrayLiteralExpression,
  order: ReadonlyArray<string>,
) => {
  const elements = pages.getElements().map((element) => ({
    name: nameOf(element)?.replace(/^"|"$/g, ""),
    text: element.getText(),
  }));
  const place = (name: string | undefined) => {
    const index = name ? order.indexOf(name) : -1;
    return index === -1 ? order.length : index;
  };
  const sorted = elements.toSorted((a, b) => place(a.name) - place(b.name));
  if (sorted.every((element, i) => element === elements[i])) return;
  for (let i = elements.length - 1; i >= 0; i--) pages.removeElement(i);
  pages.addElements(sorted.map(({ text }) => text));
};

/**
 * Applies the changes to the text of `collection-log.ts`, and keeps what is
 * written by hand there. The result still has to be formatted.
 */
export const rewriteLog = (source: string, changes: LogChanges) => {
  const file = new Project({ useInMemoryFileSystem: true }).createSourceFile(
    "collection-log.ts",
    source,
  );
  const warnings: Array<string> = [];

  const items = file
    .getVariableDeclarationOrThrow("COLLECTION_LOG_ITEMS")
    .getInitializerIfKindOrThrow(SyntaxKind.ObjectLiteralExpression);
  const renamed = new Map(
    changes.renamedItems.map(({ id, newName }) => [id, quote(newName)]),
  );
  const names = [
    ...items.getProperties().map((property) => {
      const item = property.asKindOrThrow(SyntaxKind.PropertyAssignment);
      const id = Number(item.getName());
      return [
        id,
        renamed.get(id) ?? item.getInitializerOrThrow().getText(),
      ] as const;
    }),
    ...changes.newItems.map(({ id, name }) => [id, quote(name)] as const),
  ].sort(([a], [b]) => a - b);
  items.replaceWithText(
    `{\n${names.map(([id, name]) => `${id}: ${name},`).join("\n")}\n}`,
  );

  const tabs = file
    .getVariableDeclarationOrThrow("COLLECTION_LOG_TABS")
    .getInitializerIfKindOrThrow(SyntaxKind.ArrayLiteralExpression);
  const pagesOf = (tab: string) => {
    const found = findNamed(tabs, tab);
    if (!found) warnings.push(`Could not find tab "${tab}"`);
    return (
      found &&
      initializerOf(found, "pages")?.asKind(SyntaxKind.ArrayLiteralExpression)
    );
  };

  for (const { tab, page, isNew } of changes.pages) {
    const pages = pagesOf(tab);
    if (!pages) continue;
    const list = `[${page.items.join(", ")}]`;
    if (isNew) {
      pages.addElement(`{\n  name: "${page.name}",\n  items: ${list},\n}`);
      continue;
    }
    const found = findNamed(pages, page.name);
    if (found) initializerOf(found, "items")?.replaceWithText(list);
    else warnings.push(`Could not find page "${page.name}" in tab "${tab}"`);
  }

  for (const { tab, name } of changes.removedPages) {
    const pages = pagesOf(tab);
    if (!pages) continue;
    const found = findNamed(pages, name);
    if (found) pages.removeElement(found);
    else warnings.push(`Could not find page "${name}" in tab "${tab}"`);
  }

  // A new page was added at the end, and belongs where the game has it.
  const withNewPages = changes.pages
    .filter(({ isNew }) => isNew)
    .map(({ tab }) => tab);
  for (const tab of new Set([...changes.reorderedTabs, ...withNewPages])) {
    const pages = pagesOf(tab);
    if (pages) reorder(pages, changes.pageOrder.get(tab) ?? []);
  }

  return { text: file.getFullText(), warnings };
};
