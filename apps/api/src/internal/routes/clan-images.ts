import { z } from "zod";

import {
  clanImageNameSchema,
  createClanImageKey,
  getClanImageType,
} from "~/lib/clan/clan-images";
import { RuneProfileFileNotFoundError } from "~/lib/errors";
import { newRouter } from "~/lib/helpers";
import { edgeCache } from "~/lib/logging";
import { STATUS } from "~/lib/status";
import { validator } from "~/lib/validation";

// A changed picture gets a new name. Only an hour, so one that was taken off
// doesn't stay around for long.
const CACHE_CONTROL = "public, max-age=3600, s-maxage=3600";

/** Logos and banners of clans. Not under /clans, where a clan can be named so. */
export const clanImagesRouter = newRouter().get(
  "/:fileName",
  validator("param", z.object({ fileName: clanImageNameSchema })),
  edgeCache({ cacheName: "clan-images", cacheControl: CACHE_CONTROL }),
  async (c) => {
    const { fileName } = c.req.valid("param");
    const object = await c.env.BUCKET.get(createClanImageKey(fileName));
    if (!object) throw RuneProfileFileNotFoundError;
    return c.body(object.body, STATUS.OK, {
      "Cache-Control": CACHE_CONTROL,
      // Uploaded by someone else, so a browser may only treat it as a picture.
      "Content-Type": getClanImageType(fileName),
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
    });
  },
);
