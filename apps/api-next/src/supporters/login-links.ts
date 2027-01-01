import type { HttpServerRequest } from "effect/http";

import { SITE } from "../platform/site.ts";

export const DEV_SITE = "http://localhost:3001";

export const PAGES = { profile: "/customize", clan: "/customize/clan" };

/** Where the plugin sends its player, with a token that logs them in once. */
export const loginLinkTo = (
  page: keyof typeof PAGES,
  token: string,
  { originalUrl }: HttpServerRequest.HttpServerRequest,
) => {
  const { hostname } = new URL(originalUrl);
  const site = hostname === "localhost" ? DEV_SITE : SITE;
  // After the #, so it never ends up in logs or a Referer header.
  return `${site}${PAGES[page]}#${token}`;
};
