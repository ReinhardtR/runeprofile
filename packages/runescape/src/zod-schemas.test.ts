import { describe, expect, test } from "vitest";

import { ClanLinksSchema } from "./zod-schemas.ts";

const parse = (links: Record<string, string>) => {
  const result = ClanLinksSchema.safeParse(links);
  return result.success ? result.data : null;
};

describe("clan links", () => {
  test("become full https addresses, and empty ones are left out", () => {
    expect(
      parse({
        discord: " discord.gg/pax ",
        website: "http://www.the-pax.co.uk",
        youtube: "https://www.youtube.com/@pax",
        twitch: "",
      }),
    ).toEqual({
      discord: "https://discord.gg/pax",
      website: "https://www.the-pax.co.uk/",
      youtube: "https://www.youtube.com/@pax",
    });
    expect(parse({ discord: "https://discord.com/invite/pax" })).toBeTruthy();
  });

  test("are accepted again the way they were saved", () => {
    const saved = parse({ website: `pax.com/${"é".repeat(30)}` })!;
    expect(parse(saved as Record<string, string>)).toEqual(saved);
  });

  test.each([
    { discord: "https://discord.gg.evil.com/pax" },
    { discord: "https://evil.com/discord.gg/pax" },
    { discord: "https://discord.gg@evil.com/pax" },
    { discord: "https://discord.gg" },
    { discord: "https://discord.com/channels/1" },
    { twitch: "https://nottwitch.tv/pax" },
    { website: "javascript:alert(1)" },
    { website: "javascript://pax.com/%0aalert(1)" },
    { website: "data:text/html,hi" },
    { website: "https://user:pass@pax.com" },
    { website: "https://pax.com:8443" },
    { website: "http://127.0.0.1/" },
    { website: "localhost" },
    { website: "not a site" },
    { website: `pax.com/${"a".repeat(200)}` },
    { website: `pax.com/${"é".repeat(40)}` },
  ])("refuses %o", (links) => {
    expect(parse(links as Record<string, string>)).toBeNull();
  });
});
