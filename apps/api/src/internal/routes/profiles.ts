import { eq } from "drizzle-orm";
import { rateLimiter } from "hono-rate-limiter";
import { z } from "zod";

import { accounts, drizzle, lower } from "@runeprofile/db";
import {
  AccountTypes,
  ActivityEvent,
  MAX_SKILL_XP,
  ValuableDropEventSchema,
  readClientVariables,
  resolveAccountType,
} from "@runeprofile/runescape";

import { sendActivityMessages } from "~/internal/discord/messages/send";
import { modelsRouter } from "~/internal/routes/models";
import { addActivities } from "~/lib/activity-log/add-activities";
import { checkActivityEvents } from "~/lib/activity-log/check-activity-events";
import { deleteActivity } from "~/lib/activity-log/delete-activity";
import { getActivities } from "~/lib/activity-log/get-activities";
import { requestActivityIds } from "~/lib/activity-log/request-activity-ids";
import { assertNotBanned } from "~/lib/bans/bans";
import { refuseFakeProfile } from "~/lib/bans/fake-profiles";
import {
  bossRecordsInputSchema,
  recordBossRecords,
} from "~/lib/boss-records/boss-records";
import { checkHiscoreKillCounts } from "~/lib/boss-records/hiscore-checks";
import { canEditClanPage } from "~/lib/clan/clan-page";
import { recordClanReport } from "~/lib/clan/clan-reports";
import { getCollectionLogPage } from "~/lib/collection-log/get-collection-log-page";
import {
  RuneProfileAccountNotFoundError,
  RuneProfileFailedToUploadFileError,
  RuneProfileFileNotFoundError,
} from "~/lib/errors";
import { newRouter } from "~/lib/helpers";
import { requestHiscoreCheck } from "~/lib/hiscores/job";
import { RaisedMeanwhileError, settleRaised } from "~/lib/hiscores/store";
import { getProgress } from "~/lib/history/get-progress";
import {
  finishLastDay,
  getToday,
  getTotalsDay,
} from "~/lib/history/player-history";
import {
  detectItemDiscrepancies,
  storeItemDiscrepancy,
} from "~/lib/item-discrepancies";
import { edgeCache, logFields } from "~/lib/logging";
import { deleteProfile } from "~/lib/profiles/delete-profile";
import {
  buildUpdatedDiffProfile,
  deleteDiffProfileCache,
  setDiffProfileCache,
} from "~/lib/profiles/diff-cache";
import { getProfileByUsername } from "~/lib/profiles/get-profile";
import { getProfileUpdates } from "~/lib/profiles/get-profile-updates";
import { verifyNameOwnership } from "~/lib/profiles/name-ownership";
import {
  cascadeFreedName,
  isUsernameUniqueViolation,
  resolveUsername,
  settleNameClaim,
} from "~/lib/profiles/resolve-username";
import { searchProfiles } from "~/lib/profiles/search-profiles";
import { setDefaultClogPage } from "~/lib/profiles/set-default-clog-page";
import { updateProfile } from "~/lib/profiles/update-profile";
import { STATUS } from "~/lib/status";
import {
  accountIdSchema,
  activityTypesSchema,
  cursorSchema,
  limitSchema,
  usernameSchema,
  validator,
} from "~/lib/validation";

// Per-IP limit on search
const searchRateLimiter = rateLimiter<{ Bindings: Env }>({
  binding: (c) => c.env.SEARCH_RATE_LIMIT,
  keyGenerator: (c) =>
    c.req.header("cf-connecting-ip") ??
    c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ??
    "",
  message: { code: "RateLimitExceeded", message: "Too many requests" },
  statusCode: 429,
});

// Raw values of the varps and varbits the manifest lists, by id.
const variablesSchema = z.record(
  z.string(),
  z.number().int().min(-2_147_483_648).max(2_147_483_647),
);
const clientVariablesSchema = {
  varps: variablesSchema.optional(),
  varbits: variablesSchema.optional(),
};

