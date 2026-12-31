import { DateTime, Effect, Option, Schema } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Command } from "effect/ui";

const SiteAlert = Schema.Struct({
  id: Schema.String,
  variant: Schema.Literals(["info", "warning", "destructive", "success"]),
  title: Schema.String,
  text: Schema.String,
  firstDay: Schema.String,
  lastDay: Schema.String,
});
export const SiteAlerts = Schema.Array(SiteAlert);
export type SiteAlerts = typeof SiteAlerts.Type;

/** Announcements for everyone. The days are UTC. */
export const ALERTS: SiteAlerts = [
  {
    id: "combat-achievement-tracking-2026-05",
    variant: "info",
    title: "Improved Combat Achievement Tracking",
    text: "RuneProfile now tracks all combat achievement tasks individually, and calculates your tier based on points. Click the CA tab on a profile to see all tasks.",
    firstDay: "2026-05-14",
    lastDay: "2026-05-28",
  },
];

const KEY = "dismissed-alerts";
const dismissed = Effect.map(
  KeyValueStore.KeyValueStore,
  KeyValueStore.toSchemaStore(Schema.Array(Schema.String)),
);

/** What was dismissed on earlier visits, if that can be read. */
const savedIn = (store: Effect.Success<typeof dismissed>) =>
  store.get(KEY).pipe(
    Effect.map(Option.getOrElse((): ReadonlyArray<string> => [])),
    Effect.orElseSucceed((): ReadonlyArray<string> => []),
  );

/** The alerts of today that the visitor didn't close, out of `alerts`. */
export const openAlerts = Effect.fn("openAlerts")(function* (
  alerts: SiteAlerts,
) {
  const today = DateTime.formatIsoDateUtc(yield* DateTime.now);
  const current = alerts.filter(
    ({ firstDay, lastDay }) => firstDay <= today && today <= lastDay,
  );
  const store = yield* dismissed;
  const saved = yield* savedIn(store);
  const ids = saved.filter((id) => current.some((alert) => alert.id === id));
  if (ids.length < saved.length) yield* Effect.ignore(store.set(KEY, ids));
  return current.filter(({ id }) => !ids.includes(id));
});

export class DismissAlert extends Command.Service<DismissAlert>()(
  "DismissAlert",
  { args: { id: Schema.String } },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = yield* dismissed;
      return Effect.fnUntraced(function* ({ id }) {
        yield* store.set(KEY, [...(yield* savedIn(store)), id]);
      }, Effect.ignore());
    }),
  );
}
