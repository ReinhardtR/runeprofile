import type { ResendResult } from "@runeprofile/contract/admin-rpc";

interface Outcome {
  readonly isSent: boolean;
  readonly message: string;
}

const SKIPPED = {
  no_activities: "There was nothing to send.",
  no_watching_channels:
    "This channel doesn't watch the player or clan anymore.",
};

const count = (amount: number, one: string, many: string) =>
  `${amount} ${amount === 1 ? one : many}`;

const notSent = (message: string): Outcome => ({ isSent: false, message });

export const outcomeOf = (
  { activitiesNotFound, channels, skipped }: ResendResult,
  asked: number,
): Outcome => {
  if (skipped !== undefined) return notSent(SKIPPED[skipped]);
  const [channel] = channels;
  if (channel === undefined) return notSent("Nothing was sent.");
  const { activityCount, error, messagesSent } = channel;
  if (error !== undefined) {
    return notSent(
      messagesSent > 0
        ? `${count(messagesSent, "message was", "messages were")} posted before Discord refused the next one: ${error}. Check the channel before you send again.`
        : `Discord refused the message: ${error}`,
    );
  }
  if (activityCount === 0) {
    return notSent(
      "The channel's filters hide all of these. Ignore the filters to send them anyway.",
    );
  }
  const hidden = asked - activitiesNotFound - activityCount;
  return {
    isSent: true,
    message: [
      `Sent ${count(activityCount, "activity", "activities")} in ${count(messagesSent, "message", "messages")}.`,
      hidden > 0 && `${hidden} hidden by the channel's filters.`,
      activitiesNotFound > 0 && `${activitiesNotFound} could not be loaded.`,
    ]
      .filter((part) => part !== false)
      .join(" "),
  };
};
