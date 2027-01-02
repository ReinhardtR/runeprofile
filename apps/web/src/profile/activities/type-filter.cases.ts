import { Case } from "effect/ui/testing";

import { TypeFilter, TypeFilterMessage } from "./type-filter.ts";

export const TypeFilterCases = Case.make(TypeFilter, {
  all: { props: { selected: [] } },
  two: {
    props: { selected: ["level_up", "pet_obtained"] as const },
    messages: [TypeFilterMessage.RequestedOpen({ isOpen: true })],
  },
});
