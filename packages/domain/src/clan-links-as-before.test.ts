import { assert, it } from "@effect/vitest";
import { Option, Schema } from "effect";

import { CLAN_LINK_KINDS, ClanLinksSchema } from "@runeprofile/runescape";

import { TypedClanLinks } from "./clan.ts";

const decode = Schema.decodeUnknownOption(TypedClanLinks);

const Piece = Schema.Literals([
  "http://",
  "HTTPS://",
  "www.",
  "m.",
  "discord.gg",
  "discord.com",
  "/invite/",
  "youtube.com",
  "/@pax",
  "twitch.tv",
  "example.com",
  "/",
  ":80",
  "a@",
  " ",
  "é",
  "?a=b",
  "#",
  "%",
  "\\",
  "a".repeat(180),
]);
const Text = Schema.Union([
  Schema.String,
  Schema.Array(Piece).pipe(Schema.check(Schema.isMaxLength(5))),
]);

it.prop(
  "typed links are what the released code makes of them",
  { kind: Schema.Literals(CLAN_LINK_KINDS), text: Text },
  ({ kind, text }) => {
    const links = { [kind]: typeof text === "string" ? text : text.join("") };
    const old = ClanLinksSchema.safeParse(links);
    assert.deepStrictEqual(
      Option.getOrNull(decode(links)),
      old.success ? JSON.parse(JSON.stringify(old.data)) : null,
    );
  },
);
