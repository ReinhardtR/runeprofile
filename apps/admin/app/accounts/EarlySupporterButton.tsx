"use client";

import { setEarlySupporter } from "@/app/accounts/actions";
import { Button } from "@/components/ui/button";
import { Heart, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export function EarlySupporterButton({
  id,
  username,
  isEarlySupporter,
}: {
  id: string;
  username: string;
  isEarlySupporter: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [active, setActive] = useState(isEarlySupporter);

  const handleClick = async () => {
    if (active && !confirm(`Remove early supporter from ${username}?`)) return;
    setPending(true);
    try {
      const result = await setEarlySupporter(id, !active);
      setActive(result.isEarlySupporter);
    } catch (error) {
      console.error("Failed to change early supporter:", error);
      toast.error(`Could not change early supporter for ${username}`);
    } finally {
      setPending(false);
    }
  };

  return (
    <Button
      type="button"
      size="sm"
      variant={active ? "default" : "outline"}
      onClick={handleClick}
      disabled={pending}
      title={
        active
          ? "Has the supporter perks for life. Click to remove"
          : "Give the supporter perks for life, for Ko-fi donors"
      }
    >
      {pending ? (
        <LoaderCircle className="h-3 w-3 mr-1 animate-spin" />
      ) : (
        <Heart className="h-3 w-3 mr-1" />
      )}
      Early Supporter
    </Button>
  );
}
