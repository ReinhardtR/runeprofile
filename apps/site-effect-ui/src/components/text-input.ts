import type { Html } from "effect/ui/html";

export const TextInput = <M>(h: Html.H<M>) =>
  h.input
    .attr("type", "text")
    .class(
      "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
    );
