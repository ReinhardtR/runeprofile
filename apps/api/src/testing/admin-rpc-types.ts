import type { AdminRpc } from "@runeprofile/contract/admin-rpc";

/** Without the types of a Worker, which clash with those of a browser. */
export declare const adminRpc: (
  databaseUrl: string,
  bindings: { readonly KV: unknown; readonly BUCKET: unknown },
) => AdminRpc;
