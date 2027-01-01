import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Layer, Logger } from "effect";
import { Headers, HttpServerResponse } from "effect/http";
import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";

import { Bucket } from "../platform/bucket.ts";
import { NO_DATABASE, startApi } from "../recordings/testing/whole-api.ts";
import { asRequest } from "../testing/request.ts";
import { Models } from "./models.ts";
import { PlayerPictures } from "./player-pictures.ts";

const hashOf = (bytes: Uint8Array) =>
  createHash("md5").update(bytes).digest("hex");

/** R2, with what it says of a file. */
const makeBucket = () => {
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  const read = Array.empty<string>();
  const world = {
    files,
    /** Every file that was read, in order. */
    read,
    takesFiles: true,
    /** Happens before the first model is read. */
    meanwhile: () => {},
  };
  const describeFile = (bytes: Uint8Array) => ({
    etag: hashOf(bytes),
    size: bytes.length,
  });
  const bucket = {
    head: async (key: string) => {
      const bytes = files.get(key);
      return bytes ? describeFile(bytes) : null;
    },
    get: async (key: string) => {
      if (!key.includes("/")) {
        const { meanwhile } = world;
        world.meanwhile = () => {};
        meanwhile();
      }
      read.push(key);
      const bytes = files.get(key);
      if (!bytes) return null;
      return {
        ...describeFile(bytes),
        body: new Response(bytes).body,
        arrayBuffer: async () => bytes.slice().buffer,
      };
    },
    put: async (key: string, bytes: Uint8Array) => {
      if (!world.takesFiles) throw new Error("Reduce your request rate");
      files.set(key, new Uint8Array(bytes));
    },
    delete: async (keys: string | ReadonlyArray<string>) =>
      [keys].flat().forEach((key) => files.delete(key)),
  };
  return { ...world, world, bucket: bucket as unknown as R2Bucket };
};

/** A plank, as high as a player so it is framed like one. */
const modelOf = (red: number, faces = [0, 1, 2, 0, 2, 3]) => {
  const header = `ply\nformat binary_little_endian 1.0\nelement vertex 4\nelement face ${faces.length / 3}\nend_header\n`;
  const corners = [
    [-40, 0],
    [40, 0],
    [40, 200],
    [-40, 200],
  ] as const;
  const bytesOf = (...numbers: ReadonlyArray<number>) => [
    ...new Uint8Array(Int16Array.from(numbers).buffer),
  ];
  return Uint8Array.of(
    ...new TextEncoder().encode(header),
    ...corners.flatMap(([x, z]) => [...bytesOf(x, 0, z), red, 90, 90]),
    ...Array.chunksOf(faces, 3).flatMap((face) => [3, ...bytesOf(...face)]),
  );
};
const RED = modelOf(200);
const PINK = modelOf(250);

const start = () => {
  const { world, bucket } = makeBucket();
  const layer = Layer.mergeAll(PlayerPictures.layer, Models.layer).pipe(
    Layer.provide(Bucket.layer(bucket)),
  );
  const run = <A, E>(
    work: Effect.Effect<A, E, PlayerPictures | Models>,
  ): Promise<A> =>
    Effect.runPromise(
      asRequest(work).pipe(
        Effect.map(({ answer }) => answer),
        Effect.provide([layer, Logger.layer([])]),
      ),
    );
  const ask = async (
    username: string,
    headers = {},
    picture: "face" | "portrait" = "face",
  ) => {
    const response = await run(
      PlayerPictures.use((pictures) =>
        Effect.map(
          pictures.serve(picture, username, Headers.fromInput(headers)),
          HttpServerResponse.toWeb,
        ),
      ),
    );
    const bytes = new Uint8Array(await response.arrayBuffer());
    return {
      status: response.status,
      etag: response.headers.get("etag") ?? "",
      control: response.headers.get("cache-control"),
      hash: hashOf(bytes),
      bytes,
    };
  };
  const readsOf = async (work: Promise<unknown>) => {
    world.read.splice(0);
    await work;
    return [...world.read];
  };
  return { world, run, ask, readsOf };
};

describe("a face", () => {
  it("is drawn once, and then read", async () => {
    const { world, ask, readsOf } = start();
    world.files.set("me", RED);
    const first = await ask("Me");
    assert.strictEqual(first.status, 200);
    assert.deepStrictEqual(
      [...first.bytes.subarray(0, 4)],
      [0x89, 0x50, 0x4e, 0x47],
    );
    // The endpoint says how long.
    assert.isNull(first.control);
    const reads = await readsOf(ask("ME"));
    assert.deepStrictEqual(reads, [`player-pictures/4/face/${hashOf(RED)}`]);
    assert.deepStrictEqual(await ask("me"), first);
  });

  it("isn't sent again to who has it", async () => {
    const { world, ask, readsOf } = start();
    world.files.set("me", RED);
    const { etag } = await ask("me");
    const headers = { "if-none-match": `"other", W/${etag}` };
    const again = await ask("me", headers);
    assert.deepInclude(again, { status: 304, etag });
    assert.lengthOf(again.bytes, 0);
    assert.deepStrictEqual(await readsOf(ask("me", headers)), []);

    world.files.set("me", PINK);
    assert.strictEqual((await ask("me", headers)).status, 200);
  });

  it("is there for everyone who asks at the same moment", async () => {
    const { world, ask } = start();
    world.files.set("me", RED);
    const all = await Promise.all(["me", "me", "me"].map((name) => ask(name)));
    assert.lengthOf(new Set(all.map(({ hash }) => hash)), 1);
    assert.deepStrictEqual([...new Set(all.map((face) => face.status))], [200]);
  });

  it("is there when it can't be saved", async () => {
    const { world, ask } = start();
    world.files.set("me", RED);
    world.takesFiles = false;
    const first = await ask("me");
    assert.strictEqual(first.status, 200);
    assert.deepStrictEqual(await ask("me"), first);
  });

  it("is drawn when the model comes in", async () => {
    const { world, run, ask, readsOf } = start();
    world.files.set("me", RED);
    await run(PlayerPictures.use((pictures) => pictures.drawAll("Me")));
    const [face, portrait] = ["face", "portrait"].map(
      (picture) => `player-pictures/4/${picture}/${hashOf(RED)}`,
    );
    assert.deepStrictEqual([...world.files.keys()], ["me", face, portrait]);
    assert.deepStrictEqual(await readsOf(ask("me")), [face]);
    assert.deepStrictEqual(await readsOf(ask("me", {}, "portrait")), [
      portrait,
    ]);
  });
});

