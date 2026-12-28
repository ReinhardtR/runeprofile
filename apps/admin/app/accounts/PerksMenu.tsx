"use client";

import {
  changeClanStaff,
  setEarlySupporter,
  setFreeClanPerks,
} from "@/app/accounts/actions";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { ChevronDown, Flag, Heart, PencilRuler } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

interface Perks {
  isEarlySupporter: boolean;
  hasFreeClanPerks: boolean;
  isClanStaff: boolean;
}

const PERKS: {
  key: keyof Perks;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  /** Saves it, and returns what it is now. */
  save: (id: string, isOn: boolean) => Promise<boolean>;
}[] = [
  {
    key: "isEarlySupporter",
    label: "Early Supporter",
    description: "Supporter perks for life, for Ko-fi donors",
    icon: Heart,
    save: async (id, isOn) =>
      (await setEarlySupporter(id, isOn)).isEarlySupporter,
  },
  {
    key: "hasFreeClanPerks",
    label: "Free Clan Perks",
    description: "Clan perks without Patreon",
    icon: Flag,
    save: async (id, isOn) =>
      (await setFreeClanPerks(id, isOn)).hasFreeClanPerks,
  },
  {
    key: "isClanStaff",
    label: "Clan Staff",
    description:
      "Helps to run the clan they are in now, as if its owner picked them",
    icon: PencilRuler,
    save: async (id, isOn) => (await changeClanStaff(id, isOn)).isClanStaff,
  },
];

/** Everything an admin can give a player. The button shows what they have. */
export function PerksMenu({
  id,
  username,
  initialPerks,
}: {
  id: string;
  username: string;
  initialPerks: Perks;
}) {
  const [perks, setPerks] = useState<Perks>({
    isEarlySupporter: initialPerks.isEarlySupporter,
    hasFreeClanPerks: initialPerks.hasFreeClanPerks,
    isClanStaff: initialPerks.isClanStaff,
  });
  const [saving, setSaving] = useState<keyof Perks | null>(null);

  const change = async (perk: (typeof PERKS)[number], isOn: boolean) => {
    if (!isOn && !confirm(`Remove ${perk.label} from ${username}?`)) return;
    setSaving(perk.key);
    try {
      const saved = await perk.save(id, isOn);
      setPerks((now) => ({ ...now, [perk.key]: saved }));
    } catch (error) {
      console.error(`Failed to change ${perk.label}:`, error);
      toast.error(`Could not change ${perk.label} for ${username}`);
    } finally {
      setSaving(null);
    }
  };

  const given = PERKS.filter((perk) => perks[perk.key]);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="outline"
          title={given.map((perk) => perk.label).join(", ") || "No perks given"}
        >
          Perks
          {given.map(({ key, icon: Icon }) => (
            <Icon key={key} className="h-3 w-3 text-primary" />
          ))}
          <ChevronDown className="h-3 w-3 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-4">
        {PERKS.map((perk) => (
          <label key={perk.key} className="flex items-start gap-3">
            <perk.icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="flex-1">
              <span className="block text-sm font-medium">{perk.label}</span>
              <span className="block text-xs text-muted-foreground">
                {perk.description}
              </span>
            </span>
            <Switch
              checked={perks[perk.key]}
              disabled={saving !== null}
              onCheckedChange={(isOn) => change(perk, isOn)}
            />
          </label>
        ))}
      </PopoverContent>
    </Popover>
  );
}
