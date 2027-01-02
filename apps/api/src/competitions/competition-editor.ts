import { Clock, Context, Effect, Equal, Layer, Option } from "effect";

import type {
  Competition,
  CompetitionPlan,
} from "@runeprofile/contract/site/competitions";
import {
  CompetitionNotFound,
  CompetitionOver,
  CompetitionStarted,
  CompetitionsPaused,
  InvalidCompetition,
  NotClanStaff,
  NotInCompetition,
  TooManyCompetitions,
} from "@runeprofile/contract/site/errors";
import type { AccountId } from "@runeprofile/domain/account";
import { nameKey } from "@runeprofile/domain/clan-roster";
import {
  MAX_OPEN,
  TIME_PROBLEMS,
  metricsNamed,
  problemWithTimes,
} from "@runeprofile/domain/competitions";

import { ClanAccess, type ClanMandate } from "../clans/clan-access.ts";
import * as Transactions from "../platform/transactions.ts";
import { CompetitionClock } from "./competition-clock.ts";
import * as CompetitionEditorSql from "./competition-editor-sql.ts";
import * as CompetitionPlayers from "./competition-players.ts";
import * as CompetitionsSql from "./competitions-sql.ts";
import { toCompetition } from "./competitions.ts";

const checkTimes = (
  times: { readonly startsAt: number; readonly endsAt: number },
  at: { readonly now: number; readonly hasStarted: boolean },
) => {
  const problem = problemWithTimes(times, at);
  return problem === null
    ? Effect.void
    : new InvalidCompetition({ message: TIME_PROBLEMS[problem] });
};

/** What the owner of a clan and their staff do with its competitions. */
export class CompetitionEditor extends Context.Service<
  CompetitionEditor,
  {
    readonly create: (
      editor: AccountId,
      plan: CompetitionPlan,
    ) => Effect.Effect<
      Competition,
      | NotClanStaff
      | InvalidCompetition
      | TooManyCompetitions
      | CompetitionsPaused
    >;
    /** Once it has started, only the title and the end. */
    readonly change: (
      editor: AccountId,
      id: number,
      plan: CompetitionPlan,
    ) => Effect.Effect<
      Competition,
      | NotClanStaff
      | CompetitionNotFound
      | CompetitionStarted
      | CompetitionOver
      | InvalidCompetition
      | CompetitionsPaused
    >;
    /** For good, also one that is over. */
    readonly remove: (
      editor: AccountId,
      id: number,
    ) => Effect.Effect<void, NotClanStaff | CompetitionNotFound>;
    /** Takes a player out, or puts them back. */
    readonly setPlayer: (
      editor: AccountId,
      id: number,
      change: { readonly player: string; readonly isRemoved: boolean },
    ) => Effect.Effect<
      void,
      NotClanStaff | CompetitionNotFound | NotInCompetition
    >;
    /** The names of who was taken out. */
    readonly removed: (id: number) => Effect.Effect<ReadonlyArray<string>>;
    /**
     * By their name of now, what players were called when they came in. Only for
     * staff. Nobody is in it who kept their name.
     */
    readonly formerNames: (
      id: number,
    ) => Effect.Effect<ReadonlyMap<string, string>>;
  }
