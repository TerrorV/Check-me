import { useSyncExternalStore } from 'react';

/** The session of either app, as far as a component follows it. */
export interface Watched<State> {
  readonly subscribe: (listener: () => void) => () => void;
  readonly getState: () => State;
}

export function useAccount<State>(account: Watched<State>): State {
  return useSyncExternalStore(account.subscribe, account.getState);
}

const never = (): (() => void) => () => {};

/** The same where the app may have no accounts at all: null then. */
export function useAccountIfAny<State>(account: Watched<State> | undefined): State | null {
  return useSyncExternalStore(account?.subscribe ?? never, () => account?.getState() ?? null);
}
