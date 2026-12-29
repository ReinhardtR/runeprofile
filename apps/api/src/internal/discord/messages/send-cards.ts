import type { Embed } from "discord-hono";

/** An activity card, and the alt text that says what is drawn on it. */
export type Card = { file: Uint8Array; alt: string };

/**
 * Posts a message of up to ten cards or embeds, in the order given, and
 * throws a DiscordMessageError when Discord refuses it.
 *
 * Shared by the real posts and the simulator so the two cannot drift —
 * the whole point of the simulator is that what it posts is what players
 * will see.
 */
export async function postEmbedsMessage(params: {
  token: string;
  channelId: string;
  embeds: (Card | Embed)[];
}) {
  const { token, channelId, embeds } = params;

  const files: { name: string; card: Card }[] = [];
  const payload = {
    // One embed per card, each holding just the image.
    //
    // An embed's image column is narrower than a components v2 media
    // gallery, and that is the point: Discord sizes an image from its own
    // pixel width, so a gallery big enough to stay sharp on a high-DPI
    // screen is also as wide as the message column. An embed caps the
    // image well below that and scales the file down to fit, which leaves
    // room to send a card at twice its displayed size — small on screen
    // and still crisp.
    //
    // One embed each rather than several images on one, because bare
    // attachments get cropped into a mosaic gallery. No description and
    // no content: the card carries its own text, and a caption above the
    // artwork read as bolted on. The color matches the card background so
    // the embed's accent strip blends away.
    embeds: embeds.map((embed) => {
      if (!("file" in embed)) return embed;
      const name = `activity-${files.length}.png`;
      files.push({ name, card: embed });
      return { image: { url: `attachment://${name}` }, color: 0x0d0d0c };
    }),
  };

  // Embeds alone go as plain JSON: a channel that refuses uploads gets
  // those instead of cards, and there is nothing to upload.
  let body: string | FormData;
  if (files.length === 0) {
    body = JSON.stringify(payload);
  } else {
    // Alt text lives on the attachment, the only place Discord accepts it
    // for an embed image.
    const attachments = files.map(({ name, card }, id) => ({
      id,
      filename: name,
      description: card.alt,
    }));
    body = new FormData();
    body.append("payload_json", JSON.stringify({ ...payload, attachments }));
    for (const [i, { name, card }] of files.entries()) {
      body.append(
        `files[${i}]`,
        new Blob([card.file as unknown as BlobPart], { type: "image/png" }),
        name,
      );
    }
  }

  const post = () =>
    fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bot ${token}`,
        ...(files.length === 0 && { "Content-Type": "application/json" }),
      },
      body,
    });

  // A big batch goes out as several messages back to back, which can trip
  // the per-channel rate limit. Wait out a short limit once rather than
  // dropping the rest of the batch.
  let response = await post();
  if (response.status === 429) {
    const waitMs = Number(response.headers.get("retry-after") ?? 1) * 1000;
    if (waitMs <= MAX_RATE_LIMIT_WAIT_MS) {
      await response.body?.cancel();
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      response = await post();
    }
  }
  if (!response.ok) {
    throw await DiscordMessageError.from(response);
  }
  await response.body?.cancel();
}

/**
 * A message Discord refused, with what it said about it.
 *
 * The status and body are fields rather than folded into the message
 * because Workers Logs keeps only the stack of an Error handed to
 * console.error - the message, and with it Discord's reason, was lost.
 */
export class DiscordMessageError extends Error {
  constructor(
    readonly status: number,
    /** Discord's JSON error code, e.g. 50013 for missing permissions. */
    readonly code: number | null,
    readonly body: string,
  ) {
    super(`Discord message failed (${status}): ${body}`);
    this.name = "DiscordMessageError";
  }

  static async from(response: Response): Promise<DiscordMessageError> {
    const body = (await response.text()).slice(0, 500);
    let code: number | null = null;
    try {
      const parsed = JSON.parse(body) as { code?: unknown };
      if (typeof parsed.code === "number") code = parsed.code;
    } catch {
      // Not JSON - a proxy or gateway error page. The body says enough.
    }
    return new DiscordMessageError(response.status, code, body);
  }
}

/** Discord accepts at most ten attachments, and so ten cards, per message. */
export const MAX_CARDS_PER_MESSAGE = 10;

/** Longest rate limit worth waiting out inside a request's waitUntil. */
const MAX_RATE_LIMIT_WAIT_MS = 10_000;
