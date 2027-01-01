import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";

import { BigNumber } from "../big-number.ts";
import { boxClass } from "../box.ts";
import { buttonClass, linkClass } from "../button.ts";
import { ChoiceRow } from "../choice-row.ts";
import { CopyButton } from "../copy-button.ts";
import { Face } from "../face.ts";
import { Facts } from "../facts.ts";
import { UsersIcon, WarningIcon } from "../icons.ts";
import { MenuButton } from "../menu-button.ts";
import { ModalForm } from "../modal-form.ts";
import { Note } from "../note.ts";
import { Loading, Nothing } from "../nothing.ts";
import { Pages } from "../pages.ts";
import { pickField } from "../pick-field.ts";
import { PlayerName } from "../player-name.ts";
import { SearchField } from "../search-field.ts";
import { SearchKeys } from "../search-keys.ts";
import { SelectField } from "../select-field.ts";
import { SwitchField } from "../switch-field.ts";
import { Checkbox, Table, checkboxCellClass } from "../table.ts";
import { TabLinks } from "../tabs.ts";
import { Tag } from "../tag.ts";
import { TextField } from "../text-field.ts";
import { TimeAgo } from "../time-ago.ts";
import { ToastList } from "../toast-list.ts";

const Message = UiSchema.TaggedEnum({
  Typed: { text: Schema.String },
  Picked: { value: Schema.String },
  Toggled: { isOn: Schema.Boolean },
  ClickedDelete: {},
  Submitted: {},
  Closed: {},
  PickedPlayer: { username: Schema.String },
});

const FRUIT = ["Apple", "Pear", "Plum"].map((label) => ({
  value: label.toLowerCase(),
  label,
}));

const FruitField = pickField({ name: "FruitField", items: FRUIT });

const VARIANTS = [
  "primary",
  "secondary",
  "ghost",
  "quietDanger",
  "row",
  "rowDanger",
] as const;

const NOTES = ["info", "warning", "danger", "success"] as const;

const players = [
  {
    username: "Example",
    accountType: { id: 2, key: "ultimate_ironman", name: "Ultimate Ironman" },
    perks: { badge: "supporter", nameEffect: "gold" },
  },
  { username: "Ex Iron", clanIcon: 1 },
] as const;

