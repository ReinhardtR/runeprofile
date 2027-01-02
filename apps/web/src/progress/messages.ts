import { Schema } from "effect";
import { UiSchema } from "effect/ui";

import { DayRange } from "./days.ts";
import { progressSearch } from "./search.ts";

export const Message = UiSchema.TaggedEnum({
  PickedView: { view: progressSearch.view },
  PickedPeriod: { period: progressSearch.period },
  /** To earlier days, or later ones when it's negative. */
  Stepped: { steps: Schema.Int },
  PickedSeries: { id: Schema.String },
  PickedDays: { days: DayRange },
  /** The calendar goes further back than the graph, which follows. */
  PickedCalendarDay: { day: Schema.Int },
  ClearedDays: {},
  MeasuredGraph: { isAboveScreen: Schema.Boolean },
});
export type Message = typeof Message.Type;
