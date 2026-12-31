import { Context, Effect, Layer, Predicate } from "effect";

import type { AdminRpc } from "@runeprofile/contract/admin-rpc";

import { NotDone } from "../api/not-done.ts";
import { Env } from "./env.ts";

type Calls = {
  readonly [Name in keyof AdminRpc]: (
    input: Parameters<AdminRpc[Name]>[0],
  ) => Effect.Effect<Awaited<ReturnType<AdminRpc[Name]>>, NotDone>;
};

/** What the API does for us, by its own rules. It fails with why. */
export class ApiRpc extends Context.Service<ApiRpc, Calls>()(
  "runeprofile/admin/ApiRpc",
) {
  static readonly layer = Layer.effect(
    ApiRpc,
    Effect.gen(function* () {
      const { API_ADMIN: api } = yield* Env;

      const call =
        <Input, A>(name: string, send: (input: Input) => Promise<A>) =>
        (input: Input) =>
          Effect.tryPromise({
            try: () => send(input),
            catch: (error) =>
              new NotDone({
                message: Predicate.isError(error)
                  ? error.message
                  : "The API gave no reason.",
              }),
          }).pipe(Effect.withSpan(`ApiRpc.${name}`));

      return ApiRpc.of({
        // A binding is a proxy: a method loses its way without it.
        listResendChannels: call("listResendChannels", (id: string) =>
          api.listResendChannels(id),
        ),
        resendActivities: call(
          "resendActivities",
          (resend: Parameters<AdminRpc["resendActivities"]>[0]) =>
            api.resendActivities(resend),
        ),
        banAccount: call(
          "banAccount",
          (ban: Parameters<AdminRpc["banAccount"]>[0]) => api.banAccount(ban),
        ),
        updateAccount: call(
          "updateAccount",
          (update: Parameters<AdminRpc["updateAccount"]>[0]) =>
            api.updateAccount(update),
        ),
        deleteAccount: call("deleteAccount", (id: string) =>
          api.deleteAccount(id),
        ),
        giveName: call(
          "giveName",
          (grant: Parameters<AdminRpc["giveName"]>[0]) => api.giveName(grant),
        ),
        checkName: call("checkName", (id: string) => api.checkName(id)),
        drawFace: call("drawFace", (name: string) => api.drawFace(name)),
      });
    }),
  );
}
