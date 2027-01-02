import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { CachePolicy } from "@runeprofile/contract/cache-policy";
import { FileNotFound, withCode } from "@runeprofile/contract/site/errors";
import { Username } from "@runeprofile/contract/site/players";

const params = { username: Username };

const picture = {
  params,
  success: HttpApiSchema.StreamUint8Array(),
};
/** At Cloudflare as long as the model, so they disappear together. */
const pictureCache = {
  cache: "profile-picture",
  control: "public, max-age=300, s-maxage=60",
} as const;

/**
 * The 3D models, and what we draw from them. Not in the contract, as nobody
 * gets one through a client.
 */
export class ModelsGroup extends HttpApiGroup.make("models").add(
  HttpApiEndpoint.get("player", "/profiles/models/:username", {
    params,
    success: HttpApiSchema.StreamUint8Array(),
    error: withCode(FileNotFound),
  }).annotate(CachePolicy, {
    cache: "profile-model",
    control: "public, max-age=0, s-maxage=60",
  }),
  HttpApiEndpoint.get("pet", "/profiles/models/:username/pet", {
    params,
    success: [HttpApiSchema.StreamUint8Array(), HttpApiSchema.NoContent],
  }).annotate(CachePolicy, {
    cache: "profile-pet-model",
    control: "public, max-age=0, s-maxage=60",
  }),
  HttpApiEndpoint.get(
    "face",
    "/profiles/models/:username/face",
    picture,
  ).annotate(CachePolicy, pictureCache),
  HttpApiEndpoint.get(
    "portrait",
    "/profiles/models/:username/portrait",
    picture,
  ).annotate(CachePolicy, pictureCache),
) {}
