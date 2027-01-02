import { adminRpc } from "@runeprofile/api/testing";
import type { AdminRpc } from "@runeprofile/contract/admin-rpc";

import type { Bindings } from "../platform/env.ts";
import { AUDIENCE, EMAIL, TEAM } from "./tokens.ts";

/** All that is outside our code and our database. */
export const newOutside = () => ({
  kv: new Map<string, string>(),
  files: new Map<string, string>(),
  /** What the real API was asked to do for us. */
  asked: new Array<keyof AdminRpc>(),
  /** Makes the API lose its answer after it did what we asked. */
  losesAnswers: false,
  /** What is sent to other sites. */
  requests: new Array<Request>(),
  answer: (() => new Response("", { status: 500 })) as (
    request: Request,
  ) => Response,
});
export type Outside = ReturnType<typeof newOutside>;

const bytesOf = (text: string) => new TextEncoder().encode(text).buffer;

const readFrom = (
  saved: ReadonlyMap<string, string>,
): Bindings["KV"]["get"] => {
  function get(key: string): Promise<string | null>;
  function get(
    keys: Array<string>,
  ): Promise<ReadonlyMap<string, string | null>>;
  async function get(
    asked: string | Array<string>,
  ): Promise<string | null | ReadonlyMap<string, string | null>> {
    if (typeof asked === "string") return saved.get(asked) ?? null;
    if (asked.length > 100) throw new Error("At most 100 keys at once");
    return new Map(asked.map((key) => [key, saved.get(key) ?? null]));
  }
  return get;
};

export const bindingsOf = (
  outside: Outside,
  connectionString: string,
): Bindings => {
  const KV: Bindings["KV"] = {
    get: readFrom(outside.kv),
    put: async (key, value) => void outside.kv.set(key, value),
    delete: async (key) => void outside.kv.delete(key),
    list: async ({ prefix, limit }) => ({
      keys: [...outside.kv.keys()]
        .filter((name) => name.startsWith(prefix))
        .slice(0, limit)
        .map((name) => ({ name })),
    }),
  };
  const BUCKET = {
    // Nobody has a model that can be drawn.
    head: async () => null,
    get: async (key: string) => {
      const text = outside.files.get(key);
      return text === undefined
        ? null
        : { arrayBuffer: async () => bytesOf(text) };
    },
    put: async (key: string, bytes: ArrayBuffer | Uint8Array) =>
      void outside.files.set(key, new TextDecoder().decode(bytes)),
    delete: async (keys: string | ReadonlyArray<string>) =>
      [keys].flat().forEach((key) => outside.files.delete(key)),
  };
  const api = adminRpc(connectionString, { KV, BUCKET });
  const recorded = async <A>(name: keyof AdminRpc, done: Promise<A>) => {
    outside.asked.push(name);
    const answer = await done.catch((error: unknown) =>
      Promise.reject(Object.assign(Object(error), { remote: true })),
    );
    if (outside.losesAnswers) throw new Error("Network connection lost.");
    return answer;
  };
  return {
    ACCESS_TEAM_DOMAIN: TEAM,
    ACCESS_APP_AUD: AUDIENCE,
    ADMIN_EMAIL: EMAIL,
    API_URL: "https://api.example.com",
    DISCORD_CHANNEL_ID: "1",
    HYPERDRIVE: { connectionString },
    KV,
    BUCKET,
    API_ADMIN: {
      listResendChannels: (id) =>
        recorded("listResendChannels", api.listResendChannels(id)),
      resendActivities: (resend) =>
        recorded("resendActivities", api.resendActivities(resend)),
      banAccount: (ban) => recorded("banAccount", api.banAccount(ban)),
      updateAccount: (update) =>
        recorded("updateAccount", api.updateAccount(update)),
      deleteAccount: (id) => recorded("deleteAccount", api.deleteAccount(id)),
      giveName: (grant) => recorded("giveName", api.giveName(grant)),
      checkName: (id) => recorded("checkName", api.checkName(id)),
      checkClanOwner: (candidate) =>
        recorded("checkClanOwner", api.checkClanOwner(candidate)),
      giveClan: (grant) => recorded("giveClan", api.giveClan(grant)),
      denyClanClaim: (denial) =>
        recorded("denyClanClaim", api.denyClanClaim(denial)),
      takeClanBack: (takeover) =>
        recorded("takeClanBack", api.takeClanBack(takeover)),
      giveClanNameBack: (request) =>
        recorded("giveClanNameBack", api.giveClanNameBack(request)),
      setClanBlocked: (block) =>
        recorded("setClanBlocked", api.setClanBlocked(block)),
      drawFace: (name) => recorded("drawFace", api.drawFace(name)),
    },
    ASSETS: {
      fetch: async (request) =>
        request.url.endsWith("/assets/index.js")
          ? new Response("the browser's code")
          : new Response(null, { status: 404 }),
    },
  };
};
