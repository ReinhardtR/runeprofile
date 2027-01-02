import {
  Console,
  Context,
  Duration,
  Effect,
  Layer,
  Ref,
  Schedule,
  Schema,
} from "effect";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import { SourceError } from "../platform/source-error.ts";

const SOURCE = "OSRS Wiki";

// Volunteers run the wiki, so we ask one thing at a time, for many items.
const PAUSE = Duration.seconds(1);
const ITEMS_PER_REQUEST = 80;
const MAX_RETRIES = 3;
/** The most rows the wiki gives at once. */
const ROW_LIMIT = 5000;

export interface WikiDrop {
  readonly item: string;
  /** What drops it, without the variant: "Vardorvis". */
  readonly source: string;
  /** Which version of the source, e.g. "Awakened" or "Wave 12". */
  readonly variant: string | undefined;
  readonly rarity: string;
  /** Whether another rate applies in some situation, e.g. on a slayer task. */
  readonly hasAltRarity: boolean;
  readonly rolls: number;
  readonly quantity: string;
}

const Loose = Schema.optionalKey(Schema.Union([Schema.String, Schema.Finite]));

const Row = Schema.Struct({
  item_name: Schema.String,
  drop_json: Schema.fromJsonString(
    Schema.Struct({
      "Dropped from": Schema.String,
      Rarity: Loose,
      "Alt Rarity": Loose,
      Rolls: Loose,
      "Drop Quantity": Loose,
    }),
  ),
});

const Answer = Schema.Struct({
  bucket: Schema.optionalKey(Schema.Array(Schema.Unknown)),
  error: Schema.optionalKey(Schema.Unknown),
});

const readRows = Schema.decodeUnknownEffect(Schema.Array(Row));

const toDrop = ({ item_name, drop_json }: typeof Row.Type): WikiDrop => {
  const [source = "", variant] = drop_json["Dropped from"].split("#");
  return {
    item: item_name,
    source,
    variant,
    rarity: String(drop_json.Rarity ?? ""),
    hasAltRarity: Boolean(drop_json["Alt Rarity"]),
    rolls: Number(drop_json.Rolls) || 1,
    quantity: String(drop_json["Drop Quantity"] ?? ""),
  };
};

class NoAnswer extends Schema.TaggedError<NoAnswer>()("NoAnswer", {
  problem: Schema.String,
  retryAfter: Schema.Duration,
}) {}

/** Waits longer every time, or as long as the wiki asks for. */
const patiently = Schedule.recurs(MAX_RETRIES).pipe(
  Schedule.setInputType<NoAnswer>(),
  Schedule.modifyDelay(({ input, attempt }) =>
    Effect.succeed(
      Duration.max(Duration.seconds(10 * attempt), input.retryAfter),
    ),
  ),
  Schedule.tap(({ input, duration }) =>
    Console.warn(
      `${SOURCE}: ${input.problem}, retrying in ${Duration.toMillis(duration)} ms`,
    ),
  ),
);

/** The structured data behind the drop tables on the OSRS Wiki. */
export class Wiki extends Context.Service<
  Wiki,
  {
    readonly drops: (
      items: ReadonlyArray<string>,
    ) => Effect.Effect<ReadonlyArray<WikiDrop>, SourceError>;
  }
>()("runeprofile/Wiki") {
  static readonly layer = Layer.effect(
    Wiki,
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const pause = yield* Ref.make(Duration.zero);

      const ask = Effect.fnUntraced(function* (query: string) {
        yield* Effect.sleep(yield* Ref.getAndSet(pause, PAUSE));
        const response = yield* client.execute(
          HttpClientRequest.get(
            "https://oldschool.runescape.wiki/api.php",
          ).pipe(
            HttpClientRequest.setUrlParams({
              action: "bucket",
              format: "json",
              query,
            }),
            HttpClientRequest.setHeader(
              "User-Agent",
              "RuneProfile (https://runeprofile.com)",
            ),
          ),
        );
        if (response.status < 200 || response.status > 299) {
          const seconds = Number(response.headers["retry-after"]);
          return yield* new NoAnswer({
            problem: `HTTP ${response.status}`,
            retryAfter: Duration.seconds(seconds > 0 ? seconds : 0),
          });
        }
        const { bucket, error } =
          yield* HttpClientResponse.schemaBodyJson(Answer)(response);
        if (bucket) return bucket;
        return yield* new NoAnswer({
          problem: JSON.stringify(error),
          retryAfter: Duration.zero,
        });
      }, Effect.timeout("30 seconds"));

      const askPatiently = (query: string) =>
        ask(query).pipe(
          Effect.mapError((cause) =>
            cause instanceof NoAnswer
              ? cause
              : new NoAnswer({
                  problem: cause.message,
                  retryAfter: Duration.zero,
                }),
          ),
          Effect.retry(patiently),
          Effect.mapError(
            ({ problem }) => new SourceError({ source: SOURCE, problem }),
          ),
        );

      const readBatch = (
        items: ReadonlyArray<string>,
      ): Effect.Effect<ReadonlyArray<WikiDrop>, SourceError> =>
        Effect.gen(function* () {
          const conditions = items.map(
            (item) => `{'item_name',${JSON.stringify(item)}}`,
          );
          const rows = yield* askPatiently(
            `bucket('dropsline').select('item_name','drop_json').where(bucket.Or(${conditions.join(",")})).limit(${ROW_LIMIT}).run()`,
          );
          if (rows.length >= ROW_LIMIT) {
            if (items.length === 1) {
              return yield* new SourceError({
                source: SOURCE,
                problem: `too many drop rows for ${items[0]}`,
              });
            }
            const middle = Math.ceil(items.length / 2);
            return [
              ...(yield* readBatch(items.slice(0, middle))),
              ...(yield* readBatch(items.slice(middle))),
            ];
          }
          return yield* readRows(rows).pipe(
            Effect.mapBoth({
              onFailure: (cause) =>
                new SourceError({
                  source: SOURCE,
                  problem: cause.message,
                  cause,
                }),
              onSuccess: (rows) => rows.map(toDrop),
            }),
          );
        });

      return Wiki.of({
        drops: Effect.fn("Wiki.drops")(function* (items) {
          const drops: Array<WikiDrop> = [];
          for (let i = 0; i < items.length; i += ITEMS_PER_REQUEST) {
            drops.push(
              ...(yield* readBatch(items.slice(i, i + ITEMS_PER_REQUEST))),
            );
          }
          return drops;
        }),
      });
    }),
  );
}
