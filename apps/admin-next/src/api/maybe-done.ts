import { Schema } from "effect";

/** It was asked for, and we never heard whether it happened. */
export class MaybeDone extends Schema.TaggedError<MaybeDone>()(
  "MaybeDone",
  { message: Schema.String },
  { httpApiStatus: 500 },
) {}
