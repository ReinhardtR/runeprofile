import { drizzle } from "@runeprofile/db";

import { newRouter } from "~/lib/helpers";
import { logFields } from "~/lib/logging";
import { OwnerNewsEnv, announceNewMember } from "~/lib/owner-news";
import { STATUS } from "~/lib/status";
import {
  PatreonEnv,
  isValidWebhook,
  parseWebhook,
} from "~/lib/supporters/patreon";
import { setPatreonTier } from "~/lib/supporters/supporters";

/** Patreon tells us here when a membership starts, changes or ends. */
export const patreonRouter = newRouter().post("/webhook", async (c) => {
  const env = c.env as PatreonEnv;
  const body = await c.req.text();
  if (!isValidWebhook(env, body, c.req.header("x-patreon-signature"))) {
    return c.json(
      { code: "InvalidSignature", message: "Invalid signature." },
      STATUS.UNAUTHORIZED,
    );
  }

  const event = c.req.header("x-patreon-event") ?? "";
  const member = parseWebhook(env, event, body);
  const isChanged =
    !!member &&
    (await setPatreonTier(
      drizzle(c.env.HYPERDRIVE),
      member.userId,
      member.tier,
    ));
  if (member?.isNew) {
    c.executionCtx.waitUntil(announceNewMember(c.env as OwnerNewsEnv, member));
  }
  logFields(c, {
    patreon_event: event,
    patreon_tier: member?.tier ?? null,
    patreon_changed: isChanged,
  });
  return c.json({ message: "Received" }, STATUS.OK);
});
