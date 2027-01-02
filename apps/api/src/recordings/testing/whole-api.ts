import * as App from "../../app.ts";
import { envOf, standIn } from "./world.ts";

/** Nothing listens there. */
export const NO_DATABASE = "postgresql://nobody@127.0.0.1:1/none";

export interface Init extends RequestInit<IncomingRequestCfProperties> {
  /** Node needs it when the body is a stream. */
  readonly duplex?: "half";
}

/** Sends a request to the whole API, and waits for the work after it. */
export const startApi = (databaseUrl: string) => {
  standIn();
  const app = App.make(envOf(databaseUrl));
  return async (path: string, init: Init = {}) => {
    const background: Array<Promise<unknown>> = [];
    const answer = app.fetch(
      new Request(`https://api.runeprofile.com${path}`, init),
      { waitUntil: (work) => void background.push(work) },
    );
    const isKeptAlive = background.length > 0;
    const response = await answer;
    const text = await response.text();
    await Promise.all(background);
    return {
      status: response.status,
      headers: response.headers,
      text,
      isKeptAlive,
    };
  };
};
