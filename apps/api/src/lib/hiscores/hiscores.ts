import { Context, Data, Effect, Layer } from "effect";
import { z } from "zod";

import {
  HISCORE_LEADERBOARDS,
  HiscoreData,
  HiscoreLeaderboardKey,
  SKILLS,
} from "@runeprofile/runescape";

import { fetchJson } from "~/lib/fetch-json";

/** Not on them, or so they say: they are wrong about this at times. */
export class NotOnHiscores extends Data.TaggedError("NotOnHiscores") {}
/** No answer, or one we can't read. Says nothing about the player. */
export class HiscoresDown extends Data.TaggedError("HiscoresDown") {}

const answerSchema = z.object({
  skills: z.array(z.object({ name: z.string(), xp: z.number() })),
  activities: z.array(z.object({ name: z.string(), score: z.number() })),
});

export class Hiscores extends Context.Service<
  Hiscores,
  {
    lookUp(
      username: string,
      leaderboard: HiscoreLeaderboardKey,
    ): Effect.Effect<HiscoreData, NotOnHiscores | HiscoresDown>;
  }
>()("runeprofile/Hiscores") {
  static readonly layer = Layer.succeed(Hiscores, {
    lookUp: Effect.fnUntraced(function* (
      username: string,
      leaderboard: HiscoreLeaderboardKey,
    ) {
      const answer = yield* Effect.promise(() =>
        fetchJson<HiscoreData>(
          `${HISCORE_LEADERBOARDS[leaderboard].url}?player=${encodeURIComponent(username)}`,
        ),
      );
      if (answer === null) return yield* new NotOnHiscores();
      if (answer === "unavailable" || !answerSchema.safeParse(answer).success)
        return yield* new HiscoresDown();
      // A skill we know that isn't there means they changed. Better to stop
      // than to guess.
      const names = new Set(answer.skills.map((skill) => skill.name));
      if (!SKILLS.every((skill) => names.has(skill)))
        return yield* new HiscoresDown();
      return answer;
    }),
  });
}
