import { Schema } from "effect";
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api";

import { CachePolicy } from "@runeprofile/contract/cache-policy";
import { WholeNumberParam } from "@runeprofile/contract/paging";

import { details } from "../public/documentation.ts";
import { lookupErrors } from "../public/errors.ts";

export const ItemDropRates = Schema.Struct({
  itemId: Schema.Finite.annotate({ description: "Collection log item ID" }),
  itemName: Schema.String,
  sources: Schema.Array(
    Schema.Struct({
      name: Schema.String.annotate({
        description: "What drops it",
        examples: ["Zulrah"],
      }),
      oneIn: Schema.Finite.annotate({
        description: "The chance per roll is 1 in this number; 1 is always",
      }),
      oneInMax: Schema.optionalKey(
        Schema.Finite.annotate({
          description:
            "The worst rate, when the rate varies within the source (e.g. per wave)",
        }),
      ),
      rolls: Schema.optionalKey(
        Schema.Finite.annotate({
          description:
            "Rolls per kill, when more than one. An average for clue caskets.",
        }),
      ),
      perUnique: Schema.optionalKey(
        Schema.Boolean.annotate({
          description:
            "Set when the rate only applies once the kill has given a unique",
        }),
      ),
    }),
  ),
  moreSources: Schema.Finite.annotate({
    description: "How many further sources aren't listed",
  }),
}).annotate({ identifier: "ItemDropRates" });
export interface ItemDropRates extends Schema.Schema.Type<
  typeof ItemDropRates
> {}

export class PublicDropRatesGroup extends HttpApiGroup.make("dropRates")
  .add(
    HttpApiEndpoint.get("all", "/drop-rates", {
      success: Schema.Struct({ data: Schema.Array(ItemDropRates) }).annotate({
        identifier: "DropRatesResponse",
        description: "Drop rates of all items",
      }),
    }).annotateMerge(
      OpenApi.annotations({
        summary: "Drop rates",
        description:
          "Returns where collection log items drop and how often, based on the OSRS Wiki. Items without known rates are left out. This is the same for every player and cached for an hour.",
      }),
    ),
    HttpApiEndpoint.get("ofItem", "/drop-rates/:itemId", {
      params: { itemId: WholeNumberParam },
      success: ItemDropRates,
      error: lookupErrors("No known drop rates for this item"),
    })
      .annotateMerge(
        OpenApi.annotations({
          summary: "Drop rates of one item",
          description:
            "Returns where one collection log item drops and how often.",
        }),
      )
      .annotateMerge(
        details({
          parameters: {
            itemId: {
              schema: {
                type: "integer",
                description: "Collection log item ID",
                examples: [12922],
              },
            },
          },
          answer: "Drop rates of the item",
        }),
      ),
  )
  // The same for everyone, and it only changes when we release new game data.
  .annotateEndpoints(CachePolicy, {
    cache: "v1-api",
    control: "public, max-age=3600",
  })
  .annotateMerge(OpenApi.annotations({ title: "Game data" })) {}
