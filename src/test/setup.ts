import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { loadLanguage } from '../i18n/load';

// The tests' browser is English; with its texts here already, the app shows at once.
await loadLanguage('en');

afterEach(() => {
  cleanup();
  localStorage.clear();
});
