import { drizzle } from "@runeprofile/db";
import { AccountTypes } from "@runeprofile/runescape";

import app from "../../../../../apps/api/src/index";
import { sendActivityMessages } from "../../../../../apps/api/src/internal/discord/messages/send";

type News = Pick<
  Parameters<typeof sendActivityMessages>[0],
  "accountId" | "clanName" | "activities"
> & { username: string; accountType: number };

/** Today's API, and `/news` to tell Discord what a player did. */
export default {
  ...app,
  fetch: async (request, env, work) => {
    if (new URL(request.url).pathname !== "/news") {
      return app.fetch(request, env, work);
    }
    const { username, accountType, ...news } = await request.json<News>();
    work.waitUntil(
      sendActivityMessages({
        ...news,
        rsn: username,
        accountType: AccountTypes[accountType],
        db: drizzle(env.HYPERDRIVE),
        discordToken: env.DISCORD_TOKEN,
        discordApplicationId: env.DISCORD_APPLICATION_ID,
        bucket: env.BUCKET,
        kv: env.KV,
      }),
    );
    return new Response();
  },
} satisfies ExportedHandler<Env>;
