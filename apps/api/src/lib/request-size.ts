import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";

import { MAX_CLAN_PAGE_BYTES } from "~/lib/clan/clan-images";
import { RuneProfileRequestTooLargeError } from "~/lib/errors";
import { MAX_MODELS_BYTES } from "~/lib/models/uploads";

const KB = 1024;

/**
 * Turning down a body can take over 400 times its size in memory, and a Worker
 * has 128 MB. So these are a few times what is really sent, not more.
 */
const MAX_BYTES = 32 * KB;

const MAX_BYTES_BY_PATH: Record<string, number> = {
  // 27 KB at most in 9,000 real syncs. Everything in the game at once is 68 KB.
  "/profiles": 128 * KB,
  // What these send isn't ours to keep small. Both are signed.
  "/discord": 128 * KB,
  "/patreon/webhook": 128 * KB,
  // Files.
  "/profiles/models": MAX_MODELS_BYTES,
  "/customize/clan": MAX_CLAN_PAGE_BYTES,
};

const limitTo = (maxSize: number) =>
  bodyLimit({
    maxSize,
    onError: () => {
      throw RuneProfileRequestTooLargeError;
    },
  });

const limit = limitTo(MAX_BYTES);
const limitByPath = new Map(
  Object.entries(MAX_BYTES_BY_PATH).map(([path, max]) => [path, limitTo(max)]),
);

/** Turns down a body that is too large before anything reads it. */
export const requestSizeLimit = createMiddleware((c, next) =>
  (limitByPath.get(c.req.path) ?? limit)(c, next),
);
