import { Effect, Layer, Option, Schema, Stream } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Command, Subscription } from "effect/ui";

/** On or off choices the browser remembers. The names are in use, keep them. */
export const Flag = Schema.Literals([
  "character-animation",
  "virtual-skill-levels",
  "virtual-total-level",
]);
export type Flag = typeof Flag.Type;

const flags = Effect.map(
  KeyValueStore.KeyValueStore,
  KeyValueStore.toSchemaStore(Schema.Boolean),
);

const load = Effect.fnUntraced(
  function* (flag: Flag) {
    return yield* (yield* flags).get(flag);
  },
  Effect.orElseSucceed(() => Option.none<boolean>()),
);

/** Sends the choice made on an earlier visit, if there is one. */
export const savedFlag = <Msg>(flag: Flag, onLoad: (isOn: boolean) => Msg) =>
  Subscription.make("savedFlag", flag, (flag) =>
    Stream.fromEffect(load(flag)).pipe(
      Stream.flatMap((isOn) =>
        Option.isSome(isOn) ? Stream.succeed(onLoad(isOn.value)) : Stream.empty,
      ),
    ),
  );

export class SaveFlag extends Command.Service<SaveFlag>()("SaveFlag", {
  args: { flag: Flag, isOn: Schema.Boolean },
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = yield* flags;
      return ({ flag, isOn }) => store.set(flag, isOn).pipe(Effect.ignore());
    }),
  );
}

export const settings = Layer.mergeAll(SaveFlag.layer);
