import { describe, expect, test } from "vitest";

import { usernameSchema } from "~/lib/validation";

describe("usernameSchema", () => {
  test("strips chat markup such as account icons", () => {
    expect(usernameSchema.parse("<img=22>Grimothy")).toBe("Grimothy");
    expect(usernameSchema.parse("<img=2>nipplegunner")).toBe("nipplegunner");
    expect(usernameSchema.parse("<col=ff0000>Zezima</col>")).toBe("Zezima");
  });

  test("still enforces length after stripping", () => {
    expect(usernameSchema.safeParse("<img=2>thirteenchars").success).toBe(false);
    expect(usernameSchema.safeParse("<img=2>").success).toBe(false);
    expect(usernameSchema.parse("  Name  ")).toBe("Name");
  });
});
