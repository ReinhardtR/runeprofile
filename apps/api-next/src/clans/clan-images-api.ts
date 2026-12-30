import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { CachePolicy } from "@runeprofile/contract/cache-policy";
import { FileNotFound, withCode } from "@runeprofile/contract/site/errors";

export const ClanImageName = Schema.String.check(
  Schema.isPattern(/^[0-9a-f-]{36}\.(png|jpg)$/),
);

/**
 * Logos and banners of clans. Not under /clans, where a clan can be named so.
 * Not in the contract, as nobody gets one through a client.
 */
export class ClanImagesGroup extends HttpApiGroup.make("clanImages").add(
  HttpApiEndpoint.get("get", "/clan-images/:fileName", {
    params: { fileName: ClanImageName },
    success: HttpApiSchema.StreamUint8Array(),
    error: withCode(FileNotFound),
    // A changed picture gets a new name. Only an hour, so one that was taken
    // off doesn't stay around for long.
  }).annotate(CachePolicy, {
    cache: "clan-images",
    control: "public, max-age=3600, s-maxage=3600",
  }),
) {}