/** Every part together, to see what another look does to them. */
export const Gallery = Html.component({
  name: "Gallery",
  model: Schema.Struct({
    text: Schema.String,
    fruit: Schema.String,
    isOn: Schema.Boolean,
    isDeleting: Schema.Boolean,
    isBusy: Schema.Boolean,
    picked: Schema.String,
  }),
  message: Message,
}).make({
  init: () => ({
    text: "",
    fruit: "pear",
    isOn: true,
    isDeleting: false,
    isBusy: false,
    picked: "Example",
  }),
  update: {
    Typed: ($, { text }) => $.evolve({ text }),
    Picked: ($, { value }) => $.evolve({ fruit: value }),
    Toggled: ($, { isOn }) => $.evolve({ isOn }),
    ClickedDelete: ($) => $.evolve({ isDeleting: true }),
    Submitted: ($) => $.evolve({ isBusy: true }),
    PickedPlayer: ($, { username }) => $.evolve({ picked: username }),
    Closed: ($) => $.evolve({ isDeleting: false }),
  },
  view: (h, { fruit, isBusy, isDeleting, isOn, picked, text }) =>
    ToastList(h, {
      children: [
        h.main.class("mx-auto grid max-w-page gap-6 p-6").children(
          TabLinks(h, {
            label: "Parts",
            tabs: [
              { label: "Parts", count: "24", href: "#parts", isOpen: true },
              { label: "More", href: "#more", isOpen: false },
            ],
          }),
          h.div.class("flex flex-wrap items-center gap-2").children(
            VARIANTS.map((variant) =>
              h.button
                .key(variant)
                .class(buttonClass({ variant }))
                .children(variant),
            ),
            h.button
              .class(buttonClass({ variant: "danger" }))
              .on("click", Message.ClickedDelete())
              .children("Delete"),
            h.button.class(buttonClass()).disabled(true).children("Not now"),
            h.button
              .class(buttonClass(), "w-48")
              .children("Search", SearchKeys(h, {})),
            MenuButton(h, {
              key: "more",
              props: {
                label: "Fruit",
                items: [
                  ...FRUIT,
                  { value: "none", label: "None", isDangerous: true },
                ],
              },
              onEmit: { Picked: ({ value }) => Message.Picked({ value }) },
            }),
            CopyButton(h, {
              key: "copy",
              props: { label: "Copy the fruit", value: fruit },
            }),
            h.a.class(linkClass).attr("href", "#more").children("A link"),
            Tag(h, "plain"),
            Tag(h, "mark", "mark"),
            Tag(h, "warning", "warning"),
            Tag(h, "danger", "danger"),
            Tag(h, "success", "success"),
            WarningIcon(h).class("size-4 text-warning"),
          ),
          ChoiceRow(h, {
            label: "Fruit",
            choices: FRUIT.map(({ label, value }) => ({
              label,
              isPicked: value === fruit,
              onPick: Message.Picked({ value }),
            })),
          }),
          h.div.class("grid grid-cols-2 gap-4").children(
            NOTES.map((variant) =>
              Note(h, {
                variant,
                title: variant,
                children: "Something to know.",
              }).key(variant),
            ),
          ),
          h.div.class("grid grid-cols-3 gap-4").children(
            TextField(h, {
              key: "text",
              label: "Name",
              value: text,
              error: text === "" ? "A name is needed." : undefined,
              onUpdate: (text) => Message.Typed({ text }),
            }),
            SelectField(h, {
              key: "fruit",
              props: { label: "Pick one", value: fruit, items: FRUIT },
              onEmit: { Picked: ({ value }) => Message.Picked({ value }) },
            }),
            FruitField(h, {
              key: "found",
              props: { label: "Find one", value: fruit },
              onEmit: { Picked: ({ value }) => Message.Picked({ value }) },
            }),
            SearchField(h, {
              label: "Find a name",
              value: text,
              onType: (text) => Message.Typed({ text }),
            }),
            SwitchField(h, {
              label: "Ripe",
              hint: "Only what can be eaten now",
              isOn,
              onToggle: (isOn) => Message.Toggled({ isOn }),
            }),
          ),
          Table(h, {
            children: [
              h.thead(h.tr(h.th(), h.th("Player"), h.th("Synced"))),
              h.tbody(
                players.map((player) =>
                  h.tr.key(player.username).children(
                    h.td.class(checkboxCellClass).children(
                      Checkbox(h, {
                        label: `Select ${player.username}`,
                        isChecked: player.username === picked,
                        onClick: () =>
                          Message.PickedPlayer({ username: player.username }),
                      }),
                    ),
                    h.td(
                      h.div
                        .class("flex items-center gap-2")
                        .children(
                          Face(h, { username: player.username, size: "small" }),
                          PlayerName(h, player),
                        ),
                    ),
                    h.td(TimeAgo(h, "2026-06-01 12:00:00")),
                  ),
                ),
              ),
            ],
          }),
          h.div.class("grid grid-cols-4").children(
            BigNumber(h, {
              label: "Players",
              value: "1,234",
              icon: UsersIcon(h).class("size-7"),
            }),
          ),
          h.section.class(boxClass, "grid gap-3").children(
            h.h2.class("text-title").children("A box"),
            Facts(h, [
              ["Fruit", fruit],
              ["Ripe", isOn ? "Yes" : "No"],
            ]),
          ),
          Pages(h, {
            page: 1,
            perPage: 10,
            total: 25,
            hrefOf: (page) => `?page=${page}`,
          }),
          Nothing(h, "Nothing else", { hint: "That was all of it." }),
          Loading(h),
          isDeleting &&
            ModalForm(h, {
              title: "Delete the fruit?",
              description: "This can't be undone.",
              submit: "Delete it",
              isDangerous: true,
              isBusy,
              onSubmit: () => Message.Submitted(),
              onClose: () => Message.Closed(),
            }),
        ),
      ],
    }),
});
