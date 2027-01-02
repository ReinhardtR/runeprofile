# The admin app: security-critical

`admin.runeprofile.com`. It can write to everything in the production database,
the files (R2) and the KV. One person uses it. Every change here is a change to
a security boundary.

## Four layers, each on its own

1. **Cloudflare Access** lets one email address through. It is set in the
   dashboard: [DEPLOYMENT.md](./DEPLOYMENT.md).
2. **The gate** (`src/access/gate.ts`) checks the token of Access before every
   path: pages, files, the API and paths that don't exist.
3. **`AdminOnly`** (`src/access/admin-only.ts`) checks it again on every
   endpoint. It is on the whole contract, so an endpoint without it doesn't
   compile.
4. **No other way in**: one route, no `workers.dev`, no previews. Without the
   right settings, or without the keys of Access, it refuses everyone.

They repeat each other on purpose. Never leave one out because another one is
there.

## Keep it so

- **The only way in without a login is `src/local/main.ts`**, which only
  `vite dev` starts. No flags, headers, addresses or "temporary" switches.
- **Everything goes through `Api`** (`src/api/api.ts`). Don't add routes next to
  it, and nothing that writes with GET.
- **Pages hold no data.** They ask the API once they are open. Never prerender.
- **No account ids in addresses.** They end up in logs. Ids go in the body of a
  POST, and names in the address of a page.
- **Never log** tokens, API keys, connection strings or account ids. A new API
  key is shown once, and only its hash is saved.
- **Never ask for an address that comes from input.** It asks only
  `ACCESS_TEAM_DOMAIN` and `API_URL`. The browser only loads from here, and item
  icons from our CDN: don't loosen the content policy, get it through the API.
- **`API_ADMIN` can post as the bot, ban and delete.** Call it only from an
  endpoint, with ids. What is posted and where comes from the database. After a
  merge a new method can be missing for a minute: `ApiRpc` makes that an error to
  read, not a crash.
- **The API offers the methods of `AdminRpc` only through that binding.** Never
  give one of them a normal address in `apps/api-next`: nothing there checks who
  asks.
- **No `DATABASE_URL`, and no real secrets in `vars`** of `wrangler.jsonc`. The
  database comes from the `HYPERDRIVE` binding.
- **A decision sends along what was on the screen**, and nothing happens when
  that changed since.
- **Production is never used while developing**: no `remote` bindings, and only
  a database on this computer. `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE`
  and the older name with `WRANGLER_` would replace that one, so `vite.config.ts`
  overrules them. Don't use them, also not in a `.env`.
- **Access** has one Allow policy with one email. Never add `Bypass`,
  `Service Auth` or `Everyone`, or another way to log in. Another email changes
  in the policy and in `ADMIN_EMAIL` together.

## What checks it

| Command           | Fails when                                                                                                                                                                                                                             |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`       | an endpoint, page, file or other path answers without the right token; another site can make the browser do or load something; `wrangler.jsonc` opens another way in; a token or key is logged; an action touches rows of someone else |
| `pnpm test:built` | the same login doesn't hold for what `vite build` made, with the settings it is deployed with; the way in for local development is in it; local development uses another database                                                      |
| `pnpm build`      | code for the server or for local development would end up where it shouldn't                                                                                                                                                           |

Run all three after any change here, and `pnpm exec wrangler deploy --dry-run`
after one in `wrangler.jsonc`. A new action gets a test of what it changes in the
whole database (`changesOf`), of a double click and of failing halfway.

The rules of the repository (`AGENTS.md` at the root) hold too.
