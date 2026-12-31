import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';
import { setDeviceOwner } from '../deviceOwner';
import { loadHouseholdTexts } from '../account/householdTexts';
import { loadLanguage } from '../i18n/load';

// Like testTimeout in vite.config.ts it only ends a wait for what never comes. On a busy machine the first page of a file,
// which loads then, took longer than the default second.
configure({ asyncUtilTimeout: 10_000 });

// The tests' browser is English; with its texts here already, the app shows at once.
await loadLanguage('en');
await loadHouseholdTexts('en');

// jsdom has no layout, so nothing ever changes its size.
globalThis.ResizeObserver ??= class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  setDeviceOwner(null);
});
