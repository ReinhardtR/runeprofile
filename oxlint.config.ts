import { recommended } from "@effect/tsgo/oxlint-presets";
import { defineConfig } from "oxlint";

/** Only in the files that connect our code to a runtime. */
const EDGES = [
  "apps/*/src/main.ts",
  "apps/*/src/app.ts",
  "apps/*/src/client.ts",
  "packages/twin/src/worker/**",
  "**/*.test.ts",
  "**/testing/**",
  "{apps,packages}/*/scripts/**",
];

export default defineConfig({
  extends: [recommended],
  // The old code, until it is deleted.
  ignorePatterns: [
    "apps/api/**",
    "apps/web/**",
    "apps/admin/**",
    "packages/db/**",
    "packages/runescape/**",
    "packages/image-renderer/**",
    "packages/model-renderer/**",
  ],
  options: { typeAware: true },
  jsPlugins: ["./scripts/lint/src/plugin.ts"],
  rules: {
    "runeprofile/keep-service-name": "error",
    "runeprofile/log-causes": "error",
    "eslint/no-unused-vars": ["error", { ignoreRestSiblings: true }],
    "eslint/no-warning-comments": "error",
    // The Migrator wants its files as 0001_name.
    "unicorn/filename-case": [
      "error",
      { case: "kebabCase", ignore: ["^\\d{4}_[a-z0-9_]+\\.ts$"] },
    ],
    "typescript/no-explicit-any": "error",
    "typescript/no-non-null-assertion": "error",
    "typescript/consistent-type-assertions": [
      "error",
      { assertionStyle: "never" },
    ],
    "effecttsgo/async-function": "error",
    "effecttsgo/new-promise": "error",
    "effecttsgo/global-date": "error",
    "effecttsgo/global-fetch": "error",
    "effecttsgo/global-console": "error",
    "effecttsgo/global-timers": "error",
    "effecttsgo/global-random": "error",
    "effecttsgo/process-env": "error",
    "effecttsgo/global-date-in-effect": "error",
    "effecttsgo/global-fetch-in-effect": "error",
    "effecttsgo/global-console-in-effect": "error",
    "effecttsgo/global-timers-in-effect": "error",
    "effecttsgo/global-random-in-effect": "error",
    "effecttsgo/process-env-in-effect": "error",
    "effecttsgo/sql-tagged-row-type-to-sql-schema": "error",
    // SQL, the HTTP API and the UI are all marked this way.
    "effecttsgo/unstable-api-usage": "off",
    "effecttsgo/experimental-api-usage": "off",
    "effecttsgo/run-effect-inside-effect": "error",
    // Their tags already tell our classes apart.
    "effecttsgo/schema-class-missing-brand": "off",
  },
  overrides: [
    {
      files: EDGES,
      rules: {
        "effecttsgo/async-function": "off",
        "effecttsgo/global-console": "off",
        "effecttsgo/global-console-in-effect": "off",
        "effecttsgo/process-env": "off",
        "effecttsgo/process-env-in-effect": "off",
      },
    },
    {
      files: ["**/*.test.ts", "**/testing/**"],
      rules: {
        "typescript/consistent-type-assertions": "off",
        "effecttsgo/global-date": "off",
        "effecttsgo/sql-tagged-row-type-to-sql-schema": "off",
      },
    },
  ],
});
