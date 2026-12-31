import type { Html } from "effect/ui/html";

import { Facts } from "@runeprofile/ui/facts";
import { withCommas } from "@runeprofile/ui/numbers";

import type { ModelFacts } from "./model-facts.ts";

export const ModelFactsList = <M>(
  h: Html.H<M>,
  title: string,
  facts: ModelFacts,
) =>
  h.section.class("flex flex-col gap-2").children(
    h.h2.class("font-semibold").children(title),
    Facts(h, [
      ["Format", facts.format.toUpperCase()],
      ["Size", `${withCommas(Math.ceil(facts.bytes / 1024))} KB`],
      ["Triangles", withCommas(facts.triangles)],
      ["Meshes", withCommas(facts.meshes)],
      ["Materials", withCommas(facts.materials)],
      ["Textures", withCommas(facts.textures)],
    ]),
    facts.cardProblem !== null &&
      h.p
        .class("text-danger")
        .children(`The cards on Discord can't show it. ${facts.cardProblem}`),
  );
