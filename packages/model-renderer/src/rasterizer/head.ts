import { type Body, findBody } from "./body";
import type { ParsedModel } from "./ply";

/** The game puts a player together in this order: a hat first, a beard last. */
const HAT_FACES = 30;
const BEARD_FACES = 10;
/** Players have more than 450. */
const MIN_PLAYER_FACES = 300;
/** No hat is this small, but a crystal has facets that are. */
const MIN_HAT_SIZE = 2;
/** Anything larger is more than one thing, like boots, or is held. */
const MAX_HAT_SIZE = 10;
const MAX_BEARD_SIZE = 12;
/** On one head, a hat and a beard are this close. */
const MAX_BETWEEN = 30;
/** When the head of who stands isn't where they look highest. */
const MISSED = 26.5;
/** From the middle of a head to where its picture starts. */
const HALF_HEAD = 22;
const HALF_TRUNK = 30;

type Point = readonly [x: number, y: number, z: number];

type Part = {
  /** In the model, where a player looks towards -y and z goes up */
  middle: Point;
  size: number;
  /** As the camera sees it */
  seen: Point;
};

const median = (numbers: number[]) =>
  numbers.sort((a, b) => a - b)[numbers.length >> 1]!;

const between = (a: Point, b: Point) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const pointsAt = (points: ArrayLike<number>, corners: Uint32Array): Point[] =>
  Array.from(corners, (i) => [
    points[i * 3]!,
    points[i * 3 + 1]!,
    points[i * 3 + 2]!,
  ]);

const middleOf = (points: Point[]): Point => [
  median(points.map(([x]) => x)),
  median(points.map(([, y]) => y)),
  median(points.map(([, , z]) => z)),
];

/** The player's body, or nothing for what isn't a player. */
export function findPlayer(
  { positions, indices, alphas }: ParsedModel,
  pts: Float32Array,
  standsAt: number,
): Body | undefined {
  const body = findBody(pts, indices, standsAt);
  // A GLB has what is see-through after all the rest, whatever it is.
  const solid = alphas
    ? indices.filter((_, corner) => alphas[Math.floor(corner / 3)] === 1)
    : indices;
  if (solid.length < MIN_PLAYER_FACES * 3) return body;

  const partOf = (corners: Uint32Array): Part => {
    const points = pointsAt(positions, corners);
    const middle = middleOf(points);
    return {
      middle,
      size: median(points.map((point) => between(point, middle))),
      seen: middleOf(pointsAt(pts, corners)),
    };
  };
  const hat = partOf(solid.subarray(0, HAT_FACES * 3));
  const beard = partOf(solid.subarray(-BEARD_FACES * 3));
  if (!body) {
    if (hat.size < MIN_HAT_SIZE) return undefined;
    return bodyBelow(isOnHead(beard, hat) ? beard : hat);
  }

  const missBy = ({ seen: [x, y] }: Part) =>
    Math.hypot(x - body.headCenterX, y + HALF_HEAD - body.top);
  const isMissed =
    hat.size <= MAX_HAT_SIZE &&
    hat.seen[1] + HALF_HEAD >= body.top &&
    missBy(hat) > MISSED &&
    !(beard.size <= MAX_BEARD_SIZE && missBy(beard) < MISSED);
  if (!isMissed) return body;
  const { top, headCenterX, headDepth } = bodyBelow(hat);
  return { ...body, top, headCenterX, headDepth };
}

/** Or those are the boots of who has no beard. */
function isOnHead(beard: Part, hat: Part): boolean {
  if (between(beard.middle, hat.middle) < MAX_BETWEEN) return true;
  const [[, beardY, beardZ], [, hatY, hatZ]] = [beard.middle, hat.middle];
  return beard.size <= MAX_BEARD_SIZE && beardZ - beardY > hatZ - hatY;
}

const bodyBelow = ({ seen: [x, y, z] }: Part): Body => ({
  top: y + HALF_HEAD,
  left: x - HALF_TRUNK,
  right: x + HALF_TRUNK,
  headCenterX: x,
  headDepth: z,
});