describe("a face of another model", () => {
  it("is another one, also when it comes in while we draw", async () => {
    const { world, ask } = start();
    world.files.set("me", RED);
    const old = await ask("me");
    world.files.clear();

    world.files.set("me", RED);
    world.meanwhile = () => void world.files.set("me", PINK);
    const during = await ask("me");
    const after = await ask("me");
    assert.notStrictEqual(during.hash, old.hash);
    assert.deepStrictEqual(after, during);
  });

  it("goes along to another name", async () => {
    const { world, run, ask, readsOf } = start();
    world.files.set("me", RED);
    const before = await ask("me");
    await run(Models.use((models) => models.rename("me", "new me")));
    assert.deepStrictEqual(await readsOf(ask("New Me")), [
      `player-pictures/4/face/${hashOf(RED)}`,
    ]);
    assert.strictEqual((await ask("new me")).hash, before.hash);
    assert.notStrictEqual((await ask("me")).hash, before.hash);
  });

  it("can't be seen anymore once the model is gone", async () => {
    const { world, run, ask } = start();
    world.files.set("me", RED);
    const { etag, hash } = await ask("me");
    await run(Models.use((models) => models.remove("me")));
    const after = await ask("me", { "if-none-match": etag });
    assert.strictEqual(after.status, 200);
    assert.notStrictEqual(after.hash, hash);
  });

  it("can't be asked for as if it were a name", () => {
    const { length } = `player-pictures/4/face/${hashOf(RED)}`;
    assert.isAbove(length, "twelve chars".length + "-pet".length);
  });
});

describe("the face of the default player", () => {
  it("is for who has no model, and doesn't keep as long", async () => {
    const { ask, readsOf } = start();
    const face = await ask("me");
    assert.deepInclude(face, {
      status: 200,
      control: "public, max-age=60",
    });
    assert.deepStrictEqual(await ask("other"), face);
    assert.deepStrictEqual(await readsOf(ask("me")), [
      "player-pictures/4/face/default",
    ]);
    const headers = { "if-none-match": face.etag };
    assert.deepInclude(await ask("me", headers), {
      status: 304,
      control: "public, max-age=60",
    });
  });

  it.each([
    ["isn't one", new TextEncoder().encode("not a model")],
    ["has nothing in it", modelOf(200, [])],
  ])("is for a model that %s, which we try once", async (_, model) => {
    const { world, ask, readsOf } = start();
    const byDefault = await ask("other");
    world.files.set("me", model);
    assert.deepStrictEqual(await ask("me"), byDefault);
    assert.notInclude(await readsOf(ask("me")), "me");
    assert.deepStrictEqual(await ask("me"), byDefault);
  });

  it.each([
    ["face", "7e3a16253933c8983259fa4bd15b5a1e"],
    ["portrait", "f77b75e156509feb7acb9943164712fe"],
  ] as const)("still looks like the %s we saved", async (picture, saved) => {
    const { ask } = start();
    const { bytes } = await ask("me", {}, picture);
    const view = new DataView(bytes.buffer);
    const parts = createHash("md5");
    for (let at = 8; at < bytes.length; at += 12 + view.getUint32(at)) {
      const type = new TextDecoder().decode(bytes.subarray(at + 4, at + 8));
      const data = bytes.subarray(at + 8, at + 8 + view.getUint32(at));
      // How well it is packed is up to the version of Node.
      parts.update(type === "IDAT" ? inflateSync(data) : data);
    }
    assert.strictEqual(
      parts.digest("hex"),
      saved,
      "Does it look different? Then change the number in keyOf too.",
    );
  });
});

it.each(["face", "portrait"])(
  "a %s has an address, which Cloudflare keeps as long as the model",
  async (picture) => {
    const ask = startApi(NO_DATABASE);
    const { status, headers } = await ask(`/profiles/models/Alice/${picture}`);
    assert.strictEqual(status, 200);
    assert.strictEqual(headers.get("content-type"), "image/png");
    assert.strictEqual(
      headers.get("cache-control"),
      "public, max-age=300, s-maxage=60",
    );
    const { headers: other } = await ask(`/profiles/models/bob/${picture}`);
    assert.strictEqual(other.get("cache-control"), "public, max-age=60");
  },
);
