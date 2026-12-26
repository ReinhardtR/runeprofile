"use client";

import {
  setClanEditor,
  setEarlySupporter,
  setFreeClanPerks,
} from "@/app/accounts/actions";
import { Button } from "@/components/ui/button";
import { Flag, Heart, LoaderCircle, PencilRuler } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

function PerkButton({
  label,
  username,
  isActive,
  icon: Icon,
  title,
  onChange,
}: {
  label: string;
  username: string;
  isActive: boolean;
  icon: React.ComponentType<{ className?: string }>;
  title: { on: string; off: string };
  /** Saves it, and returns what it is now. */
  onChange: (isActive: boolean) => Promise<boolean>;
}) {
  const [pending, setPending] = useState(false);
  const [active, setActive] = useState(isActive);

  const handleClick = async () => {
    const perk = label.toLowerCase();
    if (active && !confirm(`Remove ${perk} from ${username}?`)) return;
    setPending(true);
    try {
      setActive(await onChange(!active));
    } catch (error) {
      console.error(`Failed to change ${perk}:`, error);
      toast.error(`Could not change ${perk} for ${username}`);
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
      title={active ? title.on : title.off}
    >
      {pending ? (
        <LoaderCircle className="h-3 w-3 mr-1 animate-spin" />
      ) : (
        <Icon className="h-3 w-3 mr-1" />
      )}
      {label}
    </Button>
  );
}

export const EarlySupporterButton = (props: {
  id: string;
  username: string;
  isEarlySupporter: boolean;
}) => (
  <PerkButton
    label="Early Supporter"
    username={props.username}
    isActive={props.isEarlySupporter}
    icon={Heart}
    title={{
      on: "Has the supporter perks for life. Click to remove",
      off: "Give the supporter perks for life, for Ko-fi donors",
    }}
    onChange={async (next) =>
      (await setEarlySupporter(props.id, next)).isEarlySupporter
    }
  />
);

export const FreeClanPerksButton = (props: {
  id: string;
  username: string;
  hasFreeClanPerks: boolean;
}) => (
  <PerkButton
    label="Free Clan Perks"
    username={props.username}
    isActive={props.hasFreeClanPerks}
    icon={Flag}
    title={{
      on: "Has the clan perks without Patreon. Click to remove",
      off: "Give the clan perks without Patreon",
    }}
    onChange={async (next) =>
      (await setFreeClanPerks(props.id, next)).hasFreeClanPerks
    }
  />
);

export const ClanEditorButton = (props: {
  id: string;
  username: string;
  isClanEditor: boolean;
}) => (
  <PerkButton
    label="Clan Editor"
    username={props.username}
    isActive={props.isClanEditor}
    icon={PencilRuler}
    title={{
      on: "Can change their clan's page without being its owner. Click to remove",
      off: "Let them change their clan's page without being its owner. They still need clan perks",
    }}
    onChange={async (next) =>
      (await setClanEditor(props.id, next)).isClanEditor
    }
  />
);
