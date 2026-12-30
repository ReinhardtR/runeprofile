import { Effect, type Redacted, Schema } from "effect";
import { HttpClientRequest } from "effect/http";

import * as DiscordClient from "./discord-client.ts";
import { WATCH } from "./watch-command.ts";

export class CommandsRefused extends Schema.TaggedError<CommandsRefused>()(
  "CommandsRefused",
  { status: Schema.Finite, body: Schema.String },
) {
  override get message() {
    return `Discord refused the commands (${this.status}): ${this.body}`;
  }
}

/** Replaces all commands that Discord shows for a bot. */
export const registerCommands = Effect.fn("registerCommands")(function* (
  applicationId: string,
  token: Redacted.Redacted,
) {
  const http = yield* DiscordClient.make(token);
  const { status, text } = yield* http.execute(
    HttpClientRequest.put(`/applications/${applicationId}/commands`).pipe(
      HttpClientRequest.bodyJsonUnsafe([WATCH]),
    ),
  );
  const body = yield* text;
  if (status >= 300) return yield* new CommandsRefused({ status, body });
}, Effect.timeout("30 seconds"));
