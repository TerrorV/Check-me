// Every `code` of RecognitionService's contract (its docs/api.md) has a sentence of its own, in every language (CM-087).
import { describe, expect, it } from 'vitest';
import { languages } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import type { InventoryFailure } from '../inventory/client';
import { describeFailure } from '../inventory/failures';
import { describeAdminFailure, describePhotoFailure, describeTestCode } from './failures';

/** The errors of a photo: code, status as InventoryService answers it, whether the same photo can be sent again. */
const photo = [
  ['bad_request', 400, false],
  ['too_large', 413, false],
  ['unsupported_type', 415, false],
  ['rate_limited', 429, true],
  ['limit_reached', 429, false],
  ['total_reached', 429, false],
  ['no_engine', 501, false],
  ['no_key', 501, false],
  ['key_refused', 502, false],
  ['no_credit', 502, false],
  ['refused', 502, false],
  ['bad_answer', 502, true],
  ['unreachable', 502, true],
  ['timeout', 504, true],
  ['unauthorized', 502, false],
  ['internal_error', 502, true],
  ['not_found', 502, false],
  ['method_not_allowed', 502, false],
] as const;

const admin = [
  ['unauthorized', 401],
  ['not_found', 404],
  ['bad_request', 400],
  ['too_large', 413],
  ['unsupported_type', 415],
  ['no_engine', 501],
  ['unreachable', 502],
  ['bad_answer', 502],
  ['internal_error', 502],
  ['method_not_allowed', 502],
  ['timeout', 504],
] as const;

const test = ['key_refused', 'no_credit', 'model_unavailable', 'unreachable', 'rate_limited', 'no_key'] as const;

const failure = (status: number, code?: string): InventoryFailure => ({ ok: false, status, code, title: 'In English.' });

describe.each(languages)('in %s', (language) => {
  it('words every code of a photo by itself, and offers to try again where that can help', async () => {
    const texts = await loadLanguage(language);
    const seen = photo.map(([code, status]) => describePhotoFailure(failure(status, code), texts));
    expect(new Set(seen.map((x) => x.problem.text)).size).toBe(photo.length);
    expect(seen.map((x) => x.again)).toEqual(photo.map(([, , again]) => again));
    for (const { problem } of seen) {
      expect(problem.text).not.toMatch(/Service|recognition\.[a-z]|In English|\d{3}/);
    }
  });

  it('words every code of the settings by itself', async () => {
    const texts = await loadLanguage(language);
    const seen = admin.map(([code, status]) => describeAdminFailure(failure(status, code), texts).text);
    expect(new Set(seen).size).toBe(admin.length);
    // Not the general sentences, which say nothing about photo recognition.
    const general = admin.map(([, status]) => describeAdminFailure(failure(status), texts).text);
    expect(seen.filter((text) => general.includes(text))).toEqual([]);
  });

  it('words every code of the settings for the owner of a household, who does not run the services', async () => {
    const texts = await loadLanguage(language);
    for (const [code, status] of [...admin.slice(1), ['unauthorized', 502], ['owner_only', 403]] as const) {
      const failed = { ...failure(status, code), detail: 'Why.', ofHousehold: true } as const;
      const { text } = describeAdminFailure(failed, texts);
      expect(text).not.toMatch(/Service|recognition\.[a-z]|In English|\d{3}/);
      expect(text).not.toBe(describeFailure(failed, texts).text);
    }
    // The gateway's own, without a detail: not about an engine.
    const notMember = { ...failure(404, 'not_found'), ofHousehold: true } as const;
    expect(describeAdminFailure(notMember, texts)).toEqual(describeFailure(notMember, texts));
  });

  it('words every result of a test by itself', async () => {
    const texts = await loadLanguage(language);
    const seen = test.map((code) => describeTestCode(code, texts));
    expect(new Set(seen).size).toBe(test.length);
    expect(seen.filter((text) => /_/.test(text))).toEqual([]);
    expect(describeTestCode('something_new', texts)).toContain('something_new');
  });
});

it('goes by the status when there is no code, or one it does not know', async () => {
  const texts = await loadLanguage('en');
  for (const code of [undefined, 'something_new', 'constructor']) {
    expect(describePhotoFailure(failure(429, code), texts).problem.text).toMatch(/^Too many photos in a short time/);
    expect(describeAdminFailure(failure(503, code), texts)).toEqual({
      text: 'InventoryService has a problem at the moment. Try again later.',
      details: 'In English.',
    });
  }
});
