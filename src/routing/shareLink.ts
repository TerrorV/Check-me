// Share links are `<origin><path>#/l/{listId}`. A list's GUID is its access secret (api-v2.md).

const guidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hashPattern = /#\/l\/([^/?#]+)\/?$/;

export function isListId(value: string): boolean {
  return guidPattern.test(value);
}

export function listHash(listId: string): string {
  return `#/l/${listId}`;
}

/** The list ID in a location hash such as `#/l/{id}`, or null. */
export function listIdFromHash(hash: string): string | null {
  const match = hashPattern.exec(hash);
  return match !== null && isListId(match[1]) ? match[1].toLowerCase() : null;
}

/** Accepts a bare list ID or a share link and returns the list ID, or null if it is neither. */
export function parseListRef(input: string): string | null {
  const value = input.trim();
  if (isListId(value)) {
    return value.toLowerCase();
  }
  return listIdFromHash(value);
}

export function shareLink(listId: string, location: Pick<Location, 'origin' | 'pathname'> = window.location): string {
  return `${location.origin}${location.pathname}${listHash(listId)}`;
}
