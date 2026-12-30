import { Effect } from "effect";
import { connect, createServer } from "node:net";

/** A way to a server that can go silent, without anyone hanging up. */
export const stallable = (target: string) =>
  Effect.acquireRelease(
    Effect.callback<{
      readonly url: string;
      readonly stall: Effect.Effect<void>;
      readonly close: () => void;
    }>((resume) => {
      const { hostname, port } = new URL(target);
      let isStalled = false;
      const sockets = new Set<{ destroy: () => unknown }>();
      const server = createServer((near) => {
        const far = connect(Number(port), hostname);
        for (const [from, to] of [
          [near, far],
          [far, near],
        ] as const) {
          sockets.add(from);
          from.on("data", (bytes) => {
            if (!isStalled) to.write(bytes);
          });
          from.on("error", () => to.destroy());
          from.on("close", () => to.destroy());
        }
      });
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        const url = new URL(target);
        url.hostname = "127.0.0.1";
        if (address !== null && typeof address === "object") {
          url.port = String(address.port);
        }
        resume(
          Effect.succeed({
            url: url.href,
            stall: Effect.sync(() => {
              isStalled = true;
            }),
            close: () => {
              for (const socket of sockets) socket.destroy();
              server.close();
            },
          }),
        );
      });
    }),
    ({ close }) => Effect.sync(close),
  );
