import { env } from "cloudflare:workers";
import { Effect, Schema } from "effect";

import { AccountId, StoredAccountType } from "@runeprofile/domain/account";
import { Activity } from "@runeprofile/domain/activity";

import * as App from "../../../../../apps/api-next/src/app.ts";
import { ActivityMessages } from "../../../../../apps/api-next/src/discord/activity-messages.ts";
import { Background } from "../../../../../apps/api-next/src/platform/background.ts";

const News = Schema.Struct({
  accountId: AccountId,
  username: Schema.String,
  accountType: StoredAccountType,
  clanName: Schema.NullOr(Schema.String),
  activities: Schema.Array(Activity),
});

const app = App.make(env);

let news: typeof News.Type | undefined;
/** Made once, like the API itself: that takes a few milliseconds. */
const teller = App.make(env, {
  news: [
    {
      what: "Telling Discord",
      run: Effect.gen(function* () {
        const activityMessages = yield* ActivityMessages;
        const background = yield* Background;
        if (news === undefined) return;
        yield* background.run("Telling Discord", activityMessages.post(news));
      }),
    },
  ],
});

/** The new API, and `/news` to tell Discord what a player did. */
export default {
  ...app,
  fetch: async (request, _env, work) => {
    if (new URL(request.url).pathname !== "/news") {
      return app.fetch(request, work);
    }
    news = Schema.decodeUnknownSync(News)(await request.json());
    work.waitUntil(teller.scheduled({ cron: "news" }));
    return new Response();
  },
} satisfies ExportedHandler<Env>;
