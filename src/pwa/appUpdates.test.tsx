import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { RegisterSWOptions } from 'virtual:pwa-register';
import { brand } from '../brand';
import { LanguageProvider } from '../i18n/LanguageProvider';
import { languageKey, type Language } from '../i18n/languages';
import { registerAppUpdates } from './appUpdates';
import { UpdatePrompt } from './UpdatePrompt';

/** Stands in for `registerSW`: records the options and the calls to its update function. */
function fakeRegister() {
  let options: RegisterSWOptions | undefined;
  const updateServiceWorker = vi.fn((reloadPage?: boolean) => {
    void reloadPage;
    return Promise.resolve();
  });
  const register = (given: RegisterSWOptions) => {
    options = given;
    return updateServiceWorker;
  };
  const registered = (): RegisterSWOptions => {
    if (options === undefined) {
      throw new Error('registerSW was not called');
    }
    return options;
  };
  return { register, registered, updateServiceWorker };
}

describe('registerAppUpdates', () => {
  it('registers the worker at once and reports a waiting version to subscribers', () => {
    const fake = fakeRegister();
    const updates = registerAppUpdates(fake.register, { checkEveryMs: 0 });
    const listener = vi.fn();
    updates.subscribe(listener);

    expect(fake.registered().immediate).toBe(true);
    expect(updates.updateReady()).toBe(false);

    fake.registered().onNeedRefresh?.();
    expect(updates.updateReady()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    updates.dismiss();
    expect(updates.updateReady()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('update activates the waiting worker', async () => {
    const fake = fakeRegister();
    const updates = registerAppUpdates(fake.register, { checkEveryMs: 0 });

    await updates.update();
    expect(fake.updateServiceWorker).toHaveBeenCalledWith(true);
  });

  it('looks for a new version every hour while online', async () => {
    const fake = fakeRegister();
    const ticks: { run: () => void; ms: number }[] = [];
    let online = true;
    registerAppUpdates(fake.register, {
      setInterval: (run, ms) => ticks.push({ run, ms }),
      isOnline: () => online,
      log: () => {},
    });
    const update = vi.fn(() => Promise.resolve());
    fake.registered().onRegisteredSW?.('/sw.js', { update } as unknown as ServiceWorkerRegistration);

    expect(ticks.map((t) => t.ms)).toEqual([3_600_000]);
    ticks[0].run();
    expect(update).toHaveBeenCalledTimes(1);
    online = false;
    ticks[0].run();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('logs a failed registration instead of throwing', () => {
    const fake = fakeRegister();
    const logged: string[] = [];
    registerAppUpdates(fake.register, { checkEveryMs: 0, log: (message) => logged.push(message) });

    fake.registered().onRegisterError?.(new Error('blocked'));
    expect(logged).toEqual(['service worker registration failed']);
  });
});

describe('new version prompt', () => {
  it('stays hidden until a new version waits, then reloads into it', async () => {
    const fake = fakeRegister();
    const updates = registerAppUpdates(fake.register, { checkEveryMs: 0 });
    const user = userEvent.setup();
    render(<UpdatePrompt updates={updates} />, { wrapper: LanguageProvider });

    expect(screen.queryByText(`A new version of ${brand.name} is ready.`)).not.toBeInTheDocument();

    fake.registered().onNeedRefresh?.();
    expect(await screen.findByText(`A new version of ${brand.name} is ready.`)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(fake.updateServiceWorker).toHaveBeenCalledWith(true);
  });

  it('Later hides the prompt without switching', async () => {
    const fake = fakeRegister();
    const updates = registerAppUpdates(fake.register, { checkEveryMs: 0 });
    fake.registered().onNeedRefresh?.();
    const user = userEvent.setup();
    render(<UpdatePrompt updates={updates} />, { wrapper: LanguageProvider });

    await user.click(await screen.findByRole('button', { name: 'Later' }));
    expect(updates.updateReady()).toBe(false);
    expect(fake.updateServiceWorker).not.toHaveBeenCalled();
  });

  it.each<[Language, string, string, string]>([
    ['bg', `Има нова версия на ${brand.name}.`, 'По-късно', 'Презареди'],
    ['es', `Hay una versión nueva de ${brand.name}.`, 'Más tarde', 'Recargar'],
  ])('is worded in %s', async (language, message, later, reload) => {
    localStorage.setItem(languageKey, language);
    const fake = fakeRegister();
    const updates = registerAppUpdates(fake.register, { checkEveryMs: 0 });
    fake.registered().onNeedRefresh?.();
    render(<UpdatePrompt updates={updates} />, { wrapper: LanguageProvider });

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: later })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: reload })).toBeInTheDocument();
  });
});
