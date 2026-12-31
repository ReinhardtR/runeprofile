import { assert, describe, it } from "@effect/vitest";
import { Option, Schema } from "effect";

import {
  CLAN_LINK_KINDS,
  ClanLinksSchema,
} from "@runeprofile/runescape/clan-page";

import { TypedClanLinks } from "./clan.ts";

const decode = Schema.decodeUnknownOption(TypedClanLinks);

describe("links that someone typed", () => {
  it("become full addresses, without the empty ones", () => {
    assert.deepStrictEqual(
      Option.getOrNull(
        decode({
          discord: " discord.gg/pax ",
          website: "http://example.com",
          youtube: "",
          twitch: "  ",
        }),
      ),
      { discord: "https://discord.gg/pax", website: "https://example.com/" },
    );
  });

  it("only go where they say", () => {
    for (const links of [
      { discord: "evil.example" },
      { discord: "https://discord.gg@evil.example/pax" },
      { twitch: "twitch.tv" },
      { website: "javascript:alert(1)" },
      { website: `example.com/${"a".repeat(200)}` },
      { website: `example.com/${"é".repeat(60)}` },
      { website: 1 },
      null,
    ]) {
      assert.isTrue(Option.isNone(decode(links)), JSON.stringify(links));
    }
  });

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
    "are what the website thinks they are",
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
});
