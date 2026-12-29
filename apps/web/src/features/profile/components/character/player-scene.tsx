import { Center } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ClientOnly, Link } from "@tanstack/react-router";
import { atomWithStorage } from "jotai/utils";
import { useRef, useState } from "react";
import React from "react";
import { Euler, Object3D } from "three";
import { CanvasTexture } from "three";

import {
  ModelAnimator,
  disposeModel,
  loadModel,
} from "@runeprofile/model-renderer";
import { Backdrop } from "@runeprofile/runescape";

import { Group, getProfileModel, getProfilePetModel } from "~/core/api";
import AccountTypeIcons from "~/core/assets/account-type-icons.json";
import { SupporterName } from "~/features/supporter";
import { FloorScene } from "~/features/supporter/floor-scene";
import { GameIcon } from "~/shared/components/icons";
import { loadDefaultModel } from "~/shared/model/default-model";
import { cn } from "~/shared/utils";

/** Whether models turn. The visitor's choice, remembered. */
export const isAnimatingAtom = atomWithStorage("character-animation", true);

/**
 * Orientation and size that put a model where the card expects it. Shared rather
 * than memoised per component: nothing mutates them, and the turntable spins the
 * object's own rotation instead.
 */
const MODEL_ROTATION = new Euler(-1.55, 0, 0.1);
const MODEL_SCALE = 0.028;

/**
 * Caps the render resolution. Without this the canvas renders at the device
 * pixel ratio, which is 3 on many phones - nine times the pixels of a 1x render,
 * for a small model in a card where the difference is invisible.
 */
const CANVAS_DPR: [number, number] = [1, 2];

/**
 * Asks the browser for the integrated GPU where there is a choice. A low-poly
 * model needs nothing more, and on dual-GPU machines the default
 * ("high-performance") wakes the discrete GPU, and the switch stutters every
 * other window on the system.
 */
const CANVAS_GL = { alpha: true, powerPreference: "low-power" } as const;

/** Far away and zoomed in, so figures off to the side do not look stretched. */
const STAGE_CAMERA = {
  position: [0, 0, 14.4] as [number, number, number],
  fov: 31,
};

/**
 * How often a moving scene is redrawn. Left to itself the canvas draws at the
 * display's refresh rate, 120-144 times a second on many monitors, for a
 * gentle turntable that looks the same at 30. Capping it cuts the GPU load
 * to a fraction, and with it the lag in other tabs and windows.
 */
const ANIMATION_FPS = 30;

/**
 * Longest step a single frame may advance the animation by. In demand mode a
 * frame's delta is the whole time since the previous one, so coming back after
 * being scrolled away would otherwise jump the model forward.
 */
const MAX_FRAME_DELTA = 0.1;

/**
 * Redraws a demand-mode canvas at ANIMATION_FPS while `active`, and only while
 * the canvas is actually on screen. Scrolled away (to the collection log, say)
 * it draws nothing at all. Hidden tabs already get no animation frames.
 */
function FrameDriver({ active }: { active: boolean }) {
  const invalidate = useThree((state) => state.invalidate);
  const canvas = useThree((state) => state.gl.domElement);

  React.useEffect(() => {
    if (!active) return;

    const interval = 1000 / ANIMATION_FPS;
    let frame = 0;
    let last = 0;
    let visible = false;

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      // A millisecond of slack, so a 60Hz display lands on every second frame
      // instead of drifting to every third.
      if (now - last < interval - 1) return;
      last = now;
      invalidate();
    };

    const observer = new IntersectionObserver(([entry]) => {
      const isVisible = !!entry?.isIntersecting;
      if (isVisible === visible) return;
      visible = isVisible;
      cancelAnimationFrame(frame);
      if (visible) frame = requestAnimationFrame(tick);
    });
    observer.observe(canvas);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [active, invalidate, canvas]);

  return null;
}

/**
 * The soft blob under a character's feet.
 *
 * One texture for the whole page. It is identical every time, so building a
 * canvas and uploading a texture per card was pure waste - a group page of five
 * made five of them. Never disposed, deliberately: it outlives any one card.
 */
