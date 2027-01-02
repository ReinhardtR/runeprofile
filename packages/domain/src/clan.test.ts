import { assert, describe, it } from "@effect/vitest";
import { Option, Schema } from "effect";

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
    assert.deepStrictEqual(
      Option.getOrNull(
        decode({
          discord: "https://discord.com/invite/pax",
          youtube: "https://www.youtube.com/@pax",
          x: "https://x.com/pax",
        }),
      ),
      {
        discord: "https://discord.com/invite/pax",
        youtube: "https://www.youtube.com/@pax",
        x: "https://x.com/pax",
      },
    );
  });

  it("can have the old name of the site", () => {
    const x = "https://twitter.com/pax";
    assert.deepStrictEqual(Option.getOrNull(decode({ x })), { x });
  });

  it("are accepted again the way they were saved", () => {
    const saved = decode({ website: `example.com/${"é".repeat(30)}` });
    assert.isTrue(Option.isSome(saved));
    assert.deepStrictEqual(Option.flatMap(saved, decode), saved);
  });

  it("only go where they say", () => {
    for (const links of [
      { discord: "evil.example" },
      { discord: "https://discord.gg@evil.example/pax" },
      { discord: "https://discord.gg.evil.example/pax" },
      { discord: "https://evil.example/discord.gg/pax" },
      { discord: "https://discord.gg" },
      { discord: "https://discord.com/channels/1" },
      { twitch: "twitch.tv" },
      { twitch: "https://nottwitch.tv/pax" },
      { x: "x.com" },
      { x: "https://netflix.com/pax" },
      { website: "javascript:alert(1)" },
      { website: "javascript://example.com/%0aalert(1)" },
      { website: "data:text/html,hi" },
      { website: "https://user:pass@example.com" },
      { website: "https://example.com:8443" },
      { website: "http://127.0.0.1/" },
      { website: "localhost" },
      { website: "not a site" },
      { website: `example.com/${"a".repeat(200)}` },
      { website: `example.com/${"é".repeat(60)}` },
      { website: 1 },
      null,
    ]) {
      assert.isTrue(Option.isNone(decode(links)), JSON.stringify(links));
    }
  });
});
