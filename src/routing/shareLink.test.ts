import { describe, expect, it } from 'vitest';
import { listIdFromHash, parseListRef, shareLink } from './shareLink';

const id = '254aff23-20dd-4438-a07c-1569d28eb70e';

describe('share links', () => {
  it('builds a link that parses back to the list ID', () => {
    const link = shareLink(id, { origin: 'https://checkme.example', pathname: '/' });
    expect(link).toBe(`https://checkme.example/#/l/${id}`);
    expect(parseListRef(link)).toBe(id);
  });

  it.each([
    [id, id],
    [` ${id.toUpperCase()} `, id],
    [`#/l/${id}`, id],
    [`/#/l/${id}/`, id],
    [`http://localhost:5173/app/#/l/${id}`, id],
    ['not-a-guid', null],
    ['#/l/not-a-guid', null],
    ['', null],
  ])('parses %j as %j', (input, expected) => {
    expect(parseListRef(input)).toBe(expected);
  });

  it('reads only list hashes', () => {
    expect(listIdFromHash(`#/l/${id}`)).toBe(id);
    expect(listIdFromHash('#/settings')).toBeNull();
  });
});
