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

/** The alerts of today that the visitor didn't close, out of `alerts`. */
export const openAlerts = Effect.fn("openAlerts")(
  function* (alerts: SiteAlerts) {
    const today = DateTime.formatIsoDateUtc(yield* DateTime.now);
    const current = alerts.filter(
      ({ firstDay, lastDay }) => firstDay <= today && today <= lastDay,
    );
    const store = yield* dismissed;
    const saved = Option.getOrElse(yield* store.get(KEY), () => []);
    const ids = saved.filter((id) => current.some((alert) => alert.id === id));
    if (ids.length < saved.length) yield* store.set(KEY, ids);
    return current.filter(({ id }) => !ids.includes(id));
  },
  Effect.orElseSucceed((): SiteAlerts => []),
);

export class DismissAlert extends Command.Service<DismissAlert>()(
  "DismissAlert",
  { args: { id: Schema.String } },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = yield* dismissed;
      return Effect.fnUntraced(function* ({ id }) {
        const saved = Option.getOrElse(yield* store.get(KEY), () => []);
        yield* store.set(KEY, [...saved, id]);
      }, Effect.ignore());
    }),
  );
}
