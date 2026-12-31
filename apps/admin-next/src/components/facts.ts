import type { Html } from "effect/ui/html";

export const Facts = <M>(
  h: Html.H<M>,
  facts: ReadonlyArray<readonly [label: string, value: string]>,
) =>
  h.dl
    .class("facts")
    .children(
      facts.map(([label, value]) =>
        h.div
          .key(label)
          .children(h.dt.class("hint").children(label), h.dd(value)),
      ),
    );
