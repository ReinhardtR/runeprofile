import type { AdminRpc } from "@runeprofile/contract/admin-rpc";

import * as App from "../app.ts";
import { envOf } from "../recordings/testing/world.ts";

/** What another worker gets with a binding to this one. */
export const adminRpc = (
  databaseUrl: string,
  bindings: { readonly KV: unknown; readonly BUCKET: unknown },
): AdminRpc => App.make({ ...envOf(databaseUrl), ...bindings } as Env).admin;
