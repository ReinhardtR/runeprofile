import { Context } from "effect";

/** The site's own `/api` in the browser, the API worker itself on the server. */
export const ApiUrl = Context.Reference<string>("runeprofile/site/ApiUrl", {
  defaultValue: () => "/api",
});
