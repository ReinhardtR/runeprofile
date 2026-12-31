import { Clock, type Duration, Stream } from "effect";
import { Subscription } from "effect/ui";

/** Tells the time right away and after every `interval`. */
export const clock = <Msg>(
  interval: Duration.Input,
  onTick: (now: number) => Msg,
) =>
  Subscription.make(
    "clock",
    Stream.tick(interval).pipe(
      Stream.mapEffect(() => Clock.currentTimeMillis),
      Stream.map(onTick),
    ),
  );
