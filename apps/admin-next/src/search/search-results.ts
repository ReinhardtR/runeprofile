import { AsyncResult } from "effect/reactivity";

import { perksOf } from "@runeprofile/domain/perks";
import { plural } from "@runeprofile/ui/numbers";

import type { Account } from "../accounts/account.ts";
import { knownAs } from "../accounts/known-as.ts";
import type { Ban, RefusedProfile } from "../bans/bans-api.ts";
import type { FoundClan } from "../clans/clans-api.ts";
import type { AnyPlayer } from "../components/player-link.ts";
import { AppRoute } from "../routes.ts";

export interface Result {
  readonly group: "Players" | "Without a profile" | "Clans" | "Pages";
  /** Is never shown, only different for each. */
  readonly key: string;
  readonly text: string;
  readonly detail: string | null;
  readonly player?: AnyPlayer;
  readonly route: AppRoute;
}

const PAGES: ReadonlyArray<readonly [text: string, route: AppRoute]> = [
  ["What waits for you", AppRoute.Waiting()],
  ["Names that wait", AppRoute.Waiting({ search: { show: "names" } })],
  ["Refused profiles", AppRoute.Players({ search: { tab: "refused" } })],
  ["Wrong items", AppRoute.Waiting({ search: { show: "items" } })],
  ["Double activities", AppRoute.Waiting({ search: { show: "activities" } })],
  ["Banned players", AppRoute.Players()],
  ["Clan pages", AppRoute.Players({ search: { tab: "clan-pages" } })],
  ["API keys", AppRoute.ApiKeys()],
  ["Icons", AppRoute.Icons()],
  ["Look at a model file", AppRoute.Models()],
  ["Discord preview", AppRoute.DiscordPreview()],
];

const playerRoute = (username: string) =>
  AppRoute.Player({ params: { username } });

const valueOf = <A, E>(
  result: AsyncResult.AsyncResult<ReadonlyArray<A>, E>,
): ReadonlyArray<A> => (AsyncResult.isSuccess(result) ? result.value : []);

const MOST = 8;

/** What someone can go to, with players first. */
export const resultsFor = <E>(
  typed: string,
  found: {
    readonly accounts: AsyncResult.AsyncResult<ReadonlyArray<Account>, E>;
    readonly clans: AsyncResult.AsyncResult<ReadonlyArray<FoundClan>, E>;
    readonly bans: AsyncResult.AsyncResult<ReadonlyArray<Ban>, E>;
    readonly refused: AsyncResult.AsyncResult<ReadonlyArray<RefusedProfile>, E>;
  },
): ReadonlyArray<Result> => {
  const term = typed.trim().toLowerCase();
  const matches = (text: string) => text.toLowerCase().includes(term);
  const pages = PAGES.filter(([text]) => matches(text)).map(
    ([text, route]): Result => ({
      group: "Pages",
      key: `page:${text}`,
      text,
      detail: null,
      route,
    }),
  );
  if (term === "") return pages;
  const accounts = valueOf(found.accounts).slice(0, MOST);
  const without = [
    ...valueOf(found.bans)
      .filter(({ hiddenAs }) => hiddenAs === null)
      .map(({ username }) => ({ username, detail: "Banned" })),
    ...valueOf(found.refused).map(({ username }) => ({
      username,
      detail: "Refused",
    })),
  ]
    .filter(({ username }) => matches(username))
    .slice(0, MOST);
  return [
    ...accounts.map((account): Result => ({
      group: "Players",
      key: `player:${account.id}`,
      text: knownAs(account),
      detail: account.bannedName === null ? account.clanName : "Banned, hidden",
      player: {
        accountType: account.accountType,
        clanIcon: account.clanIcon,
        username: account.username,
        bannedName: account.bannedName,
        perks: perksOf(account.support),
      },
      route: playerRoute(account.username),
    })),
    ...without.map(({ detail, username }, i): Result => ({
      group: "Without a profile",
      key: `without:${i}:${username}`,
      text: username,
      detail,
      route: playerRoute(username),
    })),
    ...valueOf(found.clans).map(({ memberCount, name }): Result => ({
      group: "Clans",
      key: `clan:${name}`,
      text: name,
      detail: plural(memberCount, "member"),
      route: AppRoute.Clan({ params: { name } }),
    })),
    ...pages,
  ];
};
