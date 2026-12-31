import { Layer } from "effect";
import { UiHttpApi } from "effect/ui";

import { inBrowser, target } from "../api/admin-client.ts";
import { ApiKeysTag } from "./api-keys-api.ts";

export class ListApiKeys extends UiHttpApi.QueryService<ListApiKeys>()(
  "api-keys/ListApiKeys",
  { ...inBrowser, group: "apiKeys", endpoint: "list", tags: [ApiKeysTag] },
) {}

export class CreateApiKey extends UiHttpApi.CommandService<CreateApiKey>()(
  "api-keys/CreateApiKey",
  {
    ...target,
    group: "apiKeys",
    endpoint: "create",
    invalidates: () => [ApiKeysTag],
  },
) {}

export class SetKeyActive extends UiHttpApi.CommandService<SetKeyActive>()(
  "api-keys/SetKeyActive",
  {
    ...target,
    group: "apiKeys",
    endpoint: "setActive",
    invalidates: () => [ApiKeysTag],
  },
) {}

export class SetKeyTier extends UiHttpApi.CommandService<SetKeyTier>()(
  "api-keys/SetKeyTier",
  {
    ...target,
    group: "apiKeys",
    endpoint: "setTier",
    invalidates: () => [ApiKeysTag],
  },
) {}

export class RemoveApiKey extends UiHttpApi.CommandService<RemoveApiKey>()(
  "api-keys/RemoveApiKey",
  {
    ...target,
    group: "apiKeys",
    endpoint: "remove",
    invalidates: () => [ApiKeysTag],
  },
) {}

export const layer = Layer.mergeAll(
  ListApiKeys.layer,
  CreateApiKey.layer,
  SetKeyActive.layer,
  SetKeyTier.layer,
  RemoveApiKey.layer,
);
