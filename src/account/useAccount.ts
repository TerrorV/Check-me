import { useSyncExternalStore } from 'react';
import type { AccountSession, AccountState } from './AccountSession';

export function useAccount(account: AccountSession): AccountState {
  return useSyncExternalStore(account.subscribe, account.getState);
}