let sharedShadowTexture: CanvasTexture | undefined;

function shadowTexture(): CanvasTexture {
  sharedShadowTexture ??= createRadialTexture();
  return sharedShadowTexture;
}

type ModelFiles = {
  player: Promise<ArrayBuffer>;
  /** Null without a pet out. */
  pet: Promise<ArrayBuffer | null>;
};

const fetchModelFiles = (username: string): ModelFiles => ({
  player: getProfileModel({ username }),
  pet: getProfilePetModel({ username }),
});

/** A model is about 100 KB, so only the latest few are kept. */
const MAX_PRELOADED = 12;
/** Short, so a player who has synced since doesn't show in their old gear. */
const PRELOAD_TTL_MS = 60_000;
const preloaded = new Map<string, { files: ModelFiles; at: number }>();

function getPreloadedFiles(username: string) {
  const entry = preloaded.get(username);
  return entry && Date.now() - entry.at < PRELOAD_TTL_MS
    ? entry.files
    : undefined;
}

/** Downloads a player's model ahead of showing it. */
export function preloadPlayerModel(username: string) {
  if (getPreloadedFiles(username)) return;
  const entry = { files: fetchModelFiles(username), at: Date.now() };
  preloaded.delete(username);
  preloaded.set(username, entry);
  // Tried again when it is really needed.
  Promise.all([entry.files.player, entry.files.pet]).catch(() => {
    if (preloaded.get(username) === entry) preloaded.delete(username);
  });
  if (preloaded.size > MAX_PRELOADED) {
    const [oldest] = preloaded.keys();
    preloaded.delete(oldest!);
  }
}

/** How long the previous player stays up while the next one loads. */
const SWAP_GRACE_MS = 150;

/**
 * Loads a character's model, falling back to the bundled default if anything
 * goes wrong - a profile that has never synced, a network failure, a corrupt
 * file. Returns null only if even the fallback fails to parse.
 */
async function loadPlayerModel(
  username: string,
  file = getProfileModel({ username }),
): Promise<Object3D | null> {
  try {
    // A copy, since sorting a shown model rewrites its bytes in place.
    return (await loadModel((await file).slice(0))).object;
  } catch (error) {
    console.error(
      `Error loading model for ${username} - falling back to default model.`,
      error,
    );
    try {
      return (await loadDefaultModel()).object;
    } catch {
      return null;
    }
  }
}

/** An animator that stops tracking whatever it held when the scene goes away. */
function useModelAnimator(): ModelAnimator {
  const animator = React.useMemo(() => new ModelAnimator(), []);
  React.useEffect(() => () => animator.clear(), [animator]);
  return animator;
}

// The three.js canvas (and the scene hooks inside it) only work in the
// browser — never render it during SSR.
type PlayerModelProps = {
  username: string;
  isAnimating: boolean;
  /**
   * "stage" is for wide boxes: the pet stands beside the player, on the same
   * ground, instead of behind them, and all of a backdrop fits.
   */
  framing?: "card" | "stage";
  onLoadingChange?: (isLoading: boolean) => void;
  /** Drawn on the floor around the player. */
  backdrop?: Backdrop;
};

export function PlayerModel(props: PlayerModelProps) {
  return (
    <ClientOnly fallback={null}>
      <PlayerModelScene {...props} />
    </ClientOnly>
  );
}

function PlayerModelScene({
  username,
  isAnimating,
  framing = "card",
  onLoadingChange,
  backdrop,
}: PlayerModelProps) {
  const [hasLoaded, setHasLoaded] = useState(false);
  const handleLoadingChange = React.useCallback(
    (isLoading: boolean) => {
      if (!isLoading) setHasLoaded(true);
      onLoadingChange?.(isLoading);
    },
    [onLoadingChange],
  );

  return (
    <Canvas
      className={cn(
        "transition-opacity duration-500",
        !hasLoaded && "opacity-0",
      )}
      gl={CANVAS_GL}
      camera={framing === "stage" ? STAGE_CAMERA : undefined}
      dpr={CANVAS_DPR}
      flat
      // Only ever draws when asked. FrameDriver asks at a capped rate while the
      // model is animating and on screen; paused, nothing moves, so nothing
      // redraws. Anything that does change while paused invalidates explicitly.
      frameloop="demand"
    >
      <FrameDriver active={isAnimating} />
      <Model
        username={username}
        isAnimating={isAnimating}
        framing={framing}
        onLoadingChange={handleLoadingChange}
        backdrop={backdrop}
      />
    </Canvas>
  );
}

