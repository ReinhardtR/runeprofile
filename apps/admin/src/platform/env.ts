import { Context } from "effect";

import type { AdminRpc } from "@runeprofile/contract/admin-rpc";

export interface Bindings {
  readonly ACCESS_TEAM_DOMAIN?: string;
  readonly ACCESS_APP_AUD?: string;
  readonly ADMIN_EMAIL?: string;
  readonly API_URL: string;
  readonly DISCORD_CHANNEL_ID: string;
  readonly HYPERDRIVE: { readonly connectionString: string };
  readonly KV: {
    readonly get: {
      (key: string): Promise<string | null>;
      /** A hundred at most. */
      (keys: Array<string>): Promise<ReadonlyMap<string, string | null>>;
    };
    readonly put: (key: string, value: string) => Promise<void>;
    readonly delete: (key: string) => Promise<void>;
    readonly list: (options: {
      readonly prefix: string;
      readonly limit: number;
    }) => Promise<{
      readonly keys: ReadonlyArray<{ readonly name: string }>;
    }>;
  };
  readonly BUCKET: {
    readonly get: (key: string) => Promise<{
      readonly arrayBuffer: () => Promise<ArrayBuffer>;
    } | null>;
    readonly delete: (keys: Array<string>) => Promise<void>;
  };
  readonly API_ADMIN: AdminRpc;
  readonly ASSETS: { readonly fetch: (request: Request) => Promise<Response> };
}

export class Env extends Context.Service<Env, Bindings>()(
  "runeprofile/admin/Env",
) {}
