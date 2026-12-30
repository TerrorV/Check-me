import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { setDeviceOwner } from '../deviceOwner';
import { loadHouseholdTexts } from '../account/householdTexts';
import { loadLanguage } from '../i18n/load';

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
