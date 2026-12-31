import { Effect } from "effect";
import { connect, createServer } from "node:net";

/** A way to a server that can go silent, or hang up on who connects. */
export const stallable = (target: string) =>
  Effect.acquireRelease(
    Effect.callback<{
      readonly url: string;
      readonly stall: Effect.Effect<void>;
      /** Hangs up on this many who connect. */
      readonly refuse: (times: number) => Effect.Effect<void>;
      readonly close: () => void;
    }>((resume) => {
      const { hostname, port } = new URL(target);
      let isStalled = false;
      let toRefuse = 0;
      const sockets = new Set<{ destroy: () => unknown }>();
      const server = createServer((near) => {
        if (toRefuse > 0) {
          toRefuse -= 1;
          near.destroy();
          return;
        }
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
            refuse: (times) =>
              Effect.sync(() => {
                toRefuse = times;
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