const Model = React.memo(
  ({
    username,
    isAnimating,
    framing = "card",
    onLoadingChange,
    backdrop,
  }: PlayerModelProps) => {
    const playerMeshRef = useRef<Object3D>(null);
    const petMeshRef = useRef<Object3D>(null);

    const [playerModel, setPlayerModel] = useState<Object3D>();
    /** Whose model that is, as the previous player stays up for a moment. */
    const [shownUsername, setShownUsername] = useState<string>();
    const [shownBackdrop, setShownBackdrop] = useState(backdrop);
    if (shownUsername === username && shownBackdrop !== backdrop)
      setShownBackdrop(backdrop);
    const [petModel, setPetModel] = useState<Object3D>();

    const hasModelRef = useRef(false);
    const animationTimeRef = useRef(0);
    const animator = useModelAnimator();
    // Needed because the canvas stops drawing on its own while paused.
    const invalidate = useThree((state) => state.invalidate);
    const viewWidth = useThree((state) => state.viewport.width);
    /** How far the player is turned, for the circle they stand on. */
    const turnRef = useRef(0);

    React.useEffect(() => {
      // A load that finishes after the username has moved on must not replace
      // the model of whoever is on screen now.
      let current = true;
      // The pet on screen is still the previous player's until this is true.
      let isPetSettled = false;
      const show = (
        object: Object3D | null,
        set: (value: Object3D | undefined) => void,
      ) => {
        if (current) set(object ?? undefined);
        else if (object) disposeModel(object);
      };

      // A preloaded player is there right away, and takes over without a gap.
      const grace = setTimeout(
        () => {
          setPlayerModel(undefined);
          if (!isPetSettled) setPetModel(undefined);
          onLoadingChange?.(true);
        },
        hasModelRef.current ? SWAP_GRACE_MS : 0,
      );

      const files = getPreloadedFiles(username) ?? fetchModelFiles(username);

      loadPlayerModel(username, files.player).then((object) => {
        show(object, setPlayerModel);
        if (!current) return;
        setShownUsername(username);
        if (!isPetSettled) setPetModel(undefined);
        clearTimeout(grace);
        onLoadingChange?.(false);
      });

      files.pet
        .then(async (bytes) => {
          const pet = bytes && (await loadModel(bytes.slice(0))).object;
          isPetSettled = true;
          show(pet, setPetModel);
        })
        .catch((error) => {
          // A missing pet is answered 204 and handled above, so reaching here
          // means the pet itself failed. The character still renders.
          console.error(`Error loading pet model for ${username}.`, error);
          isPetSettled = true;
          show(null, setPetModel);
        });

      return () => {
        current = false;
        clearTimeout(grace);
      };
    }, [username, onLoadingChange]);

    React.useLayoutEffect(() => {
      hasModelRef.current = !!playerModel;
      if (playerModel) animator.track(playerModel);
      if (petModel) animator.track(petModel);
      invalidate();
      return () => animator.clear();
    }, [playerModel, petModel, animator, invalidate]);

    // Once a model is replaced, its memory on the graphics card is freed.
    React.useEffect(
      () => () => {
        if (playerModel) disposeModel(playerModel);
      },
      [playerModel],
    );
    React.useEffect(
      () => () => {
        if (petModel) disposeModel(petModel);
      },
      [petModel],
    );

    useFrame((state, frameDelta) => {
      if (!playerMeshRef.current) return;
      const delta = Math.min(frameDelta, MAX_FRAME_DELTA);

      if (isAnimating) {
        animationTimeRef.current += delta;
      }

      const y = Math.sin(animationTimeRef.current);
      playerMeshRef.current.rotation.z = y;
      turnRef.current = y;

      if (petMeshRef.current) {
        petMeshRef.current.rotation.z = y / 1.5;
      }

      // After the rotations above, so sorting sees where the geometry actually
      // ended up this frame.
      animator.update(state.camera, isAnimating ? delta : 0);
    });

    const playerPosition = [0, -3, 0] as const;
    const isStage = framing === "stage";
    // Off to the side where the text would be on top of the player.
    const stageX = isStage && viewWidth < 16.5 ? viewWidth * 0.11 : 0;
    // Clear of the circle, or else as far as it fits and a step forward, so the
    // player doesn't hide it.
    const stagePetX = Math.min(3.5, viewWidth / 2 - stageX - 1);
    const [petX, petY, petZ] = isStage
      ? [Math.max(1.5, stagePetX), -3, stagePetX < 2.7 ? 1 : -1]
      : [2.5, -3.3, -3];

    return (
      <group position-x={stageX}>
        {playerModel && (
          <>
            {shownBackdrop && (
              <group position={playerPosition}>
                <FloorScene
                  backdrop={shownBackdrop}
                  isAnimating={isAnimating}
                  turnRef={turnRef}
                  isWide={isStage}
                />
              </group>
            )}
            <Model3D
              object={playerModel}
              position={playerPosition}
              rotation={MODEL_ROTATION}
              scale={MODEL_SCALE}
              shadowPosition={[0, -3.01, 0]}
              meshRef={playerMeshRef}
            />

            {petModel && (
              <Model3D
                object={petModel}
                position={[petX, petY, petZ]}
                rotation={MODEL_ROTATION}
                scale={MODEL_SCALE}
                shadowPosition={[petX, petY - 0.01, petZ]}
                meshRef={petMeshRef}
              />
            )}
          </>
        )}
      </group>
    );
  },
);

