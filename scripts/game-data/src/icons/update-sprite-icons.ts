import { Console, Effect, Schema } from "effect";

import { Checkout } from "../platform/checkout.ts";
import { asSourceError } from "../platform/source-error.ts";
import {
  compareSheets,
  drawClanRankIcons,
  drawHiscoreIcons,
  renderSheet,
} from "./sprite-sheets.ts";

const WEB = "apps/web/src/core/assets";
const DISCORD_CARDS = [
  "apps/api/src/internal/discord/cards",
  "apps/api-next/src/discord/cards",
];

const readSheet = Schema.decodeEffect(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)),
);

export const updateSpriteIcons = Effect.fn("updateSpriteIcons")(function* () {
  const checkout = yield* Checkout;

  const update = Effect.fnUntraced(function* (
    label: string,
    after: ReadonlyMap<string, string>,
    [first, ...copies]: readonly [string, ...Array<string>],
  ) {
    const text = yield* checkout.read(first);
    const before = yield* readSheet(text).pipe(asSourceError(first));
    const { added, changed, removed } = compareSheets(
      new Map(Object.entries(before)),
      after,
    );

    if (added.length + changed.length + removed.length === 0) {
      for (const copy of copies) yield* checkout.write(copy, text);
      yield* Console.log(`${label}: no changes.`);
      return [];
    }

    for (const file of [first, ...copies])
      yield* checkout.write(file, renderSheet(after));
    yield* Console.log(
      `${label}: ${added.length} added, ${changed.length} changed, ${removed.length} removed.`,
    );
    const line = (what: string, names: ReadonlyArray<string>) =>
      names.length > 0 ? [`- ${what}: ${names.join(", ")}`] : [];
    return [
      `### ${label}\n`,
      ...line("Added", added),
      ...line("Changed", changed),
      ...line("Removed", removed),
      "",
    ];
  });

  const summary = [
    ...(yield* update("Hiscore icons", yield* drawHiscoreIcons, [
      `${WEB}/hiscore-icons.json`,
      ...DISCORD_CARDS.map((cards) => `${cards}/hiscore-icons.json`),
    ])),
    ...(yield* update("Clan rank icons", yield* drawClanRankIcons, [
      `${WEB}/clan-rank-icons.json`,
    ])),
  ];
  if (summary.length > 0) {
    yield* checkout.writeSummary(
      "sprite-icons",
      ["## Sprite Icons Update Summary\n", ...summary].join("\n"),
    );
  }
});
