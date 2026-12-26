import { queryOptions } from "@tanstack/react-query";

import { Cosmetics, parseStoredCosmetics } from "@runeprofile/runescape";

import {
  Customization,
  RuneProfileApiError,
  finishPatreonConnect,
  getCustomization,
  startCustomizing,
} from "~/core/api";

type Session = {
  /** Null while not logged in. */
  customization: Customization | null;
  /** What went wrong on the way here. */
  problem?: string;
  /** The Patreon that was just approved is full, so one of these has to go. */
  replaceOneOf?: string[] | null;
};

export const getErrorMessage = (error: unknown) =>
  error instanceof RuneProfileApiError
    ? error.message
    : "Something went wrong. Please try again.";

export const customizeSessionQueryOptions = () =>
  queryOptions({
    queryKey: ["customize-session"],
    queryFn: openSession,
    // It changes only through this page, which updates it itself.
    staleTime: Infinity,
  });

/** Logs in, or finishes connecting Patreon, with what the URL brought along. */
async function openSession(): Promise<Session> {
  const token = window.location.hash.slice(1);
  const params = new URLSearchParams(window.location.search);
  // Both work only once and are private, so they don't stay in the address bar.
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, "", pathname);

  if (token) {
    try {
      return { customization: await startCustomizing({ token }) };
    } catch (error) {
      return { customization: null, problem: getErrorMessage(error) };
    }
  }

  const [code, state] = [params.get("code"), params.get("state")];
  const startedOn = sessionStorage.getItem(PATREON_RETURN_KEY);
  sessionStorage.removeItem(PATREON_RETURN_KEY);
  if (state && startedOn && startedOn !== pathname) {
    window.location.replace(startedOn + search);
    // The page is on its way out, so it only has to keep saying "Loading".
    return new Promise(() => {});
  }
  let problem = params.has("error")
    ? "Your Patreon wasn't connected."
    : undefined;
  if (code && state) {
    try {
      return await finishPatreonConnect({ code, state });
    } catch (error) {
      problem = getErrorMessage(error);
    }
  }

  try {
    return { customization: await getCustomization(), problem };
  } catch (error) {
    // The looks can still be tried out, so this never blocks the page.
    const isLoggedOut =
      error instanceof RuneProfileApiError && error.code === "NotLoggedIn";
    return {
      customization: null,
      problem: problem ?? (isLoggedOut ? undefined : getErrorMessage(error)),
    };
  }
}

/* Patreon always sends people back to /customize, wherever they came from. */
const PATREON_RETURN_KEY = "patreon-return";

export function goToPatreon(url: string) {
  sessionStorage.setItem(PATREON_RETURN_KEY, window.location.pathname);
  window.location.assign(url);
}

/* A look that isn't saved yet survives the trip to Patreon and back. */
const DRAFT_KEY = "customize-draft";

export function storeDraft(look: Cosmetics) {
  sessionStorage.setItem(DRAFT_KEY, JSON.stringify(look));
}

export function takeDraft(): Cosmetics | undefined {
  const draft = sessionStorage.getItem(DRAFT_KEY);
  sessionStorage.removeItem(DRAFT_KEY);
  try {
    return draft ? parseStoredCosmetics(JSON.parse(draft)) : undefined;
  } catch {
    return undefined;
  }
}
