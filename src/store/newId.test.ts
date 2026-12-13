import { afterEach, describe, expect, it, vi } from 'vitest';
import { isListId } from '../routing/shareLink';
import { newId } from './newId';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('newId', () => {
  it('makes v4 UUIDs without crypto.randomUUID (plain-http origins)', () => {
    const real = globalThis.crypto;
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array<ArrayBuffer>) => real.getRandomValues(a) });
    const ids = new Set(Array.from({ length: 50 }, () => newId()));
    expect(ids.size).toBe(50);
    for (const id of ids) {
      expect(isListId(id)).toBe(true);
      expect(id[14]).toBe('4');
      expect('89ab').toContain(id[19]);
    }
  });
});
