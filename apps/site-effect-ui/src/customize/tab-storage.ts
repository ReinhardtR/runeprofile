import { Effect, Schema } from "effect";

import { Cosmetics, StoredCosmetics } from "@runeprofile/domain/perks";

/* What survives the trip to Patreon and back, in this tab only. */

const store = (key: string, value: string) =>
  Effect.sync(() => sessionStorage.setItem(key, value));

const take = (key: string) =>
  Effect.sync(() => {
    const value = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    return value;
  });

const RETURN_KEY = "patreon-return";
const DRAFT_KEY = "customize-draft";

/** Patreon always sends people back to /customize, wherever they came from. */
export const storeReturnPath = (path: string) => store(RETURN_KEY, path);
export const takeReturnPath = take(RETURN_KEY);

export const storeDraft = (look: Cosmetics) =>
  store(DRAFT_KEY, JSON.stringify(look));

/** A look that wasn't saved yet. */
export const takeDraft = Effect.map(
  take(DRAFT_KEY),
  Schema.decodeUnknownOption(Schema.fromJsonString(StoredCosmetics)),
);
