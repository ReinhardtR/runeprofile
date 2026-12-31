import { Effect, Schema } from "effect";
import { Command, UiSchema } from "effect/ui";

import { AccountId } from "@runeprofile/domain/account";

import { AdminClient } from "../api/admin-client.ts";
import { messageOf } from "../api/api-error.ts";
import { needsALook } from "./needs-a-look.ts";
import { reconciledText } from "./reconciled-text.ts";

export const Handling = Schema.Literals(["reconciled", "dismissed", "gone"]);
export type Handling = typeof Handling.Type;

export const Outcome = UiSchema.TaggedEnum({
  Handled: { handling: Handling, text: Schema.String },
  NeedsALook: { text: Schema.String },
  Failed: { text: Schema.String },
});

/** Handles one if it is an old bug of ours, and leaves it alone if not. */
export class HandleNext extends Command.Service<HandleNext>()(
  "discrepancies/HandleNext",
  {
    args: {
      accountId: AccountId,
      username: Schema.String,
      dismissesOthers: Schema.Boolean,
    },
    success: Outcome,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { discrepancies } = yield* AdminClient;
      return Effect.fnUntraced(
        function* ({ accountId, dismissesOthers, username }) {
          const found = yield* discrepancies.find({ payload: { accountId } });
          if (found === null) {
            const text = `${username} was handled already`;
            return Outcome.Handled({ handling: "gone", text });
          }
          const payload = { accountId, detectedAt: found.detectedAt };
          const reason = needsALook(found);
          if (reason === null) {
            const reconciled = yield* discrepancies.reconcile({ payload });
            const text = `Reconciled ${username}: ${reconciledText(reconciled)}`;
            return Outcome.Handled({ handling: "reconciled", text });
          }
          if (!dismissesOthers) {
            return Outcome.NeedsALook({ text: `${username}: ${reason}` });
          }
          yield* discrepancies.dismiss({ payload });
          const text = `Dismissed ${username}: ${reason}`;
          return Outcome.Handled({ handling: "dismissed", text });
        },
        (effect, { username }) =>
          Effect.catch(effect, (failure) =>
            Effect.succeed(
              Outcome.Failed({ text: `${username}: ${messageOf(failure)}` }),
            ),
          ),
      );
    }),
  );
}
