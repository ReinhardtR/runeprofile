import { Layer } from "effect";
import { Case } from "effect/ui/testing";

import { storedIn } from "../../browser/storage.ts";
import { settings } from "../../settings/flags.ts";
import { Skills } from "./skills.ts";

const blocked = storedIn(() => {
  throw new DOMException("Access is denied", "SecurityError");
});

export const SkillsCases = Case.make(Skills, {
  blockedStorage: {
    props: { skills: [{ name: "Attack", xp: 200_000_000 }] },
    layer: settings.pipe(Layer.provideMerge(blocked)),
  },
});
