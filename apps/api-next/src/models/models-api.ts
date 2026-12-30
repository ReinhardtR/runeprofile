import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { CachePolicy } from "@runeprofile/contract/cache-policy";
import { FileNotFound, withCode } from "@runeprofile/contract/site/errors";
import { Username } from "@runeprofile/contract/site/players";

const params = { username: Username };

/** The 3D models. Not in the contract, as nobody gets one through a client. */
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
) {}
