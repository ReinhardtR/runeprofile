import { createFileRoute } from "@tanstack/react-router";

import { CustomizeClanPage } from "~/features/supporter/customize-clan-page";

export const Route = createFileRoute("/customize_/clan")({
  component: CustomizeClanPage,
  head: () => ({
    meta: [
      { title: "Customize your clan page | RuneProfile" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});
