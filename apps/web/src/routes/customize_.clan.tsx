import { createFileRoute } from "@tanstack/react-router";

import { CustomizeClanPage } from "~/features/supporter/customize-clan-page";

export const Route = createFileRoute("/customize_/clan")({
  component: CustomizeClanPage,
  head: () => ({
    meta: [
      { title: "Your clan | RuneProfile" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});
