import { Predicate } from "effect";

/** The plugin makes them with SHA-1, in Base64. In a path they are encoded. */
const ACCOUNT_ID = /(?:[\w+/-]|%2[bf]){27}(?:=|%3d)/gi;

const hide = (text: string) => text.replaceAll(ACCOUNT_ID, "(account id)");

/**
 * Whoever has the id of an account can sync as that player. We never log one on
 * purpose, but errors and strange requests can have them anywhere.
 */
export const hideAccountIds = (logged: unknown): unknown => {
  if (typeof logged === "string") return hide(logged);
  if (Array.isArray(logged)) return logged.map(hideAccountIds);
  return Predicate.isReadonlyObject(logged)
    ? Object.fromEntries(
        Object.entries(logged).map(([field, value]) => [
          field,
          hideAccountIds(value),
        ]),
      )
    : logged;
};
