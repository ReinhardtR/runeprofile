import type { Html } from "effect/ui/html";

import { Facts } from "../components/facts.ts";
import type { ModelFacts } from "./model-facts.ts";

const amount = new Intl.NumberFormat("en-US");

export const ModelFactsList = <M>(
  h: Html.H<M>,
  title: string,
  facts: ModelFacts,
) =>
  h.section.class("stack").children(
    h.h2.class("font-semibold").children(title),
    Facts(h, [
      ["Format", facts.format.toUpperCase()],
      ["Size", `${amount.format(Math.ceil(facts.bytes / 1024))} KB`],
      ["Triangles", amount.format(facts.triangles)],
      ["Meshes", amount.format(facts.meshes)],
      ["Materials", amount.format(facts.materials)],
      ["Textures", amount.format(facts.textures)],
    ]),
    facts.cardProblem !== null &&
      h.p
        .class("error")
        .children(`The cards on Discord can't show it. ${facts.cardProblem}`),
  );
