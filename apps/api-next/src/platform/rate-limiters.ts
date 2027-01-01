import { Array, Context, Effect, Layer, Option } from "effect";
import { Headers, type HttpServerRequest } from "effect/http";

type Name =
  | "search"
  | "clanSearch"
  | "customize"
  | "plugin"
  | "hiscores"
  | "fakeProfileNews"
  | "public"
  | "publicWithKey"
  | "publicPartner";

const groupsOf = (part: string) => (part === "" ? [] : part.split(":"));

/**
 * With IPv6 a home has the first half of an address, and picks the rest itself.
 * So that half is who it is.
 */
const homeOf = (address: string) => {
  if (!address.includes(":")) return address;
  const [start = "", end = ""] = address.split("::");
  const [first, last] = [groupsOf(start), groupsOf(end)];
  const zeros = Array.makeBy(8 - first.length - last.length, () => "0");
  const half = (address.includes("::") ? [...first, ...zeros, ...last] : first)
    .slice(0, 4)
    .map((group) => group.toLowerCase().replace(/^0+(?=.)/, ""));
  return `${half.join(":")}::/64`;
};

/** Cloudflare says who it is. The other header is there on a dev machine. */
export const addressOf = ({ headers }: HttpServerRequest.HttpServerRequest) =>
  Headers.get(headers, "cf-connecting-ip").pipe(
    Option.orElse(() =>
      Option.map(
        Headers.get(headers, "x-forwarded-for"),
        (list) => list.split(",")[0]?.trim() ?? "",
      ),
    ),
    Option.map(homeOf),
    Option.getOrElse(() => ""),
  );

export class RateLimiters extends Context.Service<
  RateLimiters,
  {
    /** False when this key did it too often. */
    readonly allows: (name: Name, key: string) => Effect.Effect<boolean>;
  }
>()("runeprofile/RateLimiters") {
  static readonly layer = (limiters: Record<Name, RateLimit>) =>
    Layer.succeed(RateLimiters, {
      allows: (name, key) =>
        Effect.promise(() => limiters[name].limit({ key })).pipe(
          Effect.map(({ success }) => success),
        ),
    });
}
