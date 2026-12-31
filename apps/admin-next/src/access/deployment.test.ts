import { assert, it } from "@effect/vitest";
import { Schema } from "effect";

import viteConfig from "../../vite.config.ts?raw";
import text from "../../wrangler.jsonc?raw";
import { AccessConfig } from "./access-config.ts";

const config = JSON.parse(
  text.replace(/^\s*\/\/.*$/gm, "").replace(/,(?=\s*[}\]])/g, ""),
);

it("is only reachable at the address behind Cloudflare Access", () => {
  const { assets, preview_urls, routes, workers_dev } = config;
  assert.isFalse(workers_dev);
  assert.isFalse(preview_urls);
  assert.deepStrictEqual(routes, [
    { pattern: "admin.runeprofile.com", custom_domain: true },
  ]);
  assert.isTrue(assets.run_worker_first);
  assert.isUndefined(config.route);
  assert.isUndefined(config.env);
});

it("is deployed with a login that can work", () => {
  Schema.decodeUnknownSync(AccessConfig)(config.vars);
  assert.strictEqual(config.main, "src/main.ts");
});

it("uses nothing of production while developing", () => {
  assert.notMatch(text, /"remote"|localConnectionString/);
  assert.match(viteConfig, /remoteBindings: false/);
  assert.match(viteConfig, /command === "serve" && local\(localDatabase\(\)\)/);
});
