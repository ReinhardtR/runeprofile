const toast = (type: "error" | "success", title: string, reason?: string) =>
  // The kit doesn't share its constructor.
  // oxlint-disable-next-line runeprofile/prefer-message-constructor
  ({
    _tag: "RequestedAdd",
    toast: {
      id: title,
      title,
      type,
      description: reason,
      priority: type === "error" ? "high" : "low",
      timeout: type === "error" ? 15_000 : 5_000,
    },
  }) as const;

export const succeeded = (title: string) => toast("success", title);
export const failed = (title: string, reason?: string) =>
  toast("error", title, reason);