>()("runeprofile/CompetitionEditor") {
  static readonly layer = Layer.effect(
    CompetitionEditor,
    Effect.gen(function* () {
      const transaction = yield* Transactions.make;
      const queries = yield* CompetitionEditorSql.make;
      const competitions = yield* CompetitionsSql.make;
      const competitionPlayers = yield* CompetitionPlayers.make;
      const clanAccess = yield* ClanAccess;
      const clock = yield* CompetitionClock;

      const lockClan = Effect.fnUntraced(function* (editor: AccountId) {
        const mandate = yield* clanAccess.lock(editor);
        if (Option.isNone(mandate)) return yield* new NotClanStaff();
        return mandate.value;
      });

      const lockCompetition = Effect.fnUntraced(function* (
        { clanId }: ClanMandate,
        id: number,
      ) {
        const competition = yield* queries.lock({ id, clanId });
        if (Option.isNone(competition)) return yield* new CompetitionNotFound();
        return competition.value;
      });

      /** One that starts now has its players by the time they see it. */
      const show = Effect.fnUntraced(function* (id: number) {
        yield* clock.advanceOne(id);
        const saved = yield* competitions.find(id);
        if (Option.isNone(saved)) return yield* new CompetitionNotFound();
        return toCompetition(saved.value, yield* Clock.currentTimeMillis);
      });

      const create = Effect.fn("CompetitionEditor.create")(function* (
        editor: AccountId,
        { title, metrics, ...plan }: CompetitionPlan,
      ) {
        const isPaused = yield* clock.isPaused;
        const { id } = yield* transaction(
          Effect.gen(function* () {
            const { clanId } = yield* lockClan(editor);
            if (isPaused) return yield* new CompetitionsPaused();
            const now = yield* Clock.currentTimeMillis;
            const times = {
              startsAt: plan.startsAt?.epochMilliseconds ?? now,
              endsAt: plan.endsAt.epochMilliseconds,
            };
            yield* checkTimes(times, { now, hasStarted: false });
            const { total } = yield* queries.countOpen({ clanId, now });
            if (total >= MAX_OPEN) return yield* new TooManyCompetitions();
            return yield* queries.create({
              clanId,
              title,
              metrics: metricsNamed(metrics),
              ...times,
              createdBy: editor,
            });
          }),
        );
        return yield* show(id).pipe(
          Effect.catchTag("CompetitionNotFound", Effect.die),
        );
      });

      const change = Effect.fn("CompetitionEditor.change")(function* (
        editor: AccountId,
        id: number,
        { title, metrics: names, ...plan }: CompetitionPlan,
      ) {
        const isPaused = yield* clock.isPaused;
        yield* transaction(
          Effect.gen(function* () {
            const before = yield* lockCompetition(yield* lockClan(editor), id);
            const now = yield* Clock.currentTimeMillis;
            if (now >= before.endsAt) return yield* new CompetitionOver();
            // By the clock: it can take a minute until its players are in it.
            const hasStarted = now >= before.startsAt;
            if (isPaused && !hasStarted && plan.startsAt === null) {
              return yield* new CompetitionsPaused();
            }
            const startsAt =
              plan.startsAt?.epochMilliseconds ??
              (hasStarted ? before.startsAt : now);
            const metrics = metricsNamed(names);
            if (
              hasStarted &&
              (startsAt !== before.startsAt ||
                !Equal.equals(metrics, before.metrics))
            ) {
              return yield* new CompetitionStarted();
            }
            const endsAt = plan.endsAt.epochMilliseconds;
            yield* checkTimes({ startsAt, endsAt }, { now, hasStarted });
            yield* queries.change({ id, title, metrics, startsAt, endsAt });
          }),
        );
        return yield* show(id);
      });

      const remove = Effect.fn("CompetitionEditor.remove")(
        (editor: AccountId, id: number) =>
          transaction(
            Effect.gen(function* () {
              yield* lockCompetition(yield* lockClan(editor), id);
              yield* queries.remove(id);
            }),
          ),
      );

      const setPlayer = Effect.fn("CompetitionEditor.setPlayer")(
        (
          editor: AccountId,
          id: number,
          {
            player,
            isRemoved,
          }: { readonly player: string; readonly isRemoved: boolean },
        ) =>
          transaction(
            Effect.gen(function* () {
              yield* lockCompetition(yield* lockClan(editor), id);
              // Who is hidden isn't here, and that looks like not being in it.
              const found = (yield* competitionPlayers.visible(id)).find(
                ({ username }) => nameKey(username) === nameKey(player),
              );
              if (found === undefined) return yield* new NotInCompetition();
              yield* queries.setExcluded({
                id,
                // They can be in it by their new name too, which is hidden.
                nameKeys: isRemoved
                  ? [found.nameKey]
                  : [found.nameKey, nameKey(found.username)],
                isExcluded: isRemoved,
              });
            }),
          ),
      );

      const removed = Effect.fn("CompetitionEditor.removed")(function* (
        id: number,
      ) {
        const players = yield* competitionPlayers.visible(id);
        return players
          .filter(({ isExcluded }) => isExcluded)
          .map(({ username }) => username)
          .sort((a, b) => a.localeCompare(b));
      });

      const formerNames = Effect.fn("CompetitionEditor.formerNames")(function* (
        id: number,
      ) {
        const found = yield* queries.findFormerNames(id);
        return new Map(
          found.map(({ username, formerName }) => [username, formerName]),
        );
      });

      return CompetitionEditor.of({
        create,
        change,
        remove,
        setPlayer,
        removed,
        formerNames,
      });
    }),
  );
}
