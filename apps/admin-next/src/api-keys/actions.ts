import { actionButton } from "../components/action-button.ts";
import { ApiKey } from "./api-keys-api.ts";
import { RemoveApiKey, SetKeyActive, SetKeyTier } from "./queries.ts";

export const ActiveButton = actionButton({
  name: "ActiveButton",
  props: ApiKey,
  label: ({ isActive }) => (isActive ? "Deactivate" : "Activate"),
  run: ({ id, isActive }) =>
    SetKeyActive.make({ payload: { id, isActive: !isActive } }),
  done: ({ isActive, name }) =>
    `${name} ${isActive ? "doesn't work anymore" : "works again"}`,
});

const otherTier = ({ tier }: ApiKey) =>
  tier === "standard" ? "partner" : "standard";

export const TierButton = actionButton({
  name: "TierButton",
  props: ApiKey,
  label: (key) => `Make ${otherTier(key)}`,
  ask: (key) => ({
    title: `Change ${key.name} from ${key.tier} to ${otherTier(key)}?`,
  }),
  run: (key) =>
    SetKeyTier.make({ payload: { id: key.id, tier: otherTier(key) } }),
  done: (key) => `${key.name} is ${otherTier(key)} now`,
});

export const RemoveKeyButton = actionButton({
  name: "RemoveKeyButton",
  props: ApiKey,
  label: () => "Delete",
  ask: ({ name }) => ({
    title: `Delete the key of ${name}?`,
    description:
      "Whoever uses it is refused from then on. This can't be undone.",
    isDangerous: true,
  }),
  run: ({ id }) => RemoveApiKey.make({ payload: { id } }),
  done: ({ name }) => `Deleted the key of ${name}`,
});
