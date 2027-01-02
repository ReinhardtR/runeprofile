import { Array, Effect, Option } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { itemNameOf } from "@runeprofile/domain/item-names";
import { COLLECTION_LOG_ITEM_IDS } from "@runeprofile/runescape/collection-log";
import { getItemDropRates } from "@runeprofile/runescape/drop-luck";

import { notFound } from "../public/errors.ts";
import { PublicApi } from "../public/public-api.ts";
import type { ItemDropRates } from "./public-drop-rates-api.ts";

const dropRatesOf = (itemId: number): Option.Option<ItemDropRates> =>
  Option.map(
    Option.fromUndefinedOr(getItemDropRates(itemId)),
    ({ sources, more = 0 }) => ({
      itemId,
      itemName: itemNameOf(itemId) ?? "Unknown",
      sources,
      moreSources: more,
    }),
  );

export const PublicDropRatesHttp = HttpApiBuilder.group(
  PublicApi,
  "dropRates",
  (handlers) =>
    handlers.handleAll({
      all: () =>
        Effect.succeed({
          data: Array.getSomes(COLLECTION_LOG_ITEM_IDS.map(dropRatesOf)),
        }),
      ofItem: ({ params: { itemId } }) =>
        Effect.fromOption(dropRatesOf(itemId), notFound("Drop rates")),
    }),
);
