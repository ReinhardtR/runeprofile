import { createRoute, z } from "@hono/zod-openapi";

import { createPetModelKey, createPlayerModelKey } from "~/lib/models/keys";
import { serveModel } from "~/lib/models/serve-model";
import { STATUS } from "~/lib/status";

import { createV1App } from "../app";
import {
  BadRequestResponse,
  ErrorSchema,
  InternalErrorResponse,
  RateLimitResponse,
  UsernameParam,
} from "../schemas/shared";
import { CACHE_HEADER } from "../shared";

const FORMAT_NOTE =
  "Most models are GLB (binary glTF), which starts with the bytes `glTF`. Older plugin versions uploaded PLY, which starts with `ply`. Check those first bytes, because older files are served as `application/octet-stream`. The `ETag` changes when the model does.";

const binary = z.string().openapi({ format: "binary" });

const modelResponses = (missing: string) => ({
  200: {
    content: {
      "model/gltf-binary": { schema: binary },
      "model/ply": { schema: binary },
      "application/octet-stream": { schema: binary },
    },
    description: "The 3D model file",
  },
  304: { description: "Not modified since the given ETag" },
  400: BadRequestResponse,
  404: {
    content: { "application/json": { schema: ErrorSchema } },
    description: missing,
  },
  429: RateLimitResponse,
  500: InternalErrorResponse,
});

const getModelRoute = createRoute({
  method: "get",
  path: "/accounts/{username}/model",
  tags: ["Accounts"],
  summary: "Player model",
  description: `Returns the 3D model of the player's character as a file. ${FORMAT_NOTE}`,
  request: { params: z.object({ username: UsernameParam }) },
  responses: modelResponses("Player has no model"),
});

const getPetModelRoute = createRoute({
  method: "get",
  path: "/accounts/{username}/model/pet",
  tags: ["Accounts"],
  summary: "Pet model",
  description: `Returns the 3D model of the pet that followed the player when they last updated their model. ${FORMAT_NOTE}`,
  request: { params: z.object({ username: UsernameParam }) },
  responses: modelResponses("Player has no pet model"),
});

const cacheControl = CACHE_HEADER["Cache-Control"];

export const modelsRouter = createV1App()
  .openapi(getModelRoute, async (c) => {
    const key = createPlayerModelKey(c.req.valid("param").username);
    return (
      (await serveModel(c, key, cacheControl)) ??
      c.json({ error: "Model not found", code: "NOT_FOUND" }, STATUS.NOT_FOUND)
    );
  })
  .openapi(getPetModelRoute, async (c) => {
    const key = createPetModelKey(c.req.valid("param").username);
    return (
      (await serveModel(c, key, cacheControl)) ??
      c.json(
        { error: "Pet model not found", code: "NOT_FOUND" },
        STATUS.NOT_FOUND,
      )
    );
  });
