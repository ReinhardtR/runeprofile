import { Cause, Effect, Schema } from "effect";

import {
  AccountUpdate,
  type AdminRpc,
  NameGrant,
  NewBan,
  Resend,
} from "@runeprofile/contract/admin-rpc";
import { AccountId } from "@runeprofile/domain/account";

import { Admin, NotDone } from "./admin.ts";

const UNEXPECTED = new NotDone({
  message: "Something unexpected went wrong. The log says what.",
});

/** Only an `Error` of the language itself keeps its message between workers. */
const withMessage = ({ message }: Error) => Promise.reject(new Error(message));

/** The admin calls these from another worker, with whatever it likes. */
export const make = (
  run: <A>(work: Effect.Effect<A, NotDone, Admin>) => Promise<A>,
): AdminRpc => {
  const call =
    <Input, A>(
      Request: Schema.Codec<Input, unknown>,
      use: (
        admin: Admin["Service"],
        input: Input,
      ) => Effect.Effect<A, { readonly message: string }>,
    ) =>
    (input: unknown) =>
      run(
        Schema.decodeUnknownEffect(Request)(input).pipe(
          Effect.flatMap((request) =>
            Admin.use((admin) => use(admin, request)),
          ),
          Effect.mapError(({ message }) => new NotDone({ message })),
          Effect.catchDefect((defect) =>
            Effect.andThen(
              Effect.logError("A call of the admin failed", Cause.die(defect)),
              Effect.fail(UNEXPECTED),
            ),
          ),
        ),
      ).catch(withMessage);

  return {
    listResendChannels: call(AccountId, (admin, id) =>
      admin.listResendChannels(id),
    ),
    resendActivities: call(Resend, (admin, resend) =>
      admin.resendActivities(resend),
    ),
    banAccount: call(NewBan, (admin, ban) => admin.banAccount(ban)),
    updateAccount: call(AccountUpdate, (admin, update) =>
      admin.updateAccount(update),
    ),
    deleteAccount: call(AccountId, (admin, id) => admin.deleteAccount(id)),
    giveName: call(NameGrant, (admin, grant) => admin.giveName(grant)),
    checkName: call(AccountId, (admin, id) => admin.checkName(id)),
    drawFace: call(Schema.NonEmptyString, (admin, name) =>
      admin.drawFace(name),
    ),
  };
};
