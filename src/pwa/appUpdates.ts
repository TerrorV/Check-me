// The installed app's service worker (vite-plugin-pwa, CM-035). It precaches the app shell, so the
// app starts offline; the lists come from IndexedDB (SyncedListStore). A new deploy installs a new
// worker that waits until the user accepts the "new version" prompt, so a page never runs code from
// two versions at once.
import type { RegisterSWOptions } from 'virtual:pwa-register';
import { brand } from '../brand';

/** `registerSW` from `virtual:pwa-register`; tests pass a fake. */
export type RegisterSW = (options: RegisterSWOptions) => (reloadPage?: boolean) => Promise<void>;

export interface AppUpdates {
  subscribe(listener: () => void): () => void;
  /** True when a new version is installed and waiting for the user. */
  updateReady(): boolean;
  /** Activates the waiting version; the page reloads once it has taken over. */
  update(): Promise<void>;
  /** Hides the prompt; it comes back with the next new version. */
  dismiss(): void;
}

export interface AppUpdatesOptions {
  /** How often an open page asks the server for a new version; 0 turns it off. Default one hour. */
  readonly checkEveryMs?: number;
  readonly setInterval?: (run: () => void, ms: number) => void;
  readonly isOnline?: () => boolean;
  readonly log?: (message: string, detail?: unknown) => void;
}

export function registerAppUpdates(register: RegisterSW, options: AppUpdatesOptions = {}): AppUpdates {
  const checkEveryMs = options.checkEveryMs ?? 3_600_000;
  const every = options.setInterval ?? ((run, ms) => void setInterval(run, ms));
  const isOnline = options.isOnline ?? (() => navigator.onLine);
  const log = options.log ?? ((message, detail) => console.warn(`${brand.name}: ${message}`, detail ?? ''));
  const listeners = new Set<() => void>();
  let ready = false;

  const publish = (value: boolean): void => {
    if (ready !== value) {
      ready = value;
      for (const listener of listeners) {
        listener();
      }
    }
  };

  const updateServiceWorker = register({
    immediate: true,
    onNeedRefresh: () => publish(true),
    onRegisteredSW: (_url, registration) => {
      // An installed app can stay open for days; look for a new deploy now and then.
      if (registration !== undefined && checkEveryMs > 0) {
        every(() => {
          if (isOnline()) {
            registration.update().catch((error: unknown) => log('update check failed', error));
          }
        }, checkEveryMs);
      }
    },
    onRegisterError: (error: unknown) => log('service worker registration failed', error),
  });

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    updateReady: () => ready,
    update: () => updateServiceWorker(true),
    dismiss: () => publish(false),
  };
}
