# Deploying the admin app

Cloudflare builds and deploys it after a push to `main`, from `/apps/admin`:
`pnpm build`, then `pnpm exec wrangler deploy`. By hand, after
`pnpm exec wrangler login`, it is the same two commands.

It has no secrets. The database comes from the `HYPERDRIVE` binding, and the
`ACCESS_*` settings in `wrangler.jsonc` only say what to check.

## The day it takes the place of the old one

It takes the folder, the worker (`runeprofile-admin`) and the domain of the old
one. The last commit before that day deletes `apps/admin` and renames
`apps/admin-next` to `apps/admin`, together with every line of
`git grep admin-next`, and runs `pnpm install` for the lockfile. In
`oxlint.config.ts` `apps/admin/**` also goes from `ignorePatterns`, or nothing of
the admin is checked anymore. No code changes.

Right before that push, in the dashboard under Workers & Pages →
`runeprofile-admin` → Settings → Build:

- **Build command**: `pnpm build`. It was `npx opennextjs-cloudflare build`.
  Change it before the push and not after it: `npx` downloads what isn't
  installed anymore, and runs it.
- **Deploy command**: `pnpm exec wrangler deploy`, for the same reason. It was
  `npx wrangler deploy`.
- **Root directory**: stays `/apps/admin`.
- **Build watch paths**, if there are any: the admin is also made of
  `apps/site/src/assets`, `packages` and `pnpm-lock.yaml`.
- **Variables**: `NODE_VERSION` is 24 or higher, as in the `package.json` at the
  root. The ones of the old app can go.

Don't connect a second build: every push would deploy the admin twice. Builds of
other branches are off, or have these commands too. Don't use the admin until
the API is deployed as well: some buttons need methods that only its new
`AdminRpc` has.

Git leaves files that it doesn't know: delete `apps/admin/.env`, `.next` and
`.open-next` from every computer.

## After deploying

- In a private window <https://admin.runeprofile.com> shows the login of
  Cloudflare Access, not the app.
- Another email address gets no code.
- With the right one the app opens and shows what waits.
- `curl -sI https://admin.runeprofile.com` redirects to
  `runeprofile.cloudflareaccess.com`.
- `runeprofile-admin.<account>.workers.dev` doesn't exist.

## Cutting off access

Zero Trust → Access → Applications → RuneProfile Admin → revoke the sessions.
Don't remove or turn off the application: it is the outer door. To close the admin
completely, remove the domain from the Worker, or deploy with another
`ACCESS_APP_AUD`.

## Making the login again

Everything below exists. It is for when it's gone.

1. Zero Trust, team `runeprofile`: only **One-time PIN** as a login method.
2. Access → Applications → Add → Self-hosted, for `admin.runeprofile.com`, with
   sessions of 24 hours and one policy: **Allow**, with only the email in
   `ADMIN_EMAIL`.
3. Copy its audience tag to `ACCESS_APP_AUD`, and the team's domain to
   `ACCESS_TEAM_DOMAIN`.
