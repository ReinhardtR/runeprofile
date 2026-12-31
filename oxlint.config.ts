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
  "apps/site/built/**",
  "{apps,packages}/*/scripts/**",
];

const BLOCKED_STORAGE =
  "A browser can block or fill it up, and then this throws. Only src/browser/storage.ts may touch it.";

const LAYER_STORAGE = {
  object: "KeyValueStore",
  property: "layerStorage",
  message: BLOCKED_STORAGE,
};

const SHARED_WORK =
  "On Cloudflare a request can't wait for what another one started. Fine in what only the browser runs.";

/** They look like the game, or like Discord. */
const OWN_LOOK = [
  "apps/site/src/{profile,collection-log}/**",
  "apps/site/src/components/{game-select,progress-bar}.ts",
  "apps/site/src/info/discord-bot-page.ts",
];

/** All of these let several fibers wait for the same work. */
const SHARES_WORK = [
  ["Cache", "make"],
  ["Cache", "makeWith"],
  ["ScopedCache", "make"],
  ["ScopedCache", "makeWith"],
  ["Effect", "cached"],
  ["Effect", "cachedWithTTL"],
  ["Effect", "cachedInvalidateWithTTL"],
].map(([object, property]) => ({ object, property, message: SHARED_WORK }));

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
      files: [
        "apps/site/src/**",
        "apps/admin-next/src/**",
        "packages/ui/src/**",
      ],
      rules: {
        "runeprofile/definitions-at-module-level": "error",
        "runeprofile/keyed-child-in-list": "error",
        "runeprofile/nested-list-key": "error",
        "runeprofile/no-browser-globals-in-render": "error",
        "runeprofile/no-dangling-expect": "error",
        "runeprofile/no-duplicate-mount": "error",
        "runeprofile/no-hardcoded-route": "error",
        "runeprofile/no-index-key": "error",
        "runeprofile/no-model-spread": "error",
        "runeprofile/no-module-level-mutable-state": "error",
        "runeprofile/no-noop-message": "error",
        "runeprofile/no-overridden-kit-attributes": "error",
        "runeprofile/no-raw-event-attribute": "error",
        "runeprofile/no-whole-search-key": "error",
        "runeprofile/pointer-leaves": "error",
        "runeprofile/prefer-message-constructor": "error",
        "eslint/no-restricted-globals": [
          "error",
          { name: "localStorage", message: BLOCKED_STORAGE },
          { name: "sessionStorage", message: BLOCKED_STORAGE },
        ],
        "eslint/no-restricted-properties": [
          "error",
          LAYER_STORAGE,
          ...SHARES_WORK,
        ],
      },
    },
    {
      files: ["apps/site/src/**"],
      rules: {
        "eslint/no-restricted-properties": [
          "error",
          LAYER_STORAGE,
          {
            object: "Component",
            property: "lazy",
            message:
              "The server has to load every part before its first visitor. Use `page` or `lazyPart` of src/browser.",
          },
          ...SHARES_WORK,
        ],
      },
    },
    {
      files: ["apps/site/src/**", "apps/admin-next/src/**"],
      excludeFiles: OWN_LOOK,
      rules: { "runeprofile/only-theme-look": "error" },
    },
    {
      files: ["apps/site/src/browser/{storage,lazy-part}.ts"],
      rules: {
        "eslint/no-restricted-globals": "off",
        "eslint/no-restricted-properties": "off",
      },
    },
    {
      files: ["**/*.test.ts", "**/testing/**"],
      rules: {
        "typescript/consistent-type-assertions": "off",
        "effecttsgo/global-date": "off",
        "effecttsgo/sql-tagged-row-type-to-sql-schema": "off",
        // A test makes its own component, and draws it once.
        "runeprofile/definitions-at-module-level": "off",
        // The constructors of a component's own messages are private to it.
        "runeprofile/prefer-message-constructor": "off",
      },
    },
  ],
});
