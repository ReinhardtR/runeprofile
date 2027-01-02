import { Context, Layer } from "effect";
import { KeyValueStore } from "effect/persistence";

/** Browsers can block storage. What is kept then lasts as long as the page. */
export const storedIn = (storage: () => Storage) =>
  KeyValueStore.layerStorage(storage).pipe(
    Layer.catchCause(() => KeyValueStore.layerMemory),
  );

export const browserStore = storedIn(() => localStorage);

/** What the browser keeps for this tab only. */
export class TabStore extends Context.Service<
  TabStore,
  KeyValueStore.KeyValueStore
>()("runeprofile/site/TabStore") {
  static readonly layer = Layer.effect(
    TabStore,
    KeyValueStore.KeyValueStore,
  ).pipe(Layer.provide(storedIn(() => sessionStorage)));
}
