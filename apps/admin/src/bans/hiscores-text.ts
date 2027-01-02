import type { RefusedProfile } from "./bans-api.ts";

export const hiscoresText = ({
  isOnHiscores,
}: Pick<RefusedProfile, "isOnHiscores">): string =>
  isOnHiscores ? "On the hiscores with other XP" : "Not on the hiscores";
