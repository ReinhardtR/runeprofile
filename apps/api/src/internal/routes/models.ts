import { eq } from "drizzle-orm";
import { z } from "zod";

import { accounts, drizzle } from "@runeprofile/db";

import { assertNotBanned } from "~/lib/bans/bans";
import {
  RuneProfileAccountNotFoundError,
  RuneProfileFailedToUploadFileError,
  RuneProfileFileNotFoundError,
} from "~/lib/errors";
import { newRouter } from "~/lib/helpers";
import { edgeCache, logFields } from "~/lib/logging";
import { createPetModelKey, createPlayerModelKey } from "~/lib/models/keys";
import { uploadPlayerModels } from "~/lib/models/manage-models";
import { serveModel } from "~/lib/models/serve-model";
import { modelContentType, modelFileSchema } from "~/lib/models/uploads";
import { purgeOgImage } from "~/lib/og-cache";
import { accountIdSchema, usernameSchema, validator } from "~/lib/validation";

/** Carries no body, so it is not in STATUS. */
const NO_CONTENT = 204;

const CACHE_SECONDS = 60;

/**
 * Revalidate in the browser, serve from the edge for a minute.
 *
 * The `cache` middleware below is what makes the edge part work: a Worker
 * response is not stored merely because it carries `s-maxage`. Cloudflare's
 * newer Workers Cache does work off headers alone, but it is per Worker and
 * applies to every route, where a GET with no `Cache-Control` would fall to
 * heuristic freshness and be cached for two hours - so enabling it means
 * auditing every GET on this API first.
 */
const CACHE_CONTROL = `public, max-age=0, s-maxage=${CACHE_SECONDS}`;

const usernameParam = validator(
  "param",
  z.object({ username: usernameSchema.transform((v) => v.toLowerCase()) }),
);

/**
 * Player and pet models, mounted under `/profiles/models`.
 *
 * Served as bytes rather than base64 in JSON, which inflated every model by a
 * third and held the file, its encoding and the response in Worker memory at
 * once. Player and pet are separate routes so each caches on its own: a pet
 * changes independently of the character, and the group page never asks for one.
 */
export const modelsRouter = newRouter()
  .post(
    "/",
    validator(
      "form",
      z.object({
        accountId: accountIdSchema,
        model: modelFileSchema,
        petModel: modelFileSchema.optional(),
      }),
    ),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { accountId, model, petModel } = c.req.valid("form");
      logFields(c, {
        account_id: accountId,
        model_bytes: model?.size ?? null,
        pet_model_bytes: petModel?.size ?? null,
      });

      await assertNotBanned(db, accountId);
      const account = await db.query.accounts.findFirst({
        where: eq(accounts.id, accountId),
        columns: { username: true },
      });

      if (!account) {
        throw RuneProfileAccountNotFoundError;
      }

      try {
        await uploadPlayerModels(
          c.env.BUCKET,
          account.username,
          { body: model.stream(), contentType: modelContentType(model.name) },
          petModel && {
            body: petModel.stream(),
            contentType: modelContentType(petModel.name),
          },
        );
      } catch (error) {
        throw RuneProfileFailedToUploadFileError;
      }

      // The player's OG image has their old character rendered into it, and
      // it is cached for a day. Stale stats can wait; a character that no
      // longer looks like them should not.
      c.executionCtx.waitUntil(purgeOgImage(c.env, account.username));

      return c.json({ message: "Model updated successfully" });
    },
  )
  .get(
    "/:username",
    usernameParam,
    edgeCache({ cacheName: "profile-model", cacheControl: CACHE_CONTROL }),
    async (c) => {
      const key = createPlayerModelKey(c.req.valid("param").username);
      const model = await serveModel(c, key, CACHE_CONTROL);
      if (!model) throw RuneProfileFileNotFoundError;
      return model;
    },
  )
  .get(
    "/:username/pet",
    usernameParam,
    edgeCache({ cacheName: "profile-pet-model", cacheControl: CACHE_CONTROL }),
    async (c) => {
      const key = createPetModelKey(c.req.valid("param").username);
      // A character with no pet out is normal, and a 404 per profile view would
      // look like a fault.
      return (
        (await serveModel(c, key, CACHE_CONTROL)) ??
        c.body(null, NO_CONTENT, { "Cache-Control": CACHE_CONTROL })
      );
    },
  );
