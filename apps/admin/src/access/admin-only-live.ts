import { Effect, Layer } from "effect";

import { AdminOnly } from "./admin-only.ts";
import { checkAccess } from "./check-access.ts";
import { Login } from "./login.ts";

/**
 * The second check. It doesn't trust that a request came through the gate. What
 * starts after it also ends, when the tab is closed halfway.
 */
export const AdminOnlyLive = Layer.effect(
  AdminOnly,
  Effect.map(Login, (login) =>
    AdminOnly.of((httpEffect) =>
      checkAccess.pipe(
        Effect.provideService(Login, login),
        Effect.andThen(Effect.uninterruptible(httpEffect)),
      ),
    ),
  ),
);
