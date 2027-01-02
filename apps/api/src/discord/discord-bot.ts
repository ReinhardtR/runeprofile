import { Context, type Redacted } from "effect";

/** Which bot of ours we are. There is one to develop with too. */
export class DiscordBot extends Context.Service<
  DiscordBot,
  {
    readonly applicationId: string;
    /** What Discord signs commands with, in hex. */
    readonly publicKey: string;
    readonly token: Redacted.Redacted;
  }
>()("runeprofile/DiscordBot") {}

/** The bot that everyone uses. */
export const isPublicBot = (applicationId: string) =>
  applicationId === "1265357157176705034";
