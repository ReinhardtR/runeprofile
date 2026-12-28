"use client";

import { Button } from "@/components/ui/button";
import { useState } from "react";
import { toast } from "sonner";

/** Runs a server action, after asking when it matters. */
export function ActionButton({
  action,
  question,
  variant = "outline",
  children,
}: {
  action: () => Promise<void>;
  question?: string;
  variant?: "default" | "outline";
  children: React.ReactNode;
}) {
  const [isBusy, setIsBusy] = useState(false);
  const run = async () => {
    if (question && !confirm(question)) return;
    setIsBusy(true);
    try {
      await action();
    } catch (error) {
      console.error("Failed to change the clan:", error);
      toast.error("That didn't work. Reload and look again.");
    } finally {
      setIsBusy(false);
    }
  };
  return (
    <Button size="sm" variant={variant} disabled={isBusy} onClick={run}>
      {children}
    </Button>
  );
}
