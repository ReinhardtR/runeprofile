import { Option, RegExp } from "effect";

import { AppRoute } from "../routes.ts";

const NAME = /:\w+/g;

const PAGES = [
  ...Object.values(AppRoute.routes).map(({ path }) => path),
  "/og/:username.png",
]
  .filter((page) => page !== AppRoute.routes.NotFound.path)
  .map((page) => ({
    page,
    hasName: page.includes(":"),
    pattern: new globalThis.RegExp(
      `^${RegExp.escape(page).replace(NAME, "([^/]+)")}$`,
      "i",
    ),
  }));

const opens = (path: string) =>
  Option.exists(AppRoute.resolve(path), ({ notFound }) => !notFound);

/**
 * The address of the page someone means by `/Clan/The%20Pax`, with the name as
 * they wrote it. Nothing for an address that is fine, such as `/Clan/progress`:
 * the progress of a player called Clan.
 */
export const withSmallLetters = (path: string) => {
  const address = path.replace(/\/+$/, "");
  const match = PAGES.find(
    ({ hasName, pattern }) =>
      pattern.test(address) && !(hasName && opens(address)),
  );
  if (!match) return undefined;
  const [, name = ""] = match.pattern.exec(address) ?? [];
  const meant = match.page.replace(NAME, () => name);
  return meant === address ? undefined : meant;
};
