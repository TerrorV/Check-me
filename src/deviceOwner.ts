// Whose data this page works with (PLAN.md D21). What the app keeps in the browser is kept per account, so that a
// second person on the same device sees nothing of the first one's, and unsent changes stay with the account that made
// them. Data from before signing in, or without accounts, has the plain names it always had.

let owner: string | null = null;

/** Set by the account session when it opens the data of an account; null: nobody is signed in. */
export function setDeviceOwner(accountId: string | null): void {
  owner = accountId;
}

/** The name under which something of this owner is kept, in localStorage or as a database: `checkme@<account ID>`. */
export function ownedName(name: string, of: string | null = owner): string {
  return of === null ? name : `${name}@${of}`;
}
