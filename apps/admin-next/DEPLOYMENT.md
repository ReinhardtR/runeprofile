# Deploying the admin app

Cloudflare builds and deploys it after a push to `main`, from
`/apps/admin-next`: `pnpm build`, then `pnpm exec wrangler deploy`. By hand, after
`pnpm exec wrangler login`, it is the same two commands.

It has no secrets. The database comes from the `HYPERDRIVE` binding, and the
`ACCESS_*` settings in `wrangler.jsonc` only say what to check.

## The day it takes the place of the old one

Change the root folder of the Cloudflare build that exists, from `/apps/admin` to
`/apps/admin-next`. Don't connect a second build: every push would deploy both
admins, one over the other. Then delete `apps/admin/.env` from every computer.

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
