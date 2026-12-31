import { eq } from "drizzle-orm";
import { Cause, Data, Effect, Ref, Semaphore } from "effect";

import { Database, accounts, lower } from "@runeprofile/db";
import {
  AccountTypes,
  ActivityEvent,
  getHiscoreLeaderboardForAccountType,
  isPlaceholderUsername,
} from "@runeprofile/runescape";

import { sendActivityMessages } from "~/internal/discord/messages/send";
import { Hiscores } from "~/lib/hiscores/hiscores";
import { judgeHiscores } from "~/lib/hiscores/judge";
import {
  CheckOutcome,
  claimChecks,
  fromTimestamp,
  planChecks,
  planNextCheck,
  requestCheck,
} from "~/lib/hiscores/queue";
import { getMissRetryMinutes } from "~/lib/hiscores/schedule";
import { raiseToHiscores } from "~/lib/hiscores/store";
import { getToday, getTotalsDay } from "~/lib/history/player-history";
import { listSkills } from "~/lib/profiles/player-skills";

/**
 * How many players to look up each minute. The job is off without it. In KV, so
 * it can be changed or stopped without a deploy:
 * `wrangler kv key put --binding KV hiscore-checks-per-minute 60`
 */
const SPEED_KEY = "hiscore-checks-per-minute";
const MAX_PER_MINUTE = 240;

const PAUSE_KEY = "hiscore-checks-paused";
const MAX_PAUSE_MINUTES = 60;
/**
 * This many without an answer in a row, and the job pauses. Also when there
 * were fewer, but nothing else.
 */
const MAX_DOWN_IN_A_ROW = 5;

const DOWN_RETRY_MINUTES = 30;
const HOUR_MS = 3_600_000;
const DAY_MINUTES = 24 * 60;

type JobEnv = Pick<
  Env,
  "KV" | "BUCKET" | "DISCORD_TOKEN" | "DISCORD_APPLICATION_ID"
>;

async function getSpeed(kv: KVNamespace) {
  const speed = Number(await kv.get(SPEED_KEY, { cacheTtl: 60 }));
  return Number.isInteger(speed) && speed > 0
    ? Math.min(speed, MAX_PER_MINUTE)
    : 0;
}

/** For a profile someone opened. Never fails, it's only a nice to have. */
export async function requestHiscoreCheck(
  db: Database,
  kv: KVNamespace,
  username: string,
) {
  try {
    if ((await getSpeed(kv)) > 0) await requestCheck(db, username);
  } catch (error) {
    console.error("Failed to request a hiscore check:", error);
  }
}

/** Once a day. */
export async function planHiscoreChecks(db: Database, kv: KVNamespace) {
  if ((await getSpeed(kv)) > 0) await planChecks(db);
}

/** Each minute. */
export async function runHiscoreChecks(db: Database, env: JobEnv) {
  const speed = await getSpeed(env.KV);
  if (speed === 0) return;
  const pause = await env.KV.get<Pause>(PAUSE_KEY, "json");
  if (pause && pause.until > Date.now()) return;

  const summary = await Effect.runPromise(
    checkPlayers(db, env, speed).pipe(Effect.provide(Hiscores.layer)),
  );
  if (summary.isDown) {
    const minutes = Math.min((pause?.minutes ?? 1) * 2, MAX_PAUSE_MINUTES);
    await env.KV.put(
      PAUSE_KEY,
      JSON.stringify({ until: Date.now() + minutes * 60_000, minutes }),
    );
  } else if (pause && summary.hasAnswered) {
    await env.KV.delete(PAUSE_KEY);
  }
  const { results, isDown } = summary;
  console.log({ event: "hiscore_checks", ...results, isDown });
}

type Pause = { until: number; minutes: number };

export class StoreFailed extends Data.TaggedError("StoreFailed")<{
  cause: unknown;
}> {}

