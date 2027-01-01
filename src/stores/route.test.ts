import { describe, expect, it } from 'vitest';
import { listIdFromHash } from '../routing/shareLink';
import { parseStoreRef, storeLink, storeAislesHash, storeMapHash, storesPageFromHash } from './route';

const id = '254aff23-20dd-4438-a07c-1569d28eb70e';

describe('store links', () => {
  it('builds a link that opens the store, and is not a list link', () => {
    const link = storeLink(id, { origin: 'https://checkme.example', pathname: '/' });
    expect(link).toBe(`https://checkme.example/#/s/${id}`);
    expect(parseStoreRef(link)).toBe(id);
    expect(storesPageFromHash(new URL(link).hash)).toEqual({ kind: 'store', id });
    expect(listIdFromHash(new URL(link).hash)).toBeNull();
  });

  it.each([
    [` ${id.toUpperCase()} `, id],
    [`#/s/${id}/`, id],
    [`https://checkme.example/#/s/${id}/map`, id],
    [`https://checkme.example/#/s/${id}/aisles`, id],
    [`https://checkme.example/#/l/${id}`, null],
    ['#/s/not-a-guid', null],
    ['', null],
  ])('parses %j as %j', (input, expected) => {
    expect(parseStoreRef(input)).toBe(expected);
  });

  it('knows its pages', () => {
    expect(storesPageFromHash('#/stores')).toEqual({ kind: 'overview' });
    expect(storesPageFromHash('#/stores/')).toEqual({ kind: 'overview' });
    expect(storesPageFromHash(storeMapHash(id))).toEqual({ kind: 'map', id });
    expect(storesPageFromHash(storeAislesHash(id))).toEqual({ kind: 'aisles', id });
    expect(storesPageFromHash('#/s/nope')).toBeNull();
    expect(storesPageFromHash(`#/s/${id}/other`)).toBeNull();
    expect(storesPageFromHash(`#/l/${id}`)).toBeNull();
  });
});
