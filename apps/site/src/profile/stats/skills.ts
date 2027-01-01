import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { Profile } from "@runeprofile/contract/site/profiles";
import { GameIcon } from "@runeprofile/ui/game-icon";
import { Tips } from "@runeprofile/ui/tips";

import { DetailList } from "../../components/detail-list.ts";
import { tipActionClass } from "../../components/wiki-link.ts";
import { SaveFlag, savedFlag } from "../../settings/flags.ts";
import { type Tile, levelTiles } from "./levels.ts";

// Two settings, as in RuneLite's virtual levels plugin.
const VIRTUAL_SKILLS = "virtual-skill-levels";
const VIRTUAL_TOTAL = "virtual-total-level";

const Message = UiSchema.TaggedEnum({
  SetSkills: { isVirtual: Schema.Boolean },
  SetTotal: { isVirtual: Schema.Boolean },
  ClickedSkill: {},
  ClickedTotal: {},
});

/** Makes a tile a button that switches to virtual levels and back. */
interface Toggle<M> {
  readonly isVirtual: boolean;
  readonly onToggle: M;
}

const otherLevels = ({ isVirtual }: Toggle<unknown>) =>
  isVirtual ? "real levels" : "virtual levels";

const TileContent = <M>(h: Html.H<M>, tile: Tile, isVirtual: boolean) => [
  GameIcon(h, {
    src: tile.icon,
    alt: tile.name,
    size: 24,
    class: "object-scale-down drop-shadow-solid",
  }),
  h.span
    .class(
      "text-center text-game font-bold leading-none",
      // Room for three digits, so the icons stay in line.
      isVirtual ? "min-w-8" : "min-w-6",
      tile.color,
      tile.isMaxXp && "shimmer-text",
    )
    .children(`${tile.level}`),
];

export const Skills = Html.component({
  name: "Skills",
  props: Schema.Struct({ skills: Profile.fields.skills }),
  model: Schema.Struct({ skills: Schema.Boolean, total: Schema.Boolean }),
  message: Message,
}).make({
  init: () => ({ skills: false, total: false }),
  update: {
    SetSkills: ($, { isVirtual }) => $.evolve({ skills: isVirtual }),
    SetTotal: ($, { isVirtual }) => $.evolve({ total: isVirtual }),
    ClickedSkill: ($) => {
      const isOn = !$.model.skills;
      return $.evolve({ skills: isOn }).run(
        SaveFlag.make({ flag: VIRTUAL_SKILLS, isOn }),
      );
    },
    ClickedTotal: ($) => {
      const isOn = !$.model.total;
      return $.evolve({ total: isOn }).run(
        SaveFlag.make({ flag: VIRTUAL_TOTAL, isOn }),
      );
    },
  },
  subscriptions: () => [
    savedFlag(VIRTUAL_SKILLS, (isVirtual) => Message.SetSkills({ isVirtual })),
    savedFlag(VIRTUAL_TOTAL, (isVirtual) => Message.SetTotal({ isVirtual })),
  ],
  view: (h, model) => {
    const tiles = levelTiles(h.props.skills, model);
    const toggles = {
      skill: { isVirtual: model.skills, onToggle: Message.ClickedSkill() },
      total: { isVirtual: model.total, onToggle: Message.ClickedTotal() },
    };
    const toggleOf = (tile: Tile) => {
      if (!tiles.hasVirtualLevels || tile === tiles.combat) return undefined;
      return tile === tiles.total ? toggles.total : toggles.skill;
    };
    const all = [...tiles.skills, tiles.combat, tiles.total];

    return Tips(h, {
      props: { delay: 100, opensOnTap: true },
      view: (tips) => {
        const shown = all.find((tile) => h.id(tile.name) === tips.shownId);
        const shownToggle = shown && toggleOf(shown);

        const LevelTile = (
          tile: Tile,
          toggle: Toggle<typeof Message.Type> | undefined,
        ) => {
          const trigger = tips
            .trigger(h.button.key(tile.name).id(h.id(tile.name)))
            .attr("type", "button")
            .class(
              "osrs-button flex min-h-0 select-none items-center justify-center gap-x-2",
            )
            .children(TileContent(h, tile, toggle?.isVirtual ?? false));
          return toggle
            ? trigger
                .class("cursor-pointer")
                .attr("aria-pressed", `${toggle.isVirtual}`)
                // A finger gets what it is first, with the switch in there.
                .on("click", ({ pointerType }) =>
                  pointerType === "touch" ? undefined : toggle.onToggle,
                )
            : trigger;
        };

        return h.div.class("flex h-full flex-col gap-y-px p-1 pt-2").children(
          h.div
            .class("grid flex-1 grid-cols-3 grid-rows-8 gap-px")
            .children(
              tiles.skills.map((tile) => LevelTile(tile, toggleOf(tile))),
            ),
          h.div
            .class("grid h-[31px] grid-cols-2 gap-px")
            .children(
              LevelTile(tiles.combat, undefined),
              LevelTile(tiles.total, toggleOf(tiles.total)),
            ),
          tips
            .positioner(h.div.class(!tips.isTapped && "pointer-events-none"))
            .children(
              shown &&
                tips.popup(h.div).children(
                  DetailList(h, shown.details),
                  shownToggle &&
                    (tips.isTapped
                      ? h.button
                          .attr("type", "button")
                          .on("click", shownToggle.onToggle)
                          .class(tipActionClass)
                          .children(`Show ${otherLevels(shownToggle)}`)
                      : h.p
                          .class("pb-1 pt-1.5 text-xs text-muted-foreground")
                          .children(
                            `Click to show ${otherLevels(shownToggle)}`,
                          )),
                ),
            ),
        );
      },
    });
  },
});