type Model3DProps = {
  object: Object3D;
  position: readonly [number, number, number];
  rotation: Euler;
  scale: number;
  /** Omit to draw no shadow. */
  shadowPosition?: [number, number, number];
  meshRef?: React.RefObject<Object3D | null>;
};

function Model3D({
  object,
  position,
  rotation,
  scale,
  shadowPosition,
  meshRef,
}: Model3DProps) {
  return (
    <>
      {/* A loaded model is a whole subtree with its own materials, not a single
          geometry, since a GLB splits by texture and by translucency.

          Keyed on the object, because a primitive cannot have its object
          swapped: switching profiles has to mount a new one. */}
      <primitive
        key={object.uuid}
        ref={meshRef}
        object={object}
        scale={scale}
        position={position}
        rotation={rotation}
      />

      {shadowPosition && (
        // Drawn before the models and without writing depth. It is a soft decal
        // on the ground, and a transparent surface that writes depth discards
        // whatever translucent geometry happens to be drawn after it - which for
        // a pet standing on its own glow meant the glow vanishing at whichever
        // angles put the disc first in three's transparent ordering.
        <mesh
          renderOrder={-1}
          rotation-x={-Math.PI / 2}
          position={shadowPosition}
          scale={1.4}
        >
          <circleGeometry args={[1, 32]} />
          <meshBasicMaterial
            map={shadowTexture()}
            transparent
            depthWrite={false}
          />
        </mesh>
      )}
    </>
  );
}

export function GroupCharacters(props: { members: Group["members"] }) {
  return (
    <ClientOnly fallback={null}>
      <GroupCharactersScene {...props} />
    </ClientOnly>
  );
}

/**
 * Drives the per-frame model work from inside the canvas, which is the only
 * place useFrame can be called. Sorting is guarded on the view having moved, so
 * a still camera settles to doing nothing after the first frame.
 */
