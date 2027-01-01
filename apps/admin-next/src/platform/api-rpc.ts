import { Context, Effect, Layer, Predicate } from "effect";

import { type AdminRpc, UNEXPECTED } from "@runeprofile/contract/admin-rpc";

import { MaybeDone } from "../api/maybe-done.ts";
import { NotDone, notDone } from "../api/not-done.ts";
import { Env } from "./env.ts";

type Reads = "listResendChannels" | "checkName" | "checkClanOwner" | "drawFace";

type Calls = {
  readonly [Name in keyof AdminRpc]: (
    input: Parameters<AdminRpc[Name]>[0],
  ) => Effect.Effect<
    Awaited<ReturnType<AdminRpc[Name]>>,
    Name extends Reads ? NotDone : NotDone | MaybeDone
  >;
};

const messageOf = (error: unknown) =>
  Predicate.isError(error) ? error.message : "The API gave no reason.";

/** Cloudflare marks what the API threw itself. Else its answer got lost. */
const isRefusal = (error: unknown) =>
  Predicate.hasProperty(error, "remote") &&
  error.remote === true &&
  messageOf(error) !== UNEXPECTED;

/** What the API does for us, by its own rules. It fails with why. */
export class ApiRpc extends Context.Service<ApiRpc, Calls>()(
  "runeprofile/admin/ApiRpc",
) {
  static readonly layer = Layer.effect(
    ApiRpc,
    Effect.gen(function* () {
      const { API_ADMIN: api } = yield* Env;

      const call =
        <Input, A, E>(
          name: string,
          send: (input: Input) => Promise<A>,
          orElse: (error: unknown) => E,
        ) =>
        (input: Input) =>
          Effect.tryPromise({
            try: () => send(input),
            catch: orElse,
          }).pipe(Effect.withSpan(`ApiRpc.${name}`));
      const read = <Input, A>(
        name: Reads,
        send: (input: Input) => Promise<A>,
      ) => call(name, send, (error) => notDone(messageOf(error)));
      const change = <Input, A>(
        name: Exclude<keyof AdminRpc, Reads>,
        send: (input: Input) => Promise<A>,
      ) =>
        call(name, send, (error) =>
          isRefusal(error)
            ? notDone(messageOf(error))
            : new MaybeDone({ message: messageOf(error) }),
        );

      return ApiRpc.of({
        // A binding is a proxy: a method loses its way without it.
        listResendChannels: read("listResendChannels", (id: string) =>
          api.listResendChannels(id),
        ),
        resendActivities: change(
          "resendActivities",
          (resend: Parameters<AdminRpc["resendActivities"]>[0]) =>
            api.resendActivities(resend),
        ),
        banAccount: change(
          "banAccount",
          (ban: Parameters<AdminRpc["banAccount"]>[0]) => api.banAccount(ban),
        ),
        updateAccount: change(
          "updateAccount",
          (update: Parameters<AdminRpc["updateAccount"]>[0]) =>
            api.updateAccount(update),
        ),
        deleteAccount: change("deleteAccount", (id: string) =>
          api.deleteAccount(id),
        ),
        giveName: change(
          "giveName",
          (grant: Parameters<AdminRpc["giveName"]>[0]) => api.giveName(grant),
        ),
        checkName: read("checkName", (id: string) => api.checkName(id)),
        checkClanOwner: read(
          "checkClanOwner",
          (candidate: Parameters<AdminRpc["checkClanOwner"]>[0]) =>
            api.checkClanOwner(candidate),
        ),
        giveClan: change(
          "giveClan",
          (grant: Parameters<AdminRpc["giveClan"]>[0]) => api.giveClan(grant),
        ),
        denyClanClaim: change(
          "denyClanClaim",
          (denial: Parameters<AdminRpc["denyClanClaim"]>[0]) =>
            api.denyClanClaim(denial),
        ),
        takeClanBack: change(
          "takeClanBack",
          (takeover: Parameters<AdminRpc["takeClanBack"]>[0]) =>
            api.takeClanBack(takeover),
        ),
        giveClanNameBack: change(
          "giveClanNameBack",
          (request: Parameters<AdminRpc["giveClanNameBack"]>[0]) =>
            api.giveClanNameBack(request),
        ),
        setClanBlocked: change(
          "setClanBlocked",
          (block: Parameters<AdminRpc["setClanBlocked"]>[0]) =>
            api.setClanBlocked(block),
        ),
        drawFace: read("drawFace", (name: string) => api.drawFace(name)),
      });
    }),
  );
}
