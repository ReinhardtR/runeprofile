import type { NameEffect } from "./cosmetics.ts";

/**
 * The colors of each effect, left to right. Used by the website, and by the
 * link previews and Discord cards, which show the same gradient standing still. The
 * first and last color match, so the gradient can loop.
 */
export const NAME_EFFECT_COLORS: Record<
  NameEffect,
  { colors: string[]; glow: string }
> = {
  gold: {
    colors: ["#e8a91c", "#fff3b8", "#e8a91c", "#ffd35c", "#e8a91c"],
    glow: "rgba(255,190,40,0.4)",
  },
  ember: {
    colors: ["#ff5a1f", "#ffb13d", "#ff5a1f", "#ff8a2a", "#ff5a1f"],
    glow: "rgba(255,90,10,0.55)",
  },
  frost: {
    colors: ["#7cc6f5", "#ffffff", "#7cc6f5", "#b6e3ff", "#7cc6f5"],
    glow: "rgba(90,180,255,0.5)",
  },
  venom: {
    colors: ["#3fbf5a", "#b4f26a", "#3fbf5a", "#2fa88a", "#3fbf5a"],
    glow: "rgba(80,220,90,0.45)",
  },
  blood: {
    colors: ["#d3232f", "#ff7a6b", "#d3232f", "#a3122a", "#d3232f"],
    glow: "rgba(230,30,50,0.55)",
  },
  void: {
    colors: ["#9a56f0", "#e3b8ff", "#9a56f0", "#6f4be0", "#9a56f0"],
    glow: "rgba(150,80,255,0.55)",
  },
  prismatic: {
    colors: [
      "#ff8f8f",
      "#ffd37a",
      "#9df0a0",
      "#82cfff",
      "#c3a0ff",
      "#ff9fd0",
      "#ff8f8f",
    ],
    glow: "rgba(170,160,255,0.4)",
  },
};

export const nameGradient = (effect: NameEffect) =>
  `linear-gradient(to right, ${NAME_EFFECT_COLORS[effect].colors.join(", ")})`;

/**
 * The name for the image renderer. `name` must already be escaped. A gradient
 * can't have a text shadow, as it would show through the letters, so the shadow
 * and glow are a second copy underneath.
 */
export function nameEffectHtml(params: {
  name: string;
  effect: NameEffect;
  size: number;
  shadow: string;
}) {
  const { name, effect, size, shadow } = params;
  const font = `font-size: ${size}px; font-weight: 700; line-height: 1;`;
  const glow = `0 0 ${size * 0.3}px ${NAME_EFFECT_COLORS[effect].glow}`;
  return `
    <div style="display: flex; position: relative;">
      <span style="${font} position: absolute; left: 0; top: 0; color: #000000; text-shadow: ${shadow}, ${glow};">${name}</span>
      <span style="${font} color: transparent; background-image: ${nameGradient(effect)}; background-clip: text;">${name}</span>
    </div>`;
}
