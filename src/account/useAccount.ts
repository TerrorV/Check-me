import { useSyncExternalStore } from 'react';
import type { AccountSession, AccountState } from './AccountSession';

export function useAccount(account: AccountSession): AccountState {
  return useSyncExternalStore(account.subscribe, account.getState);
}

const never = (): (() => void) => () => {};

/** The same where the app may have no accounts at all: null then. */
export function useAccountIfAny(account: AccountSession | undefined): AccountState | null {
  return useSyncExternalStore(account?.subscribe ?? never, () => account?.getState() ?? null);
}
