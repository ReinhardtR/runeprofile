import { Schema, Struct } from "effect";

import { BAN_REASONS, FAKE_SIGNS } from "@runeprofile/runescape/bans";

export const BanReason = Schema.Literals(Struct.keys(BAN_REASONS));
export type BanReason = typeof BanReason.Type;

/** What a new profile can have that nobody in the real game can. */
export const FakeSign = Schema.Literals(Struct.keys(FAKE_SIGNS));
export type FakeSign = typeof FakeSign.Type;
