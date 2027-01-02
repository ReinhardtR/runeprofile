import accountTypeIcons from "#assets/account-type-icons-shadowed.json";
import cardTexture from "#assets/card/background-noshadow.png?inline";
import clogRankSheet from "#assets/collection-log-rank-icons.json?raw";
import caTierSheet from "#assets/combat-achievement-tier-icons.json?raw";
import boldFont from "#assets/fonts/runescape-bold.ttf?inline";
import regularFont from "#assets/fonts/runescape.ttf?inline";
import caIcon from "#assets/icons/combat-achievements-small.png?inline";
import skillsIcon from "#assets/icons/skills.png?inline";
import logoImage from "#assets/misc/logo.png?inline";
import { Cause, Effect, Number, Result, Schema } from "effect";
import { Base64 } from "effect/encoding";

import type { Profile } from "@runeprofile/contract/site/profiles";
import { escapeHtml } from "@runeprofile/image-renderer/html";
import {
  LOOKS_LEFT,
  renderModelToPng,
} from "@runeprofile/model-renderer/rasterizer";
import { badgeHtml } from "@runeprofile/runescape/badge-art";
import { nameEffectHtml } from "@runeprofile/runescape/name-effects";
import { SKILLS } from "@runeprofile/runescape/skills";
import { getLevelFromXP } from "@runeprofile/runescape/xp";
import { withCommas } from "@runeprofile/ui/numbers";

import { clogRankAt } from "../collection-log/ranks.ts";

const WIDTH = 1200;
const HEIGHT = 630;

/** Smaller for the longest names, so they still fit. */
const nameSizeOf = ({ length }: string) =>
  length > 11 ? 68 : length > 9 ? 80 : 92;

const accountTypes: Readonly<
  Record<string, { data: string; width: number; height: number }>
> = accountTypeIcons;

const SHADOW = "text-shadow: 2px 2px 0 rgba(0,0,0,0.9);";

const readSheet = Schema.decodeSync(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)),
);
// The build makes files of the icons in src/components/sprites.ts, and a
// Worker can't fetch those.
const caTierIcons = readSheet(caTierSheet);
const clogRankIcons = readSheet(clogRankSheet);

const png = (base64: string) => `data:image/png;base64,${base64}`;

const Chip = (icon: string | undefined, label: string, value: number) => `
  <div style="display: flex; flex-direction: column; gap: 16px; background-color: rgba(0,0,0,0.7); padding: 24px 22px 22px 22px; border-radius: 4px; border-style: solid; border-width: 2px; border-top-color: #4b473d; border-left-color: #45413a; border-bottom-color: #24221e; border-right-color: #2b2924;">
    <div style="display: flex; align-items: center; gap: 14px;">
      <img src="${icon}" width="24" height="24" />
      <span style="font-size: 21px; color: #ff981f; ${SHADOW}">${label}</span>
    </div>
    <span style="font-size: 42px; font-weight: 700; color: #ffff00; line-height: 1; ${SHADOW}">${withCommas(value)}</span>
  </div>`;

const Chips = (profile: Profile) => {
  const { skills, items, combatAchievementTiers } = profile;
  // Skills the player has no XP in are still level 1.
  const totalLevel = Number.sumAll(
    SKILLS.map((skill) =>
      getLevelFromXP(skills.find(({ name }) => name === skill)?.xp ?? 0),
    ),
  );
  const tasks = Number.sumAll(
    combatAchievementTiers.map(({ completedCount }) => completedCount),
  );
  const rankIcon = clogRankIcons[clogRankAt(items.length)];
  const tierIcon = caTierIcons[`${profile.combatAchievementTierReached}`];
  return `
    <div style="display: flex; gap: 32px;">
      ${Chip(skillsIcon, "Total Lvl", totalLevel)}
      ${Chip(rankIcon && png(rankIcon), "Clog", items.length)}
      ${Chip(tierIcon ? png(tierIcon) : caIcon, "CAs", tasks)}
    </div>`;
};

const Name = ({ username, accountType, perks }: Profile) => {
  const name = escapeHtml(username);
  const size = nameSizeOf(username);
  const shadow = "4px 4px 0 rgba(0,0,0,0.9)";
  const icon = accountTypes[accountType.key];
  return `
    <div style="display: flex; align-items: center; gap: 8px;">
      ${
        icon
          ? `<img src="${png(icon.data)}" width="${icon.width}" height="${icon.height}" />`
          : ""
      }
      ${
        perks?.nameEffect
          ? nameEffectHtml({ name, effect: perks.nameEffect, size, shadow })
          : `<span style="font-size: ${size}px; font-weight: 700; line-height: 1; color: #ffffff; text-shadow: ${shadow};">${name}</span>`
      }
      ${perks ? badgeHtml(perks.badge, 52, "margin-left: 12px;") : ""}
    </div>`;
};

