import { Effect, Schema } from "effect";
import {
  Log,
  LogLevel,
  Miniflare,
  Response,
  convertV4MiniflareOptions,
} from "miniflare";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  unstable_getMiniflareWorkerOptions as optionsOf,
  unstable_readConfig as readConfig,
} from "wrangler";

import { TOKEN_HEADER } from "../src/access/check-access.ts";
import { AUDIENCE, EMAIL, type Keys, TEAM } from "../src/testing/tokens.ts";

export const DIST = join(import.meta.dirname, "../dist");
const SERVER = join(DIST, "server");

const NO_DATABASE = "postgresql://nobody:nobody@127.0.0.1:1/nothing";

const config = readConfig({ config: join(SERVER, "wrangler.json") });

/** What would be deployed: the settings are in it too. */
const { workerOptions } = optionsOf({
  ...config,
  hyperdrive: config.hyperdrive.map((database: object) => ({
    ...database,
    localConnectionString: NO_DATABASE,
  })),
});

export const deployed = Schema.decodeUnknownSync(
  Schema.Struct({
    ACCESS_TEAM_DOMAIN: Schema.String,
    ACCESS_APP_AUD: Schema.String,
    ADMIN_EMAIL: Schema.String,
  }),
)(workerOptions.bindings);

const forTests = {
  ACCESS_TEAM_DOMAIN: TEAM,
  ACCESS_APP_AUD: AUDIENCE,
  ADMIN_EMAIL: EMAIL,
};

const modules = ["index.js", "assets/*.js"]
  .flatMap((files) => globSync(files, { cwd: SERVER }))
  .map((path) => ({
    type: "ESModule" as const,
    path,
    contents: readFileSync(join(SERVER, path)),
  }));

const API = `
  import { WorkerEntrypoint } from "cloudflare:workers";
  export class AdminRpc extends WorkerEntrypoint {
    drawFace() { return new Uint8Array([137, 80, 78, 71]); }
    async banAccount({ note }) {
      if (note === null) throw new Error("Account not found.");
      await new Promise(() => {});
    }
  }
  export default { fetch: () => new Response(null, { status: 404 }) };
`;

/** The built admin. Nothing it asks for leaves this computer. */
export const builtAdmin = Effect.fnUntraced(function* ({
  databaseUrl = NO_DATABASE,
  keys,
  settings = forTests,
}: {
  readonly databaseUrl?: string;
  /** Those Cloudflare Access has, or none when it can't be reached. */
  readonly keys: Keys | undefined;
  readonly settings?: Readonly<Record<string, string>>;
}) {
  const asked: Array<string> = [];
  const admin = yield* Effect.acquireRelease(
    Effect.sync(
      () =>
        new Miniflare(
          convertV4MiniflareOptions({
            workers: [
              {
                ...workerOptions,
                name: "admin",
                modules,
                bindings: { API_URL: "https://api.example.com", ...settings },
                hyperdrives: { HYPERDRIVE: databaseUrl },
                serviceBindings: {
                  API_ADMIN: { name: "api", entrypoint: "AdminRpc" },
                },
                outboundService: ({ url }) => {
                  asked.push(url);
                  return keys !== undefined && url.endsWith("/access/certs")
                    ? Response.json({ keys: [keys.publicKey] })
                    : new Response(null, { status: 503 });
                },
              },
              {
                name: "api",
                compatibilityDate: "2026-07-23",
                modules: [{ type: "ESModule", path: "api.js", contents: API }],
              },
            ],
            telemetry: { enabled: false },
            log: new Log(LogLevel.NONE),
            handleStructuredLogs: () => {},
          }),
        ),
    ),
    (admin) => Effect.promise(() => admin.dispose()),
  );
  const url = yield* Effect.promise(() => admin.ready);
  const send = Effect.fnUntraced(function* (
    path: string,
    token?: string,
    {
      body,
      headers = {},
      method = "GET",
      origin = url.origin,
    }: {
      readonly body?: unknown;
      readonly headers?: Readonly<Record<string, string>>;
      readonly method?: string;
      readonly origin?: string;
    } = {},
  ) {
    const response = yield* Effect.promise(() =>
      admin.dispatchFetch(`${origin}${path}`, {
        method,
        redirect: "manual",
        body: body === undefined ? null : JSON.stringify(body),
        headers: {
          origin,
          "content-type": "application/json",
          ...(token !== undefined && { [TOKEN_HEADER]: token }),
          ...headers,
        },
      }),
    );
    const text = yield* Effect.promise(() => response.text());
    return { status: response.status, headers: response.headers, text };
  });
  return { asked, send };
});