/** A promise that can fail, of the database for example. */
const attempt = <A>(run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new StoreFailed({ cause }) });

type Summary = {
  isDown: boolean;
  hasAnswered: boolean;
  /** How many players had each result. */
  results: Record<string, number>;
};

export const checkPlayers: (
  db: Database,
  env: JobEnv,
  perMinute: number,
) => Effect.Effect<Summary, StoreFailed, Hiscores> = Effect.fnUntraced(
  function* (db: Database, env: JobEnv, perMinute: number) {
    const ids = yield* attempt(() => claimChecks(db, perMinute));
    const run: Run = {
      downInARow: yield* Ref.make(0),
      hasAnswered: yield* Ref.make(false),
      // Drawing cards side by side runs out of memory.
      posting: yield* Semaphore.make(1),
    };
    // One after the other starts, without waiting for the one before it. All
    // within the minute, or it would run into the next run.
    const spacing = 55_000 / perMinute;

    const results = yield* Effect.forEach(
      ids,
      (id, i) =>
        checkPlayer(db, env, id, run).pipe(
          // Also bugs, or one player would stop the others. The claim runs out,
          // so they get another try.
          Effect.catchCause((cause) => {
            console.error(
              "Failed to check a player on the hiscores:",
              Cause.squash(cause),
            );
            return Effect.succeed("failed" as const);
          }),
          Effect.delay(i * spacing),
        ),
      { concurrency: "unbounded" },
    );

    const counts: Record<string, number> = {};
    for (const result of results) counts[result] = (counts[result] ?? 0) + 1;
    const down = yield* Ref.get(run.downInARow);
    const hasAnswered = yield* Ref.get(run.hasAnswered);
    return {
      results: counts,
      hasAnswered,
      isDown: down >= MAX_DOWN_IN_A_ROW || (down > 0 && !hasAnswered),
    };
  },
);

/** What the checks of one minute share. */
type Run = {
  downInARow: Ref.Ref<number>;
  hasAnswered: Ref.Ref<boolean>;
  posting: Semaphore.Semaphore;
};

const checkPlayer = Effect.fnUntraced(function* (
  db: Database,
  env: JobEnv,
  id: string,
  run: Run,
) {
  const player = yield* attempt(() => getPlayer(db, id));
  if (!player) return "gone" as const;
  const plan = (outcome: CheckOutcome) =>
    attempt(() => planNextCheck(db, player, outcome));

  // Banned players have a made-up one.
  if (isPlaceholderUsername(player.username)) {
    yield* plan({ type: "give_up" });
    return "no_name" as const;
  }
  if (player.isNameContested) {
    yield* plan({ type: "contested" });
    return "name_contested" as const;
  }
  // The hiscores are behind until a player logs out.
  if (Date.now() - fromTimestamp(player.updatedAt) < 24 * HOUR_MS) {
    yield* plan({ type: "synced" });
    return "synced" as const;
  }
  // The plugin sent kill counts today. A day has to be from one of the two, or
  // `settleRaised` couldn't go back to it.
  if (player.totalsDay >= getToday()) {
    const afterMinutes = (Date.now() / 60_000) % DAY_MINUTES;
    yield* plan({ type: "retry", afterMinutes: DAY_MINUTES - afterMinutes });
    return "not_today" as const;
  }
  if ((yield* Ref.get(run.downInARow)) >= MAX_DOWN_IN_A_ROW) {
    yield* plan({ type: "retry", afterMinutes: 1 });
    return "skipped" as const;
  }

  const answered = Effect.andThen(
    Ref.set(run.downInARow, 0),
    Ref.set(run.hasAnswered, true),
  );
  const hiscores = yield* Hiscores;
  return yield* hiscores
    .lookUp(
      player.username,
      getHiscoreLeaderboardForAccountType(player.accountType),
    )
    .pipe(
      Effect.tap(() => answered),
      Effect.flatMap((answer) =>
        Effect.gen(function* () {
          const judgement = judgeHiscores(
            answer,
            player.skills,
            (Date.now() - player.knownAt) / HOUR_MS,
          );
          if (judgement.result !== "theirs") {
            yield* plan({ type: "give_up" });
            return judgement.result;
          }
          const raised = yield* attempt(() =>
            raiseToHiscores(db, env.KV, player, judgement),
          );
          if (!raised) {
            yield* plan({ type: "synced" });
            return "synced" as const;
          }
          const { hasGained, activities } = raised;
          yield* plan({ type: "checked", hasGained });
          yield* run.posting.withPermit(post(db, env, player, activities));
          return hasGained ? ("gained" as const) : ("same" as const);
        }),
      ),
      Effect.catchTags({
        HiscoresDown: () =>
          Effect.gen(function* () {
            yield* Ref.update(run.downInARow, (n) => n + 1);
            yield* plan({ type: "retry", afterMinutes: DOWN_RETRY_MINUTES });
            return "down" as const;
          }),
        NotOnHiscores: () =>
          Effect.gen(function* () {
            yield* answered;
            const misses = player.misses + 1;
            const afterMinutes = getMissRetryMinutes(misses);
            yield* plan(
              afterMinutes === null
                ? // Kept, so the next time is one try and not five.
                  { type: "give_up", misses }
                : { type: "retry", afterMinutes, misses },
            );
            return "not_found" as const;
          }),
      }),
    );
});

