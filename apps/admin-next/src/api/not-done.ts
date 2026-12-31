import { Schema } from "effect";

/** Why nothing was done, to show to the admin. */
export class NotDone extends Schema.TaggedError<NotDone>()(
  "NotDone",
  { message: Schema.String },
  { httpApiStatus: 409 },
) {}

export const notDone = (message: string) => new NotDone({ message });