export const profilesRouter = newRouter()
  .get(
    "/",
    searchRateLimiter,
    validator("query", z.object({ q: z.string() })),
    edgeCache({
      cacheName: "profile-search",
      cacheControl: "public, max-age=30, s-maxage=60",
    }),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { q } = c.req.valid("query");

      const profiles = await searchProfiles(db, q);
      logFields(c, { search_query: q, result_count: profiles.length });

      return c.json(profiles, STATUS.OK);
    },
  )
  .get(
    "/accounts/:id",
    validator("param", z.object({ id: accountIdSchema })),
    // max-age lets the RuneLite plugin's OkHttp disk cache serve repeat polls
    // without any network round-trip
    edgeCache({
      cacheName: "account-info",
      cacheControl: "public, max-age=300, s-maxage=60",
    }),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { id } = c.req.valid("param");
      logFields(c, { account_id: id });

      const account = await db.query.accounts.findFirst({
        where: eq(accounts.id, id),
        columns: {
          username: true,
          accountType: true,
          clanName: true,
          clanRank: true,
          createdAt: true,
          updatedAt: true,
        },
        with: { supporter: { columns: { isClanEditor: true } } },
      });

      // Also without a profile, or the plugin would offer to make one.
      await assertNotBanned(db, id);
      if (!account) {
        throw RuneProfileAccountNotFoundError;
      }

      return c.json(
        {
          username: account.username,
          accountType: AccountTypes[account.accountType]?.name ?? "Normal",
          clanName: account.clanName,
          // Decides if the plugin shows its button for it.
          canCustomizeClan: canEditClanPage(account),
          createdAt: account.createdAt,
          updatedAt: account.updatedAt,
        },
        STATUS.OK,
      );
    },
  )
  .get(
    "/accounts/:id/activities",
    validator("param", z.object({ id: accountIdSchema })),
    validator(
      "query",
      z.object({
        activityTypes: activityTypesSchema,
        limit: limitSchema,
        cursor: cursorSchema,
      }),
    ),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { id } = c.req.valid("param");
      const { activityTypes, limit, cursor } = c.req.valid("query");
      logFields(c, { account_id: id });

      const result = await getActivities(db, {
        accountId: id,
        activityTypes,
        limit,
        cursor,
      });

      return c.json(result, STATUS.OK);
    },
  )
  .delete(
    "/accounts/:id/activities/:activityId",
    validator(
      "param",
      z.object({
        id: accountIdSchema,
        activityId: z.string().uuid(),
      }),
    ),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { id, activityId } = c.req.valid("param");
      logFields(c, { account_id: id, activity_id: activityId });

      await deleteActivity(db, { accountId: id, activityId });

      return c.json({ message: "Activity deleted successfully" }, STATUS.OK);
    },
  )
  .get(
    "/:username",
    validator("param", z.object({ username: usernameSchema })),
    edgeCache({
      cacheName: "profile",
      cacheControl: "public, max-age=0, s-maxage=60",
    }),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { username } = c.req.valid("param");
      logFields(c, { username });

      const profile = await getProfileByUsername(db, username);
      c.executionCtx.waitUntil(requestHiscoreCheck(db, c.env.KV, username));

      return c.json(profile, STATUS.OK);
    },
  )
  .get(
    "/:username/progress",
    validator("param", z.object({ username: usernameSchema })),
    edgeCache({
      cacheName: "profile-progress",
      cacheControl: "public, max-age=0, s-maxage=60",
    }),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { username } = c.req.valid("param");
      logFields(c, { username });

      const progress = await getProgress(db, username);
      c.executionCtx.waitUntil(requestHiscoreCheck(db, c.env.KV, username));

      return c.json(progress, STATUS.OK);
    },
  )
  .get(
    "/:username/collection-log/:page",
    validator(
      "param",
      z.object({
        username: usernameSchema,
        page: z.string(),
      }),
    ),
    edgeCache({
      cacheName: "clog-page",
      cacheControl: "public, max-age=0, s-maxage=10",
    }),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { username, page } = c.req.valid("param");
      logFields(c, { username, clog_page: page });

      const collectionLogPage = await getCollectionLogPage(db, username, page);

      return c.json(collectionLogPage, STATUS.OK);
    },
  )
  .get(
    "/:username/activities",
    validator("param", z.object({ username: usernameSchema })),
    validator(
      "query",
      z.object({
        activityTypes: activityTypesSchema,
        limit: limitSchema,
        cursor: cursorSchema,
      }),
    ),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { username } = c.req.valid("param");
      const { activityTypes, limit, cursor } = c.req.valid("query");
      logFields(c, { username });

      const account = await db.query.accounts.findFirst({
        where: eq(lower(accounts.username), username.toLowerCase()),
        columns: { id: true },
      });

      if (!account) {
        throw RuneProfileAccountNotFoundError;
      }

      const result = await getActivities(db, {
        accountId: account.id,
        activityTypes,
        limit,
        cursor,
      });

      return c.json(result, STATUS.OK);
    },
  )
  .post(
    "/",
    validator(
      "json",
      z.object({
        id: accountIdSchema,
        username: usernameSchema,
        accountType: z.number(),
        // HC_MAIN varbit, from plugin versions that report it.
        hardcoreMain: z.number().int().optional(),
        clan: z
          .object({
            name: z.string(),
            rank: z.number(),
            icon: z.number(),
            title: z.string(),
            // From plugin versions that report them. Never worth failing a sync.
            joinedOn: z.string().date().optional().catch(undefined),
            owner: z.string().trim().min(1).max(20).optional().catch(undefined),
          })
          .optional(),
        eventSource: z.string().optional(),
        groupName: z.string().optional(),
        gimGroupSize: z.number().int().optional(),
        ...clientVariablesSchema,
        // Plugin versions that send client variables leave out the diary tiers
        // and combat achievement varps, which are read from those instead.
        achievementDiaryTiers: z
          .array(
            z.object({
              areaId: z.number(),
              tierIndex: z.number(),
              completedCount: z.number(),
            }),
          )
          .default([]),
        combatAchievementTiers: z
          .record(z.coerce.number(), z.number())
          .optional(),
        combatAchievementVarps: z
          .record(z.coerce.number(), z.number())
          .optional(),
        items: z.record(z.coerce.number(), z.number()),
        itemDeltas: z.record(z.coerce.number(), z.number()).optional(),
        quests: z.record(z.coerce.number(), z.number()),
        // The game stops counting at the maximum, private servers don't.
        skills: z.record(z.string(), z.number().max(MAX_SKILL_XP)),
        // From RuneLite's Chat Commands plugin, on plugin versions that send it.
        ...bossRecordsInputSchema,
      }),
    ),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const bucket = c.env.BUCKET;
      const kv = c.env.KV;
      const { hardcoreMain, personalBests, varps, varbits, ...input } =
        c.req.valid("json");
      const variables = readClientVariables({ varps, varbits });
      const killCounts = { ...input.killCounts, ...variables.killCounts };
      const data = {
        ...input,
        achievementDiaryTiers:
          variables.achievementDiaryTiers.length > 0
            ? variables.achievementDiaryTiers
            : input.achievementDiaryTiers,
        combatAchievementVarps: {
          ...input.combatAchievementVarps,
          ...variables.combatAchievementVarps,
        },
        accountType: resolveAccountType(input.accountType, hardcoreMain),
      };

      logFields(c, {
        account_id: data.id,
        event_source: data.eventSource ?? "unknown",
      });

      let created = false;

      const runUpdate = async () => {
        const [firstUpdates] = await Promise.all([
          getProfileUpdates(db, kv, data),
          assertNotBanned(db, data.id),
        ]);
        let profileUpdates = firstUpdates;
        if (
          profileUpdates.raisedFrom !== null &&
          (await settleRaised(db, data.id, data.skills))
        ) {
          profileUpdates = await getProfileUpdates(db, kv, data);
        }
        if (!profileUpdates.currentProfile) {
          await refuseFakeProfile(c.env, db, data, (work) =>
            c.executionCtx.waitUntil(work),
          );
        }
        await finishLastDay(
          db,
          data.id,
          profileUpdates.totalsDay,
          profileUpdates.today,
        );
        const resolution = await resolveUsername(db, bucket, kv, {
          id: data.id,
          reportedUsername: data.username,
          currentUsername: profileUpdates.currentProfile?.username ?? null,
        });
        const updates = {
          ...profileUpdates,
          username: resolution.username,
          pendingUsername: resolution.pendingUsername,
        };
        const { updatedAt, appliedItemDeltas, activities } =
          await updateProfile(
            db,
            bucket,
            updates,
            updates.forceResync ? [] : checkActivityEvents(updates),
          );
        return {
          updates,
          resolution,
          activities,
          updatedAt,
          appliedItemDeltas,
        };
      };

      try {
        let result;
        try {
          result = await runUpdate();
        } catch (error) {
          if (error instanceof RaisedMeanwhileError) {
            // Compare again, with the numbers from the hiscores.
            logFields(c, { hiscore_check_retry: true });
          } else if (isUsernameUniqueViolation(error)) {
            // Lost a race for the name to a concurrent request — re-resolve
            // against fresh state, which parks the name as pending instead.
            logFields(c, { username_conflict_retry: true });
          } else throw error;
          await deleteDiffProfileCache(kv, data.id);
          result = await runUpdate();
        }
        const {
          updates,
          resolution,
          activities,
          updatedAt,
          appliedItemDeltas,
        } = result;

        // A delta only applies to an item already known to be obtained, so a
        // shortfall means the loot feed saw a tracked item the collection log
        // never credited — the measure of how far it can be trusted.
        if (appliedItemDeltas.length < updates.itemDeltas.length) {
          const unapplied = updates.itemDeltas
            .filter((d) => !appliedItemDeltas.some((a) => a.id === d.id))
            .map((d) => d.id);
          console.log({
            event: "item_deltas_not_applied",
            account_id: data.id,
            reason: "not_obtained",
            item_ids: unapplied,
          });
        }
        created = updates.currentProfile === null;

        // Outside the profile transaction: losing these must never fail a sync.
        try {
          const milestones = await recordBossRecords(
            db,
            data.id,
            { killCounts, personalBests },
            { forceResync: updates.forceResync },
          );
          activities.push(...milestones);
        } catch (err) {
          console.error("Failed to store boss records:", err);
        }
        if (data.clan) {
          c.executionCtx.waitUntil(
            recordClanReport(db, data.id, data.clan).catch((err) => {
              console.error("Failed to store the clan report:", err);
            }),
          );
        }
        logFields(c, {
          username: updates.username,
          profile_created: created,
          activities_count: activities.length,
        });

        // Grant the name this profile moved off of to any row waiting on it
        if (resolution.freedName) {
          const freedName = resolution.freedName;
          c.executionCtx.waitUntil(
            cascadeFreedName(db, bucket, kv, freedName).catch((err) => {
              console.error("Failed to cascade freed name:", err);
            }),
          );
        }

        // Update diff cache after successful write
        const updateCache = async () => {
          // Raised numbers can still turn out to be someone else's.
          if (updates.raisedFrom !== null) return;
          await setDiffProfileCache(
            kv,
            data.id,
            buildUpdatedDiffProfile(updates.currentProfile, updatedAt, {
              ...updates,
              combatAchievementVarps: updates.combatAchievementVarps.newVarps,
              // Delta rows carry their post-update quantity, which the cache
              // needs to stay consistent with the database
              items: [...updates.items, ...appliedItemDeltas],
            }),
          );
        };
        const cacheUpdated = updateCache().catch((err) => {
          console.error("Failed to update diff cache:", err);
        });
        c.executionCtx.waitUntil(cacheUpdated);

        // Asks the hiscores and Wise Old Man who owns a contested name. Only
        // after the update, which must never wait on either site; and after
        // the cache write, which would otherwise bring the old name back.
        if (updates.pendingUsername) {
          const claim = {
            id: data.id,
            username: updates.username,
            pendingUsername: updates.pendingUsername,
          };
          c.executionCtx.waitUntil(
            cacheUpdated
              .then(() =>
                settleNameClaim(db, bucket, kv, claim, async (holder) => {
                  const verdict = await verifyNameOwnership(db, kv, {
                    name: claim.pendingUsername,
                    claimant: {
                      id: data.id,
                      accountType: data.accountType,
                      skills: data.skills,
                    },
                    holder,
                  });
                  console.log({
                    event: "name_check",
                    account_id: data.id,
                    result: verdict.proven ? verdict.evidence : verdict.reason,
                  });
                  return verdict.proven;
                }),
              )
              .catch((err) => {
                // The claim just stays parked.
                console.error("Failed to settle name claim:", err);
              }),
          );
        }

        // Detect and store item discrepancies (runs in background)
        const discrepancy = detectItemDiscrepancies(
          data,
          updates.currentProfile,
        );
        if (discrepancy) {
          c.executionCtx.waitUntil(
            storeItemDiscrepancy(kv, discrepancy).catch((err) => {
              console.error("Failed to store item discrepancy:", err);
            }),
          );
        }

        const post = async (events: ActivityEvent[]) => {
          if (events.length === 0) return;
          await sendActivityMessages({
            db,
            discordToken: c.env.DISCORD_TOKEN,
            discordApplicationId: c.env.DISCORD_APPLICATION_ID,
            activities: events,
            accountId: data.id,
            rsn: updates.username,
            accountType: AccountTypes[data.accountType],
            clanName: data.clan?.name ?? null,
            bucket: c.env.BUCKET,
            kv: c.env.KV,
          });
        };
        const posted = post(activities);
        c.executionCtx.waitUntil(posted);

        if (!updates.forceResync) {
          c.executionCtx.waitUntil(
            checkHiscoreKillCounts(db, kv, { ...data, killCounts })
              .then(async (milestones) => {
                // One at a time: drawing cards side by side runs out of memory.
                await posted.catch(() => {});
                await post(milestones);
              })
              .catch((err) => {
                console.error("Failed to check the hiscores:", err);
              }),
          );
        }
      } catch (error) {
        logFields(c, { username: data.username });
        throw error;
      }

      return c.json({ message: "Profile updated", created }, STATUS.OK);
    },
  )
  // The plugin pushes the sender's latest values right before a "!log"
  // message goes out, so everyone looking the page up sees them.
  .post(
    "/boss-records",
    validator(
      "json",
      z.object({
        id: accountIdSchema,
        ...clientVariablesSchema,
        ...bossRecordsInputSchema,
      }),
    ),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { id, killCounts, personalBests, varps, varbits } =
        c.req.valid("json");

      await assertNotBanned(db, id);
      const account = await db.query.accounts.findFirst({
        where: eq(accounts.id, id),
        columns: {
          username: true,
          accountType: true,
          clanName: true,
          totalsDay: true,
          updatedAt: true,
        },
      });
      if (!account) {
        throw RuneProfileAccountNotFoundError;
      }

      await finishLastDay(db, id, getTotalsDay(account), getToday());
      const milestones = await recordBossRecords(db, id, {
        killCounts: {
          ...killCounts,
          ...readClientVariables({ varps, varbits }).killCounts,
        },
        personalBests,
      });
      if (milestones.length > 0) {
        c.executionCtx.waitUntil(
          sendActivityMessages({
            db,
            discordToken: c.env.DISCORD_TOKEN,
            discordApplicationId: c.env.DISCORD_APPLICATION_ID,
            activities: milestones,
            accountId: id,
            rsn: account.username,
            accountType: AccountTypes[account.accountType],
            clanName: account.clanName,
            bucket: c.env.BUCKET,
            kv: c.env.KV,
          }),
        );
      }

      return c.json({ message: "Boss records updated" }, STATUS.OK);
    },
  )
  .post(
    "/set-default-clog-page",
    validator(
      "json",
      z.object({
        id: accountIdSchema,
        page: z.string(),
      }),
    ),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { id, page } = c.req.valid("json");

      await assertNotBanned(db, id);
      await setDefaultClogPage(db, {
        id,
        page,
      });

      return c.json({
        message: "Default collection log page set successfully",
      });
    },
  )
  .post(
    "/activities",
    validator(
      "json",
      z.object({
        id: accountIdSchema,
        activities: z.array(ValuableDropEventSchema), // currently only allow ValuableDropEventSchema
        // The same when the plugin sends a request again. Older versions have none
        requestId: z.string().uuid().optional(),
      }),
    ),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const { id, activities: sent, requestId } = c.req.valid("json");

      await assertNotBanned(db, id);
      const ids = requestId
        ? await requestActivityIds(id, requestId, sent.length)
        : undefined;
      const added = await addActivities(db, {
        accountId: id,
        activities: sent,
        ids,
      });
      const activities = ids
        ? sent.filter((_, i) => added.includes(ids[i]!))
        : sent;
      if (activities.length === 0) {
        return c.json({ message: "Activities added successfully" });
      }

      c.executionCtx.waitUntil(
        (async () => {
          const account = await db.query.accounts.findFirst({
            where: eq(accounts.id, id),
            columns: { username: true, accountType: true, clanName: true },
          });

          if (!account) {
            console.log(
              `Account with ID ${id} not found when sending activity messages`,
            );
            return;
          }

          await sendActivityMessages({
            db,
            discordToken: c.env.DISCORD_TOKEN,
            discordApplicationId: c.env.DISCORD_APPLICATION_ID,
            activities,
            accountId: id,
            rsn: account.username,
            accountType: AccountTypes[account.accountType],
            clanName: account.clanName,
            bucket: c.env.BUCKET,
            kv: c.env.KV,
          });
        })(),
      );

      return c.json({ message: "Activities added successfully" });
    },
  )
  .delete(
    "/:id",
    validator("param", z.object({ id: accountIdSchema })),
    async (c) => {
      const db = drizzle(c.env.HYPERDRIVE);
      const bucket = c.env.BUCKET;
      const kv = c.env.KV;
      const { id } = c.req.valid("param");
      logFields(c, { account_id: id });

      await deleteProfile(db, bucket, id);

      c.executionCtx.waitUntil(
        deleteDiffProfileCache(kv, id).catch((err) => {
          console.error("Failed to delete diff cache:", err);
        }),
      );

      return c.json({ message: "Profile deleted successfully" });
    },
  )
  .route("/models", modelsRouter);
