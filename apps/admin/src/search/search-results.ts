import { Schema } from "effect";
import { AsyncResult } from "effect/reactivity";

import { perksOf } from "@runeprofile/domain/perks";
import { plural } from "@runeprofile/ui/numbers";

import { type Account, isFoundBy } from "../accounts/account.ts";
import { knownAs } from "../accounts/known-as.ts";
import type { Ban, RefusedProfile } from "../bans/bans-api.ts";
import type { FoundClan } from "../clans/clans-api.ts";
import type { AnyPlayer } from "../components/player-link.ts";
import { AppRoute } from "../routes.ts";
import { isRefusalWaiting } from "../waiting/is-waiting.ts";

/** Those that can have more than there is room for. */
export const Kind = Schema.Literals(["players", "names", "clans"]);
export type Kind = typeof Kind.Type;

export interface Result {
  readonly group: string;
  /** Is never shown, only different for each. */
  readonly key: string;
  readonly text: string;
  readonly detail: string | null;
  readonly player?: AnyPlayer;
  /** Or it shows more of its kind. */
  readonly goesTo: AppRoute | Kind;
}

const PAGES: ReadonlyArray<readonly [text: string, route: AppRoute]> = [
  ["What waits for you", AppRoute.Waiting()],
  ["Names that wait", AppRoute.Waiting({ search: { show: "names" } })],
  ["Refused profiles", AppRoute.Waiting({ search: { show: "refused" } })],
  [
    "Clan claims that wait",
    AppRoute.Waiting({ search: { show: "clan-claims" } }),
  ],
  [
    "Clan pages that wait",
    AppRoute.Waiting({ search: { show: "clan-pages" } }),
  ],
  ["Wrong items", AppRoute.Waiting({ search: { show: "items" } })],
  ["Double activities", AppRoute.Waiting({ search: { show: "activities" } })],
  ["Banned players", AppRoute.Players()],
  ["Players you let in", AppRoute.Players({ search: { tab: "let-in" } })],
  [
    "Clans you blocked or turned down",
    AppRoute.Players({ search: { tab: "clans" } }),
  ],
  [
    "Clans that went by themselves",
    AppRoute.Players({ search: { tab: "clans-given" } }),
  ],
  ["Clans without a name", AppRoute.Players({ search: { tab: "clans" } })],
  [
    "Clan pages you decided on",
    AppRoute.Players({ search: { tab: "clan-pages" } }),
  ],
  ["API keys", AppRoute.ApiKeys()],
  ["Icons", AppRoute.Icons()],
  ["Look at a model", AppRoute.Models()],
  ["Discord preview", AppRoute.DiscordPreview()],
];

const playerRoute = (username: string) =>
  AppRoute.Player({ params: { username } });

const valueOf = <A, E>(
  result: AsyncResult.AsyncResult<ReadonlyArray<A>, E>,
): ReadonlyArray<A> => (AsyncResult.isSuccess(result) ? result.value : []);

const FEW = 8;
const MANY = 100;

export const mostOf = (kind: Kind, opened: ReadonlyArray<Kind>) =>
  opened.includes(kind) ? MANY : FEW;

interface Found<E> {
  readonly accounts: AsyncResult.AsyncResult<ReadonlyArray<Account>, E>;
  readonly clans: AsyncResult.AsyncResult<ReadonlyArray<FoundClan>, E>;
  readonly bans: AsyncResult.AsyncResult<ReadonlyArray<Ban>, E>;
  readonly refused: AsyncResult.AsyncResult<ReadonlyArray<RefusedProfile>, E>;
}

/** Something better can still come in for what is typed. */
export const isSearching = <E>(
  typed: string,
  { accounts, bans, clans, refused }: Found<E>,
): boolean =>
  typed.trim() !== "" &&
  (accounts.waiting ||
    clans.waiting ||
    AsyncResult.isInitial(bans) ||
    AsyncResult.isInitial(refused));

/** What someone can go to, with players first. All of it fits the text. */
export const resultsFor = <E>(
  typed: string,
  found: Found<E>,
  /** Of which many are shown. */
  opened: ReadonlyArray<Kind>,
): ReadonlyArray<Result> => {
  const term = typed.trim().toLowerCase();
  const matches = (text: string) => text.toLowerCase().includes(term);
  const pages = PAGES.filter(([text]) => matches(text)).map(
    ([text, route]): Result => ({
      group: "Pages",
      key: `page:${text}`,
      text,
      detail: null,
      goesTo: route,
    }),
  );
  if (term === "") return pages;

  const some = <A>(
    kind: Kind,
    group: string,
    all: ReadonlyArray<A>,
    toResult: (one: A, i: number) => Omit<Result, "group">,
  ): ReadonlyArray<Result> => {
    const most = mostOf(kind, opened);
    const hasMore = all.length > most;
    const isOpened = opened.includes(kind);
    const label = hasMore && isOpened ? `${group}, the first ${most}` : group;
    const shown = all
      .slice(0, most)
      .map((one, i): Result => ({ ...toResult(one, i), group: label }));
    return hasMore && !isOpened
      ? [
          ...shown,
          {
            group: label,
            key: `more:${kind}`,
            text: `Show more ${kind}`,
            detail: null,
            goesTo: kind,
          },
        ]
      : shown;
  };

  const without = [
    ...valueOf(found.bans)
      .filter(({ hiddenAs }) => hiddenAs === null)
      .map(({ username }) => ({ username, detail: "Banned" })),
    ...valueOf(found.refused).map((profile) => ({
      username: profile.username,
      detail: isRefusalWaiting(profile) ? "Refused" : "Let in",
    })),
  ].filter(({ username }) => matches(username));

  const accounts = valueOf(found.accounts).filter((account) =>
    isFoundBy(typed, account),
  );

  return [
    ...some("players", "Players", accounts, (account) => ({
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
      goesTo: playerRoute(account.username),
    })),
    ...some(
      "names",
      "Without a profile",
      without,
      ({ detail, username }, i) => ({
        key: `without:${i}:${username}`,
        text: username,
        detail,
        goesTo: playerRoute(username),
      }),
    ),
    ...some(
      "clans",
      "Clans",
      valueOf(found.clans).filter(({ name }) => matches(name)),
      ({ memberCount, name }) => ({
        key: `clan:${name}`,
        text: name,
        detail: plural(memberCount, "member"),
        goesTo: AppRoute.Clan({ params: { name } }),
      }),
    ),
    ...pages,
  ];
};
