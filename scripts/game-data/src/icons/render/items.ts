// Ported from RuneLite. Copyright (c) 2018, Adam <Adam@sigterm.info>. See LICENSE.

export interface Item {
  readonly id: number;
  readonly name: string | null;
  readonly inventoryModel: number;
  readonly zoom2d: number;
  readonly xan2d: number;
  readonly yan2d: number;
  readonly zan2d: number;
  readonly offsetX2d: number;
  readonly offsetY2d: number;
  readonly resizeX: number;
  readonly resizeY: number;
  readonly resizeZ: number;
  readonly ambient: number;
  readonly contrast: number;
  readonly recolorFrom: ReadonlyArray<number>;
  readonly recolorTo: ReadonlyArray<number>;
  readonly retextureFrom: ReadonlyArray<number>;
  readonly retextureTo: ReadonlyArray<number>;
  readonly stackVariantItems: ReadonlyArray<number>;
  readonly stackVariantQuantities: ReadonlyArray<number>;
  readonly noteLinkedItem: number;
  readonly noteTemplate: number;
  readonly noted2: number;
  readonly noted3: number;
  readonly placeholderLinkedItem: number;
  readonly placeholderTemplate: number;
}

export type Items = ReadonlyMap<number, Item>;

export const findItem = (items: Items, id: number): Item => {
  const item = items.get(id);
  if (!item) throw new RangeError(`No item ${id}`);
  return item;
};

const poseOf = (item: Item) => ({
  inventoryModel: item.inventoryModel,
  zoom2d: item.zoom2d,
  xan2d: item.xan2d,
  yan2d: item.yan2d,
  zan2d: item.zan2d,
  offsetX2d: item.offsetX2d,
  offsetY2d: item.offsetY2d,
});

const colorsOf = (item: Item) => ({
  recolorFrom: item.recolorFrom,
  recolorTo: item.recolorTo,
  retextureFrom: item.retextureFrom,
  retextureTo: item.retextureTo,
});

/**
 * Notes, items bought into a group's storage and placeholders are kept as "this
 * item, on that background". Gives them the looks and the name that go with it.
 */
export const linkItems = (unlinked: Iterable<Item>): Items => {
  const items = new Map(
    [...unlinked].sort((a, b) => a.id - b.id).map((item) => [item.id, item]),
  );
  for (const id of items.keys()) {
    let item = findItem(items, id);
    const link = (
      templateId: number,
      originalId: number,
      colors: "template" | "original",
    ) => {
      if (templateId === -1) return;
      const template = findItem(items, templateId);
      const original = findItem(items, originalId);
      item = {
        ...item,
        ...poseOf(template),
        ...colorsOf(colors === "template" ? template : original),
        name: original.name,
      };
      items.set(id, item);
    };
    link(item.noteTemplate, item.noteLinkedItem, "template");
    link(item.noted3, item.noted2, "original");
    link(item.placeholderTemplate, item.placeholderLinkedItem, "template");
  }
  return items;
};

/** Coins look different when you have more of them. */
export const findStackVariant = (
  items: Items,
  item: Item,
  quantity: number,
): Item => {
  if (quantity <= 1) return item;
  const variant = item.stackVariantQuantities.findLastIndex(
    (from) => from !== 0 && quantity >= from,
  );
  const id = item.stackVariantItems[variant] ?? -1;
  return id === -1 ? item : findItem(items, id);
};
