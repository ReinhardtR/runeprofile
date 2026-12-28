"use client";

import { Input } from "@/components/ui/input";
import { useState } from "react";

import { ActionButton } from "./ActionButton";
import { blockClan } from "./actions";

export function BlockClanForm() {
  const [name, setName] = useState("");
  return (
    <div className="flex max-w-sm items-center gap-2">
      <Input
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Clan name"
        aria-label="Clan name"
      />
      <ActionButton
        question={`Block ${name}? Its page stops showing and nobody can manage it.`}
        action={async () => {
          await blockClan(name);
          setName("");
        }}
      >
        Block clan
      </ActionButton>
    </div>
  );
}
