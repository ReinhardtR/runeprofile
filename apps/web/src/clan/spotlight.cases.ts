import { Layer } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Case } from "effect/ui/testing";

import type { ClanMember, ClanMoment } from "@runeprofile/domain/clan";

import { GetItemAtlas } from "../api/item-atlas.ts";
import { playerModels } from "../scene/preload-player.ts";
import { examplePlayer } from "../testing/example-activities.ts";
import { queriesOn } from "../testing/fake-api.ts";
import { Spotlight } from "./spotlight.ts";

const rank = { rank: 126, icon: 126, title: "Owner" };
const member: ClanMember = { ...examplePlayer, clan: rank };

const moments: ReadonlyArray<ClanMoment> = [
  { kind: "new_pet", member, itemId: 13262, itemName: "Abyssal orphan" },
  {
    kind: "most_log_slots",
    member,
    value: 3,
    itemId: 13262,
    itemIds: [13262, 7979, 12650],
  },
];

const props = {
  name: "The Pax",
  clan: {
    name: "The Pax",
    total: 1,
    members: [{ ...examplePlayer, clan: { ...rank, name: "The Pax" } }],
  },
  heading: "h1",
} as const;

const layer = Layer.mergeAll(
  queriesOn(Layer.mergeAll(GetItemAtlas.layer, playerModels), {}),
  KeyValueStore.layerMemory,
);

export const SpotlightCases = Case.make(Spotlight, {
  quietWeek: { props: { ...props, moments: [] }, layer },
  /** One member did everything there was. */
  sameMember: { props: { ...props, moments }, layer },
});
