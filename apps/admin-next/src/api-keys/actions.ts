import { actionButton } from "../components/action-button.ts";
import { ApiKey } from "./api-keys-api.ts";
import { RemoveApiKey, SetKeyActive, SetKeyTier } from "./queries.ts";

/** The API remembers a key that long. */
const STILL_WORKS = "can work for 5 more minutes";

export const ActiveButton = actionButton({
  name: "ActiveButton",
  props: ApiKey,
  variant: "ghost",
  size: "small",
  label: ({ isActive }) => (isActive ? "Turn off" : "Turn on"),
  fullLabel: ({ isActive, name }) =>
    `${isActive ? "Turn off" : "Turn on"} ${name}`,
  run: ({ id, isActive }) =>
    SetKeyActive.make({ payload: { id, isActive: !isActive } }),
  done: ({ isActive, name }) =>
    isActive ? `Turned off ${name}. It ${STILL_WORKS}.` : `Turned on ${name}`,
});

const otherTier = ({ tier }: ApiKey) =>
  tier === "standard" ? "partner" : "standard";

export const TierButton = actionButton({
  name: "TierButton",
  props: ApiKey,
  variant: "ghost",
  size: "small",
  label: (key) => `Make ${otherTier(key)}`,
  fullLabel: (key) => `Make ${otherTier(key)}: ${key.name}`,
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
  variant: "quietDanger",
  size: "small",
  label: () => "Delete",
  fullLabel: ({ name }) => `Delete ${name}`,
  ask: ({ name }) => ({
    title: `Delete the key of ${name}?`,
    description: `It ${STILL_WORKS}. This can't be undone.`,
    isDangerous: true,
  }),
  run: ({ id }) => RemoveApiKey.make({ payload: { id } }),
  done: ({ name }) => `Deleted the key of ${name}`,
});
