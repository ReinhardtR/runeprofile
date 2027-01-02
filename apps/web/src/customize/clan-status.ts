import type { ClanCustomization } from "@runeprofile/contract/site/customize";

import { hasClaimNews } from "./claim-button.ts";

/** Why the page of the clan can't be saved, or what happens when it is. */
export const explanationOf = (customization: ClanCustomization) => {
  const { username, clan, hasClanPerks, isCovered, elsewhere, patreon } =
    customization;
  const { status, management, sharedBy, waiting } = customization;
  if (!clan) {
    return `${username} isn't in a clan on RuneProfile. If you just joined one, or turned off "Include Clan in Profile" in the plugin, update your profile first.`;
  }
  if (!clan.canEdit) {
    // Who owns it in the game gets told how to claim it.
    return management && hasClaimNews(management)
      ? undefined
      : `Only the owner of ${clan.name} and their staff can change its page, and ${username} is neither. Ask the owner to add you as staff. If you own it yourself, update your profile in the plugin first.`;
  }
  if (status === "blocked") {
    return "This clan's page was turned down or taken off. Ask on our Discord if you think that's wrong.";
  }
  if (!hasClanPerks) {
    // Without a Patreon the note under the connect button says it.
    return patreon
      ? "Your Patreon is connected, but without the Clan Supporter tier. Once you have it, you can save your clan's page here."
      : undefined;
  }
  if (elsewhere) {
    return `Your Patreon covers one clan page, and that's the one from ${elsewhere} now. You can use it for this clan instead. The other page then stops showing.`;
  }
  if (status !== null && !isCovered) {
    return "Your clan's page isn't showing right now. Save it to put your Patreon on it.";
  }
  if (status === "pending") {
    return "Sent in. It shows on your clan's page once we've checked it. You can still make changes.";
  }
  if (waiting) {
    return "You can still change what waits for our approval.";
  }
  if (status === "approved") {
    const paid = sharedBy === null ? "" : `${sharedBy} pays for this page. `;
    return `${paid}Changes show on your clan's page right away.`;
  }
  return "We check each clan once before its page shows. After that, changes show right away.";
};

export const canSave = (customization: ClanCustomization) => {
  const { clan, hasClanPerks, status } = customization;
  return clan?.canEdit === true && hasClanPerks && status !== "blocked";
};

/** What the button to save says, before any of it is saved. */
export const saveLabelOf = (
  { elsewhere, status, isCovered }: ClanCustomization,
  isChanged: boolean,
) => {
  if (elsewhere) return "Use it for this clan instead";
  if (status === null) return "Send in for approval";
  return isChanged || !isCovered ? "Save clan page" : "Saved";
};