/** The numbers are stored by now, so this may fail. */
const post = (
  db: Database,
  env: JobEnv,
  player: NonNullable<Awaited<ReturnType<typeof getPlayer>>>,
  activities: ActivityEvent[],
) =>
  activities.length === 0
    ? Effect.void
    : attempt(() =>
        sendActivityMessages({
          db,
          discordToken: env.DISCORD_TOKEN,
          discordApplicationId: env.DISCORD_APPLICATION_ID,
          activities,
          accountId: player.id,
          rsn: player.username,
          accountType: AccountTypes[player.accountType],
          clanName: player.clanName,
          bucket: env.BUCKET,
          kv: env.KV,
        }),
      ).pipe(
        Effect.catchTag("StoreFailed", ({ cause }) => {
          console.error("Failed to post activities:", cause);
          return Effect.void;
        }),
      );

async function getPlayer(db: Database, id: string) {
  const player = await db.query.accounts.findFirst({
    where: eq(accounts.id, id),
    columns: {
      username: true,
      pendingUsername: true,
      accountType: true,
      clanName: true,
      totalsDay: true,
      updatedAt: true,
    },
    with: {
      playerSkills: { columns: { xp: true } },
      hiscoreCheck: {
        columns: {
          confirmedAt: true,
          gainedAt: true,
          misses: true,
        },
      },
    },
  });
  if (!player) return null;
  const { playerSkills, hiscoreCheck, ...account } = player;
  // Someone else says the name is theirs now, or this player has another one.
  const isNameContested =
    account.pendingUsername !== null ||
    (await db.query.accounts.findFirst({
      where: eq(
        lower(accounts.pendingUsername),
        account.username.toLowerCase(),
      ),
      columns: { id: true },
    })) !== undefined;
  const confirmedAt = hiscoreCheck?.confirmedAt ?? null;
  return {
    ...account,
    id,
    totalsDay: getTotalsDay(account),
    skills: listSkills(playerSkills),
    knownAt: Math.max(
      // An admin can change it too, but not the day the numbers are from.
      Math.min(
        fromTimestamp(account.updatedAt),
        Date.parse(getTotalsDay(account)) + 24 * HOUR_MS,
      ),
      confirmedAt ? fromTimestamp(confirmedAt) : 0,
    ),
    isNameContested,
    confirmedAt,
    gainedAt: hiscoreCheck?.gainedAt ?? null,
    misses: hiscoreCheck?.misses ?? 0,
  };
}
