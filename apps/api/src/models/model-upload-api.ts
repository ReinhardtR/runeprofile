import { ByteSize, Schema } from "effect";
import { HttpIncomingMessage } from "effect/http";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { RateLimitPolicy } from "@runeprofile/contract/rate-limit-policy";
import {
  AccountNotFound,
  Banned,
  FailedToUploadFile,
  withCode,
} from "@runeprofile/contract/site/errors";
import { AccountIdParam } from "@runeprofile/contract/site/players";
import { TimeLimit, UPLOAD_TIME_LIMIT } from "@runeprofile/contract/time-limit";

/** Four times what a large model of the future would be. Now it is 128 KB. */
const MAX_MODEL_SIZE = ByteSize.kibibytes(512);
/** With a pet, and some room for the form around them. */
const MAX_FORM_SIZE = ByteSize.kibibytes(2 * 512 + 16);

const Model = Schema.Struct({
  /** Old plugins still send PLY files. */
  name: Schema.String.check(
    Schema.makeFilter(
      (name) => /\.(glb|ply)$/.test(name) || "Invalid file type",
    ),
  ),
  bytes: Schema.Uint8Array.check(
    Schema.makeFilter(
      ({ byteLength }) =>
        (byteLength > 0 && byteLength <= Number(MAX_MODEL_SIZE)) ||
        "Invalid file size",
    ),
  ),
});

export const ModelForm = Schema.Struct({
  accountId: AccountIdParam,
  model: Model,
  petModel: Schema.optionalKey(Model),
});

/** What a player and their pet look like, from the plugin. */
export class ModelUploadGroup extends HttpApiGroup.make("modelUpload").add(
  HttpApiEndpoint.post("upload", "/profiles/models", {
    payload: ModelForm.pipe(HttpApiSchema.asMultipartStream()),
    success: Schema.Struct({
      message: Schema.tag("Model updated successfully"),
    }),
    error: [
      withCode(Banned),
      withCode(AccountNotFound),
      withCode(FailedToUploadFile),
    ],
  })
    .annotate(HttpIncomingMessage.MaxBodySize, MAX_FORM_SIZE)
    .annotate(TimeLimit, UPLOAD_TIME_LIMIT)
    // Shown to who pressed the button. The one after a first sync is lost.
    .annotate(RateLimitPolicy, "plugin"),
) {}
