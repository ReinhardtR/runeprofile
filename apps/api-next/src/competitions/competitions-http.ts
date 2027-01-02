import { Effect, Option, Struct } from "effect";
import { HttpApiBuilder } from "effect/http-api";

import { NotClanStaff } from "@runeprofile/contract/site/errors";

import { ClanAccess } from "../clans/clan-access.ts";
import { Clans } from "../clans/clans.ts";
import { addToLog } from "../platform/request-log.ts";
import * as BrowserSession from "../sessions/browser-session.ts";
import { Api } from "../site/api.ts";
import { CompetitionClock } from "./competition-clock.ts";
import { CompetitionEditor } from "./competition-editor.ts";
import { Competitions } from "./competitions.ts";

const ENDED_PER_PAGE = 10;
const PLAYERS_PER_PAGE = 50;

export const CompetitionsHttp = HttpApiBuilder.group(
  Api,
  "competitions",
  Effect.fnUntraced(function* (handlers) {
    const competitions = yield* Competitions;
    return handlers.handleAll({
      list: Effect.fnUntraced(function* ({ params: { name }, query }) {
        yield* addToLog({ clan_name: name });
        return yield* competitions.list(name, {
          ...query,
          limit: ENDED_PER_PAGE,
        });
      }),

      get: ({ params: { id }, query }) =>
        competitions.get(id, { ...query, limit: PLAYERS_PER_PAGE }),
    });
  }),
);

export const ManageCompetitionsHttp = HttpApiBuilder.group(
  Api,
  "manageCompetitions",
  Effect.fnUntraced(function* (handlers) {
    const competitions = yield* Competitions;
    const competitionEditor = yield* CompetitionEditor;
    const competitionClock = yield* CompetitionClock;
    const clanAccess = yield* ClanAccess;
    const clans = yield* Clans;
    const browserSession = yield* BrowserSession.make;

    /** Whoever this browser is logged in as, when they run a clan. */
    const findEditor = Effect.gen(function* () {
      const { accountId, username } = yield* browserSession.find;
      const mandate = yield* clanAccess.find(accountId);
      return Option.map(mandate, ({ clanName }) => ({ username, clanName }));
    }).pipe(Effect.catchTag("NotLoggedIn", () => Effect.succeedNone));

    return handlers.handleAll({
      members: Effect.fnUntraced(function* () {
        const { accountId } = yield* browserSession.find;
        const mandate = yield* clanAccess.find(accountId);
        if (Option.isNone(mandate)) return yield* new NotClanStaff();
        return { members: yield* clans.allMembers(mandate.value.clanName) };
      }),

      list: Effect.fnUntraced(function* ({ query }) {
        const editor = yield* findEditor;
        if (Option.isNone(editor)) return null;
        const list = yield* competitions.list(editor.value.clanName, {
          ...query,
          limit: ENDED_PER_PAGE,
        });
        return Struct.assign(list, {
          ...editor.value,
          isPaused: yield* competitionClock.isPaused,
        });
      }),

      get: Effect.fnUntraced(function* ({ params: { id }, query }) {
        const editor = yield* findEditor;
        if (Option.isNone(editor)) return null;
        const { username, clanName } = editor.value;
        const competition = yield* competitions
          .get(id, { ...query, limit: PLAYERS_PER_PAGE })
          .pipe(
            Effect.catchTag("CompetitionNotFound", () => Effect.succeed(null)),
          );
        if (competition?.clanName.toLowerCase() !== clanName.toLowerCase()) {
          return null;
        }
        const removed = yield* competitionEditor.removed(id);
        const formerNames = yield* competitionEditor.formerNames(id);
        const players = competition.players.map((player) => ({
          ...player,
          formerName: formerNames.get(player.username) ?? null,
        }));
        return {
          username,
          competition: Struct.assign(competition, { players }),
          removed,
        };
      }),

      create: Effect.fnUntraced(function* ({ payload }) {
        const { username, ...plan } = payload;
        const { accountId } = yield* browserSession.findFor(username);
        return yield* competitionEditor.create(accountId, plan);
      }),

      change: Effect.fnUntraced(function* ({ params: { id }, payload }) {
        const { username, ...plan } = payload;
        const { accountId } = yield* browserSession.findFor(username);
        return yield* competitionEditor.change(accountId, id, plan);
      }),

      delete: Effect.fnUntraced(function* ({
        params: { id },
        payload: { username },
      }) {
        const { accountId } = yield* browserSession.findFor(username);
        yield* competitionEditor.remove(accountId, id);
      }),

      setPlayer: Effect.fnUntraced(function* ({
        params: { id },
        payload: { username, ...change },
      }) {
        const { accountId } = yield* browserSession.findFor(username);
        yield* competitionEditor.setPlayer(accountId, id, change);
      }),
    });
  }),
);
