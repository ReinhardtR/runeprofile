import React from "react";

import { Backdrop } from "@runeprofile/runescape";

import "~/features/supporter/supporter.css";

/** An animated scene behind the player's model. Pauses along with the model. */
export function ModelBackdrop({
  backdrop,
  isAnimating,
}: {
  backdrop: Backdrop;
  isAnimating: boolean;
}) {
  const Scene = SCENES[backdrop];
  return (
    <div
      aria-hidden
      data-paused={!isAnimating}
      className="backdrop pointer-events-none absolute inset-[7px] overflow-hidden"
    >
      <Scene />
    </div>
  );
}

const fog = (seed: number, frequency: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='400' height='340'><filter id='n' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='${frequency}' numOctaves='4' seed='${seed}' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .62  0 0 0 0 .68  0 0 0 0 .72  2.6 0 0 0 -1.15'/></filter><rect width='400' height='340' filter='url(#n)'/></svg>`,
  )}")`;

/** Fog that hangs low and drifts past the player. */
function Mist() {
  return (
    <div className="absolute inset-0 [mask-image:radial-gradient(ellipse_85%_60%_at_50%_88%,black_10%,transparent_100%)]">
      {[
        { image: fog(4, "0.008 0.02"), seconds: 60, opacity: 0.6 },
        { image: fog(11, "0.012 0.03"), seconds: 34, opacity: 0.45 },
      ].map(({ image, seconds, opacity }, index) => (
        <div
          key={index}
          // One tile wider than the card, so it can slide by exactly one.
          className="absolute inset-y-0 left-0 w-[calc(100%+400px)]"
          style={{
            backgroundImage: image,
            opacity,
            animation: `backdrop-drift ${seconds}s linear infinite ${index ? "reverse" : ""}`,
          }}
        />
      ))}
    </div>
  );
}

// Fixed values, so the server and browser draw the same particles.
const PARTICLES = Array.from({ length: 34 }, (_, i) => ({
  left: 4 + ((i * 37) % 92),
  top: (i * 53) % 78,
  size: i % 4 === 0 ? 3 : 2,
  duration: 4.5 + ((i * 13) % 40) / 10,
  delay: -((i * 29) % 80) / 10,
  sway: ((i * 17) % 50) - 25,
}));

const particleStyle = (style: React.CSSProperties & { "--sway"?: string }) =>
  style;

const EMBER_COLORS = ["#ff9a2e", "#ff6a1a", "#ffc861"];

/** Standing over a fire: a low glow and pixel embers. */
function Embers() {
  return (
    <>
      <div
        className="absolute inset-0 bg-[radial-gradient(ellipse_75%_42%_at_50%_104%,rgb(255_104_20/0.42),rgb(190_50_10/0.16)_50%,transparent_100%)]"
        style={{ animation: "backdrop-flicker 3.2s ease-in-out infinite" }}
      />
      {PARTICLES.slice(0, 22).map((p, i) => (
        <span
          key={i}
          className="absolute -bottom-1"
          style={particleStyle({
            left: `${p.left}%`,
            width: p.size,
            height: p.size,
            background: EMBER_COLORS[i % 3],
            boxShadow: `0 0 5px ${EMBER_COLORS[i % 3]}`,
            "--sway": `${p.sway}px`,
            animation: `backdrop-rise ${p.duration}s linear ${p.delay}s infinite`,
          })}
        />
      ))}
    </>
  );
}

const RUNES = [
  "M-4 7V-7L4 0-4 3",
  "M-4 7V-7M-4-3 4-7M-4 3 4-1",
  "M0 7V-7M-5-2 0-7 5-2",
  "M-4-7V7M4-7V7M-4-3 4 3",
  "M-4 7 4-7M-4-7 4 7",
  "M4-7-3 0 4 7",
];

