import { Layer } from "effect";
import { UiHttpApi } from "effect/ui";

import { inBrowser, target } from "../api/admin-client.ts";

export class GetSimulatorDefaults extends UiHttpApi.QueryService<GetSimulatorDefaults>()(
  "simulator/GetSimulatorDefaults",
  { ...inBrowser, group: "simulator", endpoint: "defaults" },
) {}

export class PreviewCard extends UiHttpApi.QueryService<PreviewCard>()(
  "simulator/PreviewCard",
  { ...inBrowser, group: "simulator", endpoint: "preview" },
) {}

export class SendSimulation extends UiHttpApi.CommandService<SendSimulation>()(
  "simulator/SendSimulation",
  { ...target, group: "simulator", endpoint: "send" },
) {}

export const layer = Layer.mergeAll(
  GetSimulatorDefaults.layer,
  PreviewCard.layer,
  SendSimulation.layer,
);
