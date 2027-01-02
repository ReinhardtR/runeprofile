import { WorkerEntrypoint, env } from "cloudflare:workers";

import type * as Contract from "@runeprofile/contract/admin-rpc";

import * as App from "./app.ts";

const app = App.make(env);

/** It has no URL: only a worker that binds to it can call it. */
export class AdminRpc
  extends WorkerEntrypoint<Env>
  implements Contract.AdminRpc
{
  listResendChannels(accountId: string) {
    return app.admin.listResendChannels(accountId);
  }
  resendActivities(
    resend: Parameters<Contract.AdminRpc["resendActivities"]>[0],
  ) {
    return this.#finish(app.admin.resendActivities(resend));
  }
  banAccount(ban: Parameters<Contract.AdminRpc["banAccount"]>[0]) {
    return this.#finish(app.admin.banAccount(ban));
  }
  updateAccount(update: Parameters<Contract.AdminRpc["updateAccount"]>[0]) {
    return this.#finish(app.admin.updateAccount(update));
  }
  deleteAccount(accountId: string) {
    return this.#finish(app.admin.deleteAccount(accountId));
  }
  giveName(grant: Parameters<Contract.AdminRpc["giveName"]>[0]) {
    return this.#finish(app.admin.giveName(grant));
  }
  checkName(accountId: string) {
    return app.admin.checkName(accountId);
  }
  checkClanOwner(
    candidate: Parameters<Contract.AdminRpc["checkClanOwner"]>[0],
  ) {
    return app.admin.checkClanOwner(candidate);
  }
  giveClan(grant: Parameters<Contract.AdminRpc["giveClan"]>[0]) {
    return this.#finish(app.admin.giveClan(grant));
  }
  denyClanClaim(denial: Parameters<Contract.AdminRpc["denyClanClaim"]>[0]) {
    return this.#finish(app.admin.denyClanClaim(denial));
  }
  takeClanBack(takeover: Parameters<Contract.AdminRpc["takeClanBack"]>[0]) {
    return this.#finish(app.admin.takeClanBack(takeover));
  }
  giveClanNameBack(
    request: Parameters<Contract.AdminRpc["giveClanNameBack"]>[0],
  ) {
    return this.#finish(app.admin.giveClanNameBack(request));
  }
  setClanBlocked(block: Parameters<Contract.AdminRpc["setClanBlocked"]>[0]) {
    return this.#finish(app.admin.setClanBlocked(block));
  }
  drawFace(username: string) {
    return this.#finish(app.admin.drawFace(username));
  }

  /** Also when the admin stops waiting for it. */
  #finish<A>(work: Promise<A>) {
    this.ctx.waitUntil(work);
    return work;
  }
}

export default {
  fetch: (request, _env, work) => app.fetch(request, work),
  scheduled: (event) => app.scheduled(event),
} satisfies ExportedHandler<Env>;