/** A rune circle on the floor, like a teleport about to go off. */
function RuneCircle() {
  return (
    <>
      <div
        className="absolute inset-0 bg-[radial-gradient(ellipse_62%_34%_at_50%_88%,rgb(70_130_220/0.24),transparent_100%),linear-gradient(to_top,rgb(70_130_220/0.09),transparent_55%)]"
        style={{ animation: "backdrop-pulse 5s ease-in-out infinite" }}
      />
      <div className="absolute bottom-[-78px] left-1/2 -ml-[115px] size-[230px] [transform:scaleY(0.32)]">
        <svg
          viewBox="-100 -100 200 200"
          className="size-full overflow-visible opacity-85 [filter:drop-shadow(0_0_4px_#2f66b0)]"
          fill="none"
          stroke="#5f8fc9"
          style={{ animation: "backdrop-spin 40s linear infinite" }}
        >
          <circle r="96" strokeWidth="2.5" />
          <circle r="72" strokeWidth="1.5" />
          {/* An eight-pointed star: two squares, an eighth of a turn apart. */}
          <path d="M-51-51H51V51H-51ZM0-72 72 0 0 72-72 0Z" strokeWidth="1.5" />
          {Array.from({ length: 12 }, (_, i) => (
            <path
              key={i}
              d={RUNES[i % RUNES.length]}
              transform={`rotate(${i * 30}) translate(0 -84)`}
              strokeWidth="2.5"
            />
          ))}
        </svg>
      </div>
      {PARTICLES.slice(0, 10).map((p, i) => (
        <span
          key={i}
          className="absolute bottom-3 size-0.5 bg-[#8fc0ff] shadow-[0_0_4px_#5f9fff]"
          style={particleStyle({
            left: `${20 + p.left * 0.6}%`,
            "--sway": "0px",
            animation: `backdrop-rise ${p.duration * 1.6}s linear ${p.delay}s infinite`,
          })}
        />
      ))}
    </>
  );
}

/** One shaft of light from above, with dust hanging in it. */
function LightShaft() {
  return (
    <>
      {/* Blurred from outside: clipping happens after an element's own blur. */}
      <div className="absolute -top-6 left-1/2 h-[108%] w-[230px] -translate-x-1/2 blur-[12px]">
        <div className="size-full bg-[linear-gradient(rgb(255_240_210/0.28),rgb(255_240_210/0.11)_75%,transparent)] [clip-path:polygon(38%_0,62%_0,96%_100%,4%_100%)]" />
      </div>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_50%_11%_at_50%_90%,rgb(255_240_210/0.22),transparent_100%)]" />
      {PARTICLES.slice(0, 16).map((p, i) => (
        <span
          key={i}
          className="absolute bottom-2 size-0.5 bg-[#fff3d6]/60"
          style={particleStyle({
            left: `${25 + p.left / 2}%`,
            "--sway": `${p.sway}px`,
            animation: `backdrop-rise ${p.duration * 4}s linear ${p.delay * 4}s infinite`,
          })}
        />
      ))}
    </>
  );
}

/** A clear night: twinkling stars, and now and then one that falls. */
function Starfall() {
  return (
    <>
      <div className="absolute inset-0 bg-[linear-gradient(rgb(28_34_84/0.62),rgb(60_38_92/0.34)_55%,transparent_92%)]" />
      {PARTICLES.map((p, i) => (
        <span
          key={i}
          className="absolute bg-[#dfe6ff]"
          style={{
            left: `${p.left}%`,
            top: `${p.top}%`,
            width: p.size - 1,
            height: p.size - 1,
            animation: `backdrop-twinkle ${p.duration}s ease-in-out ${p.delay}s infinite`,
          }}
        />
      ))}
      {[
        { left: 92, top: 4, delay: 0 },
        { left: 62, top: -4, delay: -3.4 },
        { left: 106, top: 24, delay: -6.1 },
      ].map(({ left, top, delay }) => (
        <span
          key={delay}
          className="absolute h-px w-16 bg-[linear-gradient(to_right,white,transparent)]"
          style={{
            left: `${left}%`,
            top: `${top}%`,
            animation: `backdrop-fall 9s linear ${delay}s infinite`,
          }}
        />
      ))}
    </>
  );
}

/** Slow snow, with a pale drift along the floor. */
function Snowfall() {
  return (
    <>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_22%_at_50%_100%,rgb(200_220_240/0.3),transparent_100%),linear-gradient(rgb(120_150_190/0.1),transparent_70%)]" />
      {PARTICLES.map((p, i) => (
        <span
          key={i}
          className="absolute -top-1 bg-[#e8f1fb]"
          style={particleStyle({
            left: `${p.left}%`,
            width: p.size,
            height: p.size,
            opacity: i % 3 ? 0.55 : 0.9,
            "--sway": `${p.sway}px`,
            animation: `backdrop-snow ${p.duration * 2}s linear ${p.delay * 2}s infinite`,
          })}
        />
      ))}
    </>
  );
}

const SCENES: Record<Backdrop, () => React.ReactNode> = {
  mist: Mist,
  embers: Embers,
  "rune-circle": RuneCircle,
  "light-shaft": LightShaft,
  starfall: Starfall,
  snowfall: Snowfall,
};
