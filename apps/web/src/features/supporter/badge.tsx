import { SUPPORTER_BADGES, SupporterBadge } from "@runeprofile/runescape";

type Drawing = { colors: Record<string, string>; rows: string[] };

// One character per pixel.
const DRAWINGS: Record<SupporterBadge, Drawing> = {
  supporter: {
    colors: {
      o: "#17132e",
      a: "#8f94ff",
      b: "#5f63e6",
      c: "#4144b0",
      w: "#fff",
    },
    rows: [
      "..ooo...ooo..",
      ".oaaao.oaabo.",
      "oawwaaoaabbbo",
      "oawaaaaabbbbo",
      "oaaaaaabbbbco",
      "oaaaaabbbbbco",
      ".oaaabbbbbco.",
      "..oabbbbbco..",
      "...obbbbco...",
      "....obbco....",
      ".....oco.....",
      "......o......",
    ],
  },
  "early-supporter": {
    colors: {
      o: "#2b1a05",
      a: "#ffe27a",
      b: "#f0b429",
      c: "#b87812",
      w: "#fff",
    },
    rows: [
      "......o......",
      ".....oao.....",
      ".....oao.....",
      "....oawbo....",
      "ooooowabooooo",
      "oaaaawabbbbco",
      ".oaaaaabbbco.",
      "..oaaabbbco..",
      "..oaaabbbbo..",
      ".oaaabobbbco.",
      ".oaboo.ooco..",
      ".ooo.....ooo.",
    ],
  },
};

/** The pixel badge next to a supporter's name. */
export function Badge({
  badge,
  size = 18,
  className,
}: {
  badge: SupporterBadge;
  size?: number;
  className?: string;
}) {
  const { colors, rows } = DRAWINGS[badge];
  const label = SUPPORTER_BADGES[badge];
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${rows[0]?.length} ${rows.length}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={className}
    >
      <title>{label}</title>
      {rows.flatMap((row, y) =>
        [...row].map(
          (pixel, x) =>
            colors[pixel] && (
              <rect
                key={`${x}-${y}`}
                x={x}
                y={y}
                width={1}
                height={1}
                fill={colors[pixel]}
              />
            ),
        ),
      )}
    </svg>
  );
}
