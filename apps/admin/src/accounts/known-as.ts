export interface Someone {
  /** A placeholder while they are banned. Links and files go by this one. */
  readonly username: string;
  readonly bannedName?: string | null;
}

/** The name that other players know them by. */
export const knownAs = ({ bannedName, username }: Someone): string =>
  bannedName ?? username;