function SceneAnimator({ animator }: { animator: ModelAnimator }) {
  useFrame((state, delta) =>
    animator.update(state.camera, Math.min(delta, MAX_FRAME_DELTA)),
  );
  return null;
}

function GroupCharactersScene({ members }: { members: Group["members"] }) {
  const [loading, setLoading] = useState(true);
  const [models, setModels] = useState<Map<string, Object3D | null>>(new Map());

  const animator = useModelAnimator();

  React.useEffect(() => {
    let current = true;
    const loaded: Object3D[] = [];

    setLoading(true);
    setModels(new Map());
    animator.clear();

    const loadAllModels = async () => {
      // Pets are not shown here, so they are not fetched. Each member's model
      // caches and revalidates on its own now that they are separate requests.
      const results = await Promise.all(
        members.map(async (member) => ({
          username: member.username,
          object: await loadPlayerModel(member.username),
        })),
      );
      if (!current) {
        // The member list changed while these were loading, so nothing here is
        // going on screen.
        results.forEach(({ object }) => object && disposeModel(object));
        return;
      }

      const newModels = new Map<string, Object3D | null>();
      results.forEach(({ username, object }) => {
        newModels.set(username, object);
        if (object) {
          loaded.push(object);
          animator.track(object);
        }
      });

      setModels(newModels);
      setLoading(false);
    };

    loadAllModels();

    return () => {
      current = false;
      animator.clear();
      loaded.forEach(disposeModel);
    };
  }, [members, animator]);

  const memberCount = members.length;

  return (
    <div className="relative w-full h-full">
      {/* Labels positioned absolutely above the canvas */}
      {!loading && (
        <div className="absolute inset-x-0 top-4 z-20 flex justify-center gap-x-6">
          {members.map((member, index) => {
            const accountTypeIcon =
              AccountTypeIcons[
                member.accountType.key as keyof typeof AccountTypeIcons
              ];

            // Calculate horizontal position to align with character model
            // Each character takes up space proportional to memberCount
            const centerOffset = index - (memberCount - 1) / 2;
            const percentageOffset =
              (centerOffset / Math.max(memberCount, 1)) * 40;

            return (
              <Link
                key={member.username}
                to="/$username"
                params={{ username: member.username }}
                style={{
                  transform: `translateX(${percentageOffset}%)`,
                }}
                className="flex items-center space-x-1.5 font-runescape text-lg font-bold solid-text-shadow hover:underline cursor-pointer bg-background/80 px-3 py-1.5 rounded-md border border-border whitespace-nowrap"
              >
                {!!accountTypeIcon && (
                  <GameIcon
                    src={accountTypeIcon}
                    alt={member.accountType.name}
                    size={18}
                    className="drop-shadow-solid"
                  />
                )}
                <SupporterName
                  username={member.username}
                  perks={member.perks}
                  className="text-osrs-white"
                />
              </Link>
            );
          })}
        </div>
      )}

      {/* Kept animating: these models do not spin, but a fire cape's texture
          still scrolls, and there is no pause control here. */}
      <Canvas gl={CANVAS_GL} dpr={CANVAS_DPR} flat frameloop="demand">
        <FrameDriver active />
        <SceneAnimator animator={animator} />
        <Center>
          {!loading && (
            <group>
              {members.map((member, index) => {
                const object = models.get(member.username);
                if (!object) return null;

                const xPosition = (index - (memberCount - 1) / 2) * 3;
                const position = [xPosition, -3, 0] as const;
                const shadowPosition: [number, number, number] = [
                  xPosition,
                  -3.01,
                  0,
                ];

                return (
                  <Model3D
                    key={member.username}
                    object={object}
                    position={position}
                    rotation={MODEL_ROTATION}
                    scale={MODEL_SCALE}
                    shadowPosition={shadowPosition}
                  />
                );
              })}
            </group>
          )}
        </Center>
      </Canvas>
    </div>
  );
}

function createRadialTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;

  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );

  gradient.addColorStop(0, "rgba(0,0,0,0.4)");
  gradient.addColorStop(1, "rgba(0,0,0,0)");

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const texture = new CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}
