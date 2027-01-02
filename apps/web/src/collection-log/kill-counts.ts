import type { Html } from "effect/ui/html";

import type { KillCount } from "@runeprofile/domain/boss-records";
import type { CollectionLogPage } from "@runeprofile/runescape";
import { withCommas } from "@runeprofile/ui/numbers";

import type { Hiscores } from "../profile/queries.ts";

export interface PageKillCount {
  readonly label: string;
  /** Missing when the player isn't on the hiscores for it. */
  readonly count: number | undefined;
}

/** What the page counts, from the hiscores or else from the plugin. */
export const pageKillCounts = (options: {
  readonly page: CollectionLogPage;
  readonly hiscores: Hiscores | undefined;
  readonly fromPlugin: ReadonlyArray<KillCount>;
}): ReadonlyArray<PageKillCount> => {
  const { page, hiscores, fromPlugin } = options;
  return (page.counters ?? []).flatMap(({ type, hiscore, label }) => {
    if (type !== "kc") return [];
    if (!hiscore) {
      return fromPlugin.filter(
        (killCount) =>
          killCount.page === page.name && killCount.label === label,
      );
    }
    const activity = hiscores?.activities.find(({ name }) => name === hiscore);
    return [{ label, count: activity && Math.max(activity.score, 0) }];
  });
};

export const KillCounts = <M>(
  h: Html.H<M>,
  killCounts: ReadonlyArray<PageKillCount>,
) =>
  killCounts.map(({ label, count }) =>
    h.p
      .key(label)
      .children(
        `${label}: `,
        h.span
          .class(count === undefined ? "text-osrs-gray" : "text-osrs-white")
          .children(count === undefined ? "?" : withCommas(count)),
      ),
  );
