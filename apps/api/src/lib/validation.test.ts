import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";

import { accountIdSchema, usernameSchema } from "~/lib/validation";

// The same as AccountHash in the plugin.
const pluginHash = (value: string) =>
  createHash("sha1").update(value).digest("base64");

describe("accountIdSchema", () => {
  test("rejects account number 0, which private servers give every player", () => {
    expect(accountIdSchema.safeParse(pluginHash("0")).success).toBe(false);
    expect(accountIdSchema.safeParse(` ${pluginHash("0")} `).success).toBe(
      false,
    );
  });

  test("accepts any other account", () => {
    for (const value of ["1", "-2", "8123456789012345678"]) {
      expect(accountIdSchema.parse(pluginHash(value))).toBe(pluginHash(value));
    }
  });
});

describe("usernameSchema", () => {
  test("strips chat markup such as account icons", () => {
    expect(usernameSchema.parse("<img=22>Grimothy")).toBe("Grimothy");
    expect(usernameSchema.parse("<img=2>nipplegunner")).toBe("nipplegunner");
    expect(usernameSchema.parse("<col=ff0000>Zezima</col>")).toBe("Zezima");
  });

  test("still enforces length after stripping", () => {
    expect(usernameSchema.safeParse("<img=2>thirteenchars").success).toBe(
      false,
    );
    expect(usernameSchema.safeParse("<img=2>").success).toBe(false);
    expect(usernameSchema.parse("  Name  ")).toBe("Name");
  });
});
