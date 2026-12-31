import { Effect, Schema } from "effect";
import type { KeyValueStore } from "effect/persistence";

import { Cosmetics, StoredCosmetics } from "@runeprofile/domain/perks";

/* What survives the trip to Patreon and back. The trip works without it. */

type Store = KeyValueStore.KeyValueStore;

const RETURN_KEY = "patreon-return";
const DRAFT_KEY = "customize-draft";

const take = (tabStore: Store, key: string) =>
  Effect.tap(tabStore.get(key), tabStore.remove(key)).pipe(
    Effect.orElseSucceed(() => undefined),
  );

/** Patreon always sends people back to /customize, wherever they came from. */
export const storeReturnPath = (tabStore: Store, path: string) =>
  Effect.ignore(tabStore.set(RETURN_KEY, path));
export const takeReturnPath = (tabStore: Store) => take(tabStore, RETURN_KEY);

export const storeDraft = (tabStore: Store, look: Cosmetics) =>
  Effect.ignore(tabStore.set(DRAFT_KEY, JSON.stringify(look)));

/** A look that wasn't saved yet. */
export const takeDraft = (tabStore: Store) =>
  Effect.map(
    take(tabStore, DRAFT_KEY),
    Schema.decodeUnknownOption(Schema.fromJsonString(StoredCosmetics)),
  );
