import { Effect, Record, Schema } from "effect";
import { Query } from "effect/ui";

export const Icon = Schema.Struct({
  name: Schema.String,
  /** A PNG in Base64. */
  png: Schema.String,
});
export interface Icon extends Schema.Schema.Type<typeof Icon> {}

const IconFile = Schema.Struct({
  name: Schema.String,
  icons: Schema.Array(Icon),
});
export interface IconFile extends Schema.Schema.Type<typeof IconFile> {}

const files = import.meta.glob<unknown>(
  "../../../site/src/assets/*-icons*.json",
  { import: "default" },
);

const readFile = Schema.decodeUnknownEffect(
  Schema.Record(
    Schema.String,
    Schema.Union([Schema.String, Schema.Struct({ data: Schema.String })]),
  ),
);

const readIcons = Effect.forEach(
  Record.toEntries(files),
  ([path, load]) =>
    Effect.promise(load).pipe(
      Effect.flatMap(readFile),
      Effect.orDie,
      Effect.map((file) => ({
        name: path.slice(path.lastIndexOf("/") + 1, -".json".length),
        icons: Object.entries(file).map(([name, icon]) => ({
          name,
          png: typeof icon === "string" ? icon : icon.data,
        })),
      })),
    ),
  { concurrency: "unbounded" },
);

/** The game's icons as the website has them, read when this app is built. */
export class GetIcons extends Query.Service<GetIcons>()("GetIcons", {
  success: Schema.Array(IconFile),
  staleTime: "Infinity",
  server: false,
}) {
  static readonly layer = this.toLayer(() => readIcons);
}
