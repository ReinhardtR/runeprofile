import { NodeRuntime } from "@effect/platform-node";
import { Config, Console, Effect } from "effect";
import { FetchHttpClient } from "effect/http";

import { isPublicBot } from "../src/discord/discord-bot.ts";
import { registerCommands } from "../src/discord/register-commands.ts";

const register = Effect.gen(function* () {
  const applicationId = yield* Config.String("DISCORD_APPLICATION_ID");
  const token = yield* Config.Redacted("DISCORD_TOKEN");
  yield* registerCommands(applicationId, token);
  const bot = isPublicBot(applicationId)
    ? "that everyone uses"
    : "we develop with";
  yield* Console.log(`Registered the commands of the bot ${bot}`);
});

register.pipe(Effect.provide(FetchHttpClient.layer), NodeRuntime.runMain);
