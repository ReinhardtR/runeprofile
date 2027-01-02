import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";

import { StoredAccountType } from "@runeprofile/domain/account";
import { Activity } from "@runeprofile/domain/activity";

import { NotDone } from "../api/not-done.ts";

/** How many activities the API posts at once. */
export const MAX_SIMULATED = 25;

/** Who did it, that doesn't have to exist. */
export const SimulatedPlayer = Schema.Struct({
  rsn: Schema.String.check(Schema.isBetweenLength(1, 12)),
  accountType: StoredAccountType,
});
export interface SimulatedPlayer extends Schema.Schema.Type<
  typeof SimulatedPlayer
> {}

export const Format = Schema.Literals(["embeds", "cards"]);
export type Format = typeof Format.Type;

export const Simulation = Schema.Struct({
  ...SimulatedPlayer.fields,
  channelId: Schema.NonEmptyString,
  format: Format,
  activities: Schema.NonEmptyArray(Activity).check(
    Schema.isMaxLength(MAX_SIMULATED),
  ),
});
export interface Simulation extends Schema.Schema.Type<typeof Simulation> {}

/** Gives the first card of what would be posted. */
export const CardPreview = Schema.Struct({
  ...SimulatedPlayer.fields,
  activities: Simulation.fields.activities,
});
export interface CardPreview extends Schema.Schema.Type<typeof CardPreview> {}

export class SimulatorApi extends HttpApiGroup.make("simulator")
  .add(
    HttpApiEndpoint.get("defaults", "/defaults", {
      success: Schema.Struct({ channelId: Schema.String }),
    }),
    /** Posts with the bot of the API, that refuses with the public one. */
    HttpApiEndpoint.post("send", "/send", {
      payload: Simulation,
      success: Schema.Struct({ sent: Schema.Finite }),
      error: NotDone,
    }),
    HttpApiEndpoint.post("preview", "/preview", {
      payload: CardPreview,
      success: Schema.Uint8Array.pipe(
        HttpApiSchema.asUint8Array({ contentType: "image/png" }),
      ),
      error: NotDone,
    }),
  )
  .prefix("/simulator") {}
