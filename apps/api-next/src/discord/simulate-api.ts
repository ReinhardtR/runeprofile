import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { withCode } from "@runeprofile/contract/site/errors";
import { StoredAccountType } from "@runeprofile/domain/account";
import { Activity } from "@runeprofile/domain/activity";
import { Badge } from "@runeprofile/domain/perks";
import { AccountTypes } from "@runeprofile/runescape/account-types";

export class Forbidden extends Schema.TaggedError<Forbidden>()(
  "Forbidden",
  { message: Schema.String },
  { httpApiStatus: 403 },
) {}

const Simulated = Schema.Struct({
  rsn: Schema.String.check(Schema.isBetweenLength(1, 12)),
  accountType: Schema.optionalKey(
    Schema.Int.check(
      Schema.isBetween({ minimum: 0, maximum: AccountTypes.length - 1 }),
    ).pipe(Schema.decodeTo(StoredAccountType)),
  ),
  badge: Schema.optionalKey(Badge),
  activities: Schema.NonEmptyArray(Activity).check(Schema.isMaxLength(25)),
});
export interface Simulated extends Schema.Schema.Type<typeof Simulated> {}

/**
 * To see what players would post, from the admin app. Only with the bot we
 * develop with.
 */
export class SimulateGroup extends HttpApiGroup.make("simulate").add(
  HttpApiEndpoint.post("post", "/simulate/discord", {
    payload: Schema.Struct({
      ...Simulated.fields,
      channelId: Schema.String.check(Schema.isPattern(/^\d+$/)),
      format: Schema.optionalKey(Schema.Literals(["embeds", "cards"])),
    }),
    success: Schema.Struct({ sent: Schema.Finite }),
    error: withCode(Forbidden),
  }),
  HttpApiEndpoint.post("previewCard", "/simulate/discord/card-preview", {
    payload: Simulated,
    success: Schema.Uint8Array.pipe(
      HttpApiSchema.asUint8Array({ contentType: "image/png" }),
    ),
    error: withCode(Forbidden),
  }),
) {}
