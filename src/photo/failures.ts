// Failures of photo recognition in the user's language, worded from the `code` of RecognitionService's contract (its
// docs/api.md), which InventoryService passes on. Without a code the status decides, as InventoryService answered before.
import type { Messages, Texts } from '../i18n/messages';
import type { InventoryFailure } from '../inventory/client';
import { describeFailure, general, type Problem } from '../inventory/failures';

/** The texts of photo recognition without a placeholder. */
type Sentence = {
  [Key in keyof Messages & `recognition.${string}`]: Messages[Key] extends string
    ? Messages[Key] extends `${string}{${string}`
      ? never
      : Key
    : never;
}[keyof Messages & `recognition.${string}`];

interface Wording {
  readonly text: Sentence;
  /** Whether the service's own explanation helps whoever runs it: it then stands behind "Details". */
  readonly details?: boolean;
}

/** A photo that was not recognised; `again`: sending the same photo once more can help. */
const photoCodes: Readonly<Record<string, Wording & { readonly again: boolean }>> = {
  bad_request: { text: 'recognition.failure.badRequest', again: false, details: true },
  too_large: { text: 'recognition.failure.tooLarge', again: false },
  unsupported_type: { text: 'recognition.failure.unreadable', again: false },
  rate_limited: { text: 'recognition.failure.tooMany', again: true },
  limit_reached: { text: 'recognition.failure.limitReached', again: false },
  total_reached: { text: 'recognition.failure.totalReached', again: false },
  no_engine: { text: 'recognition.failure.noEngine', again: false },
  no_key: { text: 'recognition.failure.noKey', again: false },
  key_refused: { text: 'recognition.failure.keyRefused', again: false },
  no_credit: { text: 'recognition.failure.noCredit', again: false },
  refused: { text: 'recognition.failure.refused', again: false },
  bad_answer: { text: 'recognition.failure.noAnswer', again: true },
  unreachable: { text: 'recognition.failure.unreachable', again: true, details: true },
  timeout: { text: 'recognition.failure.tooSlow', again: true },
  // Not about a key of the user: InventoryService's own key for RecognitionService.
  unauthorized: { text: 'recognition.failure.serviceKey', again: false, details: true },
  internal_error: { text: 'recognition.failure.internal', again: true, details: true },
  not_found: { text: 'recognition.failure.notFound', again: false, details: true },
  method_not_allowed: { text: 'recognition.failure.notAllowed', again: false, details: true },
};

const photoStatuses: Readonly<Record<number, (typeof photoCodes)[string]>> = {
  413: photoCodes.too_large,
  415: photoCodes.unsupported_type,
  429: photoCodes.rate_limited,
  501: { text: 'recognition.failure.off', again: false },
  502: photoCodes.bad_answer,
  504: photoCodes.timeout,
};

/** A settings or usage call that failed. */
const adminCodes: Readonly<Record<string, Wording>> = {
  unauthorized: { text: 'recognition.settings.adminRefused' },
  not_found: { text: 'recognition.settings.failure.notFound' },
  bad_request: { text: 'recognition.settings.failure.badRequest', details: true },
  too_large: { text: 'recognition.settings.failure.tooLarge' },
  unsupported_type: { text: 'recognition.settings.failure.unsupported', details: true },
  no_engine: { text: 'recognition.settings.failure.noService' },
  unreachable: { text: 'recognition.settings.failure.unreachable', details: true },
  bad_answer: { text: 'recognition.settings.failure.badAnswer', details: true },
  timeout: { text: 'recognition.settings.failure.timeout' },
  internal_error: photoCodes.internal_error,
  method_not_allowed: photoCodes.method_not_allowed,
};

/** The same for the owner of a household, who does not run the server and cannot look into its services. */
const householdCodes: typeof adminCodes = {
  // Not about a key of the owner: RecognitionService does not let InventoryService manage households.
  unauthorized: { text: 'recognition.household.failure.notSetUp', details: true },
  not_found: { text: 'recognition.household.failure.notFound' },
  bad_request: { text: 'recognition.household.failure.badRequest', details: true },
  too_large: { text: 'recognition.household.failure.tooLarge' },
  unsupported_type: { text: 'recognition.household.failure.broken', details: true },
  no_engine: { text: 'recognition.household.failure.noService' },
  unreachable: { text: 'recognition.household.failure.unreachable', details: true },
  bad_answer: { text: 'recognition.household.failure.broken', details: true },
  timeout: { text: 'recognition.household.failure.timeout' },
  internal_error: { text: 'recognition.household.failure.broken', details: true },
  method_not_allowed: { text: 'recognition.household.failure.broken', details: true },
  owner_only: { text: 'recognition.household.failure.ownerOnly' },
};

/** What a test of an engine found out. */
const testCodes: Readonly<Record<string, Wording>> = {
  key_refused: { text: 'recognition.settings.test.keyRefused' },
  no_credit: { text: 'recognition.settings.test.noCredit' },
  model_unavailable: { text: 'recognition.settings.test.noModel' },
  unreachable: { text: 'recognition.settings.test.unreachable' },
  rate_limited: { text: 'recognition.settings.test.rateLimited' },
  no_key: { text: 'recognition.settings.test.noKey' },
};

function find<T>(wordings: Readonly<Record<string, T>>, code: string | null | undefined): T | undefined {
  return code != null && Object.hasOwn(wordings, code) ? wordings[code] : undefined;
}

function toProblem({ text, details }: Wording, failure: InventoryFailure, { t }: Texts): Problem {
  return details === true ? general(t(text), failure) : { text: t(text) };
}

/** The problem of a photo that was not recognised, and whether sending the same one again can help. */
export function describePhotoFailure(failure: InventoryFailure, texts: Texts): { readonly problem: Problem; readonly again: boolean } {
  const wording = find(photoCodes, failure.code) ?? photoStatuses[failure.status];
  return wording === undefined
    ? { problem: describeFailure(failure, texts), again: failure.status === 0 || failure.status >= 500 }
    : { problem: toProblem(wording, failure, texts), again: wording.again };
}

/** The admin key is missing or wrong; a 401 without this code is about InventoryService's own key. */
export function isAdminKeyRefused({ status, code }: InventoryFailure): boolean {
  return status === 401 && code === 'unauthorized';
}

/** With accounts: whoever is signed in is not an owner of the household (any more). */
export function isOwnerOnly({ status, code }: InventoryFailure): boolean {
  return status === 403 && code === 'owner_only';
}

export function describeAdminFailure(failure: InventoryFailure, texts: Texts): Problem {
  const { ofHousehold = false, code, detail } = failure;
  // The gateway says `not_found` too, without a detail, to someone who is not in the household.
  const isGateways = ofHousehold && code === 'not_found' && detail === undefined;
  const wording = isGateways ? undefined : find(ofHousehold ? householdCodes : adminCodes, code);
  return wording === undefined ? describeFailure(failure, texts) : toProblem(wording, failure, texts);
}

/** Why the test of an engine failed. */
export function describeTestCode(code: string | null, { t }: Texts): string {
  const wording = find(testCodes, code);
  return wording === undefined ? t('recognition.settings.test.other', { code: code ?? '?' }) : t(wording.text);
}
