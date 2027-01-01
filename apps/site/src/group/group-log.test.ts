import { layer } from "@effect/vitest";
import { Array, Effect, Layer } from "effect";
import { HtmlPlay } from "effect/ui/html/testing";
import { Locator, TestHost } from "effect/ui/testing";

import { GetItemAtlas } from "../api/item-atlas.ts";
import { exampleSite } from "../testing/example-site.ts";
import { queriesOn } from "../testing/fake-api.ts";
import { GroupLog } from "./group-log.ts";
import { GetGroupHiscores } from "./queries.ts";

const Site = queriesOn(
  Layer.mergeAll(GetGroupHiscores.layer, GetItemAtlas.layer),
  {
    "/hiscores/batch": {
      Example: {
        skills: [],
        activities: [{ id: 1, name: "Abyssal Sire", rank: 1, score: 7 }],
      },
    },
  },
).pipe(Layer.provideMerge(TestHost.layer()));

const PLACEHOLDER = "archive_0a1b2c3d";

layer(Site)("the log of a group", (it) => {
  const open = (usernames: ReadonlyArray<string>) =>
    HtmlPlay.make(GroupLog, {
      members: exampleSite["/groups/Example"].members.flatMap((member) =>
        usernames.map((username) => ({ ...member, username })),
      ),
      pageName: "Abyssal Sire",
    });

  it.effect("has the kills of the others while someone waits for a name", () =>
    Effect.gen(function* () {
      const play = yield* open(["Example", PLACEHOLDER]);
      yield* play.expect(Locator.text(/Abyssal Sire kills: 7/)).toExist();
    }),
  );

  it.effect("is there when nobody can be on the hiscores", () =>
    Effect.gen(function* () {
      const play = yield* open([PLACEHOLDER]);
      yield* play.expect(Locator.text(/Abyssal Sire kills: \?/)).toExist();
    }),
  );

  it.effect("is there for more players than we look up at once", () =>
    Effect.gen(function* () {
      const play = yield* open([
        "Example",
        ...Array.makeBy(13, (i) => `Member ${i}`),
      ]);
      yield* play.expect(Locator.text(/Abyssal Sire kills: 7/)).toExist();
    }),
  );
});
