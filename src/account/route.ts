// `#/household` is the chosen household with its members, `#/lists` its lists and stores. `#/join/{token}` is an
// invitation (accounts-v1.md): whoever has the token can join, so AccountSession takes it out of the address at once, and
// it never goes into a path or a query.

export const householdHash = '#/household';

export function isHouseholdHash(hash: string): boolean {
  return hash.replace(/\/+$/, '') === householdHash;
}

export const documentsHash = '#/lists';

export function isDocumentsHash(hash: string): boolean {
  return hash.replace(/\/+$/, '') === documentsHash;
}

/** `path`: that of the app the one who is invited will use. Either app can use any invitation. */
export function invitationLink(token: string, path: string = window.location.pathname): string {
  return `${window.location.origin}${path}#/join/${token}`;
}

/**
 * The token in the page's own hash, or null when that is no invitation. A damaged link still counts as one, if need be
 * with an empty token, so that what is left of the token does not stay in the address; the server then refuses it.
 */
export function invitationFromHash(hash: string): string | null {
  return /^#\/join\/([\w-]*)/.exec(hash)?.[1] ?? null;
}

/** The token in a typed or scanned invitation link, whatever its address; null for any other text. */
export function parseInvitation(input: string): string | null {
  return /#\/join\/([\w-]{1,200})\/?$/.exec(input.trim())?.[1] ?? null;
}
