import { definePlugin } from "@oxlint/plugins";

import { keepServiceName } from "./keep-service-name.ts";
import { logCauses } from "./log-causes.ts";

export default definePlugin({
  meta: { name: "runeprofile" },
  rules: { "keep-service-name": keepServiceName, "log-causes": logCauses },
});
