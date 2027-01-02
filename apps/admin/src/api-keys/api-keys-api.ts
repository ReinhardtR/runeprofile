import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, HttpApiSchema } from "effect/http-api";
import { Query } from "effect/ui";

import { NotDone } from "../api/not-done.ts";
import { Timestamp } from "../api/timestamp.ts";

export const ApiKeysTag = Query.Tag("api-keys");

/** How much someone may ask of the public API. */
export const Tier = Schema.Literals(["standard", "partner"]);
export type Tier = typeof Tier.Type;

export const TIER_LABELS: Record<Tier, string> = {
  standard: "Standard",
  partner: "Partner",
};

export const ApiKey = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  tier: Tier,
  isActive: Schema.Boolean,
  createdAt: Timestamp,
});
export interface ApiKey extends Schema.Schema.Type<typeof ApiKey> {}

export const NewApiKey = Schema.Struct({
  /** Made up by the browser, so that sending it twice makes one key. */
  id: Schema.String.check(Schema.isUUID()),
  name: Schema.Trimmed.check(Schema.isBetweenLength(1, 100)),
  tier: Tier,
});
export interface NewApiKey extends Schema.Schema.Type<typeof NewApiKey> {}

const success = HttpApiSchema.NoContent;

export class ApiKeysApi extends HttpApiGroup.make("apiKeys")
  .add(
    /** Newest first. */
    HttpApiEndpoint.get("list", "/", { success: Schema.Array(ApiKey) }),
    /** The only time that anyone gets to see the key. */
    HttpApiEndpoint.post("create", "/create", {
      payload: NewApiKey,
      success: Schema.Struct({ key: Schema.String }),
      error: NotDone,
    }),
    HttpApiEndpoint.post("setActive", "/set-active", {
      payload: Schema.Struct({ id: Schema.String, isActive: Schema.Boolean }),
      success,
      error: NotDone,
    }),
    HttpApiEndpoint.post("setTier", "/set-tier", {
      payload: Schema.Struct({ id: Schema.String, tier: Tier }),
      success,
      error: NotDone,
    }),
    HttpApiEndpoint.post("remove", "/remove", {
      payload: Schema.Struct({ id: Schema.String }),
      success,
      error: NotDone,
    }),
  )
  .prefix("/api-keys") {}
