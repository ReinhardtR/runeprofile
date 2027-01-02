import { HttpApiMiddleware } from "effect/http-api";

/** On the whole API: no text that is sent has a zero byte. */
export class OnlyStorable extends HttpApiMiddleware.Service<OnlyStorable>()(
  "runeprofile/admin/OnlyStorable",
) {}
