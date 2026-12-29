import { createFileRoute } from "@tanstack/react-router";

import { CustomizePage } from "~/features/supporter/customize-page";

export const Route = createFileRoute("/customize")({
  component: CustomizePage,
  head: () => ({
    meta: [
      { title: "Customize your profile | RuneProfile" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});