const Line = (width: number, colors: string) =>
  `<div style="display: flex; width: ${width}px; height: 2px; background-image: linear-gradient(to right, ${colors});"></div>`;

/** The player on the right, with what they carry behind their name. */
const WithPlayer = (profile: Profile, player: string) => `
  <img src="${player}" width="${WIDTH}" height="${HEIGHT}" style="position: absolute; left: 0; top: 0;" />
  ${Logo}
  <div style="display: flex; flex-direction: column; justify-content: center; gap: 48px; position: absolute; left: 84px; top: 0; bottom: 0;">
    <div style="display: flex; flex-direction: column; gap: 24px;">
      ${Name(profile)}
      ${Line(460, "rgba(255,152,31,0.85), rgba(255,152,31,0)")}
    </div>
    ${Chips(profile)}
  </div>`;

const WithoutPlayer = (profile: Profile) => `
  ${Logo}
  <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 48px; position: absolute; left: 0; right: 0; top: 0; bottom: 0;">
    <div style="display: flex; flex-direction: column; align-items: center; gap: 24px;">
      ${Name(profile)}
      ${Line(520, "rgba(255,152,31,0), rgba(255,152,31,0.85), rgba(255,152,31,0)")}
    </div>
    ${Chips(profile)}
    <span style="font-size: 26px; color: #9f9f9f; ${SHADOW}">runeprofile.com</span>
  </div>`;

const Logo = `<img src="${logoImage}" width="52" height="52" style="position: absolute; left: 84px; top: 48px; opacity: 0.62;" />`;

const Backdrop = (style: string) =>
  `<div style="display: flex; position: absolute; left: 0; top: 0; width: ${WIDTH}px; height: ${HEIGHT}px; ${style}"></div>`;

const Card = (content: string) => `
  <div style="display: flex; position: relative; width: ${WIDTH}px; height: ${HEIGHT}px; background-color: #0d0d0c; font-family: 'RuneScape';">
    ${Backdrop(`background-image: url(${cardTexture}); background-repeat: repeat; background-size: 60px 60px; opacity: 0.9;`)}
    ${Backdrop("background-image: radial-gradient(circle at 14% 10%, rgba(255,152,31,0.10) 0%, rgba(255,152,31,0) 45%);")}
    ${Backdrop("background-image: radial-gradient(circle at 82% 46%, rgba(93,74,214,0.20) 0%, rgba(93,74,214,0) 40%);")}
    ${Backdrop("background-image: radial-gradient(circle at 45% 42%, rgba(0,0,0,0.5) 30%, rgba(0,0,0,0.75) 100%);")}
    ${content}
  </div>`;

/** Their upper body, with the head at three quarters of the width. */
const drawPlayer = Effect.fn("drawPlayer")(function* (model: ArrayBuffer) {
  const image = yield* Effect.tryPromise(() =>
    renderModelToPng(model, {
      width: WIDTH,
      height: HEIGHT,
      yaw: LOOKS_LEFT,
      cropTop: 0.5,
      cropRef: "body",
      fit: "height",
      centerOn: "head",
      headroomTop: 0.143,
      anchorX: 0.75,
      supersample: 2,
    }),
  );
  return png(Base64.encode(image));
});

/** A Worker can't fetch its own files, so the fonts are in its code. */
const fontData = (uri: string) => {
  const bytes = Base64.decode(uri.slice(uri.indexOf(",") + 1));
  return Uint8Array.from(Result.getOrThrow(bytes)).buffer;
};

/** The picture that shows up with a link to a player's page. */
export const drawShareImage = Effect.fn("drawShareImage")(function* (
  profile: Profile,
  model: ArrayBuffer | undefined,
) {
  const player =
    model &&
    (yield* drawPlayer(model).pipe(
      Effect.catch((error) =>
        Effect.logWarning("Sharing without the player", Cause.fail(error)).pipe(
          Effect.as(undefined),
        ),
      ),
    ));
  const { renderPng } = yield* Effect.promise(
    () => import("@runeprofile/image-renderer"),
  );
  const html = Card(
    player ? WithPlayer(profile, player) : WithoutPlayer(profile),
  );
  return yield* Effect.tryPromise(() =>
    renderPng(html, {
      width: WIDTH,
      height: HEIGHT,
      fonts: [
        { name: "RuneScape", data: fontData(regularFont), weight: 400 },
        { name: "RuneScape", data: fontData(boldFont), weight: 700 },
      ],
    }),
  );
});
