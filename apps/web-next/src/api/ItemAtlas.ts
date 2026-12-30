import { Schema } from "effect";

/** Every collection log icon on one image, and where each icon is on it. */
export const ItemAtlas = Schema.Struct({
  atlas: Schema.String,
  cellWidth: Schema.Number,
  cellHeight: Schema.Number,
  icons: Schema.Record(
    Schema.String,
    Schema.Tuple([Schema.Number, Schema.Number]),
  ),
});
export interface ItemAtlas extends Schema.Schema.Type<typeof ItemAtlas> {}
