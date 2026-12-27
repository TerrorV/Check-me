import { describe, expect, it } from 'vitest';
import { languages, type Language } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import type { InventoryFailure } from './client';
import { describeFailure, describeShortStock, describeUnitRefusal } from './failures';

const detail = 'Something in English.';

/** Each failure with its wording; `details`: InventoryService's own text stands behind it. */
const known: readonly { readonly failure: Omit<InventoryFailure, 'ok'>; readonly words: Record<Language, string>; readonly details: boolean }[] = [
  {
    failure: { status: 0 },
    words: {
      en: 'Could not reach InventoryService. Check the address, and that it allows this page (CORS).',
      bg: 'Няма връзка с InventoryService. Провери адреса и дали InventoryService допуска тази страница (CORS).',
      es: 'No se ha podido conectar con InventoryService. Comprueba la dirección y que InventoryService permita esta página (CORS).',
    },
    details: false,
  },
  {
    failure: { status: 401 },
    words: {
      en: 'InventoryService refused the API key. Check the settings.',
      bg: 'InventoryService не приема API ключа. Провери настройките.',
      es: 'InventoryService no acepta la clave API. Revisa los ajustes.',
    },
    details: false,
  },
  {
    failure: { status: 404 },
    words: {
      en: 'There is no InventoryService at this address, or it is an older version. Check the settings.',
      bg: 'На този адрес няма InventoryService или версията му е стара. Провери настройките.',
      es: 'En esta dirección no hay ningún InventoryService o es una versión antigua. Revisa los ajustes.',
    },
    details: true,
  },
  {
    failure: { status: 409, code: 'insufficient-stock' },
    words: {
      en: 'Not enough stock. Nothing was used.',
      bg: 'Наличното не стига. Нищо не е изразходвано.',
      es: 'No hay existencias suficientes. No se ha gastado nada.',
    },
    details: true,
  },
  {
    failure: { status: 409, code: 'idempotency-key-conflict' },
    words: {
      en: 'InventoryService took this for a repeat of an earlier entry and did not record it. Try again.',
      bg: 'InventoryService взе това за повторение на предишен запис и не го записа. Опитай пак.',
      es: 'InventoryService lo ha tomado por una repetición de un registro anterior y no lo ha guardado. Inténtalo de nuevo.',
    },
    details: false,
  },
  {
    failure: { status: 409, code: 'barcode-taken', barcode: '96385074', itemName: 'Мляко' },
    words: {
      en: 'The barcode 96385074 belongs to Мляко. Pick that item.',
      bg: 'Баркодът 96385074 е на продукта „Мляко“. Избери него.',
      es: 'El código de barras 96385074 es del producto «Мляко». Elige ese producto.',
    },
    details: false,
  },
  {
    failure: { status: 422, unit: 'pcs', allowedUnits: ['ml', 'l'] },
    words: {
      en: 'One of the items cannot be measured in pcs.',
      bg: 'Един от продуктите не може да се мери в бр.',
      es: 'Uno de los productos no se puede medir en uds.',
    },
    details: true,
  },
  {
    failure: { status: 503 },
    words: {
      en: 'InventoryService has a problem at the moment. Try again later.',
      bg: 'В момента InventoryService има проблем. Опитай пак по-късно.',
      es: 'InventoryService tiene un problema en este momento. Inténtalo más tarde.',
    },
    details: true,
  },
  {
    failure: { status: 400 },
    words: {
      en: 'That did not work: InventoryService answered with error 400.',
      bg: 'Не се получи: InventoryService върна грешка 400.',
      es: 'No ha funcionado: InventoryService ha respondido con el error 400.',
    },
    details: true,
  },
];

describe.each(languages)('in %s', (language) => {
  it.each(known)('words $failure.status $failure.code', async ({ failure, words, details }) => {
    const texts = await loadLanguage(language);
    expect(describeFailure({ ok: false, ...failure }, texts)).toEqual({ text: words[language] });
    expect(describeFailure({ ok: false, ...failure, title: 'A title.', detail }, texts)).toEqual({
      text: words[language],
      ...(details && { details: detail }),
    });
  });
});

describe('with accounts', () => {
  it.each([
    [{ status: 0 }, 'The server cannot be reached. Check the connection and try again.', undefined],
    [{ status: 401, code: 'signed_out' }, 'You are no longer signed in. Sign in again first.', undefined],
    [
      { status: 404, code: 'not_found', title: 'Not found.' },
      'The inventory of this household cannot be opened. Either you are no longer a member, or this server has no inventory.',
      undefined,
    ],
    [{ status: 404, title: 'Item not found.' }, 'That did not work: InventoryService answered with error 404.', 'Item not found.'],
    [{ status: 502 }, 'InventoryService has a problem at the moment. Try again later.', undefined],
  ])('words %o without an address or a key to check', async (failure, text, details) => {
    const texts = await loadLanguage('en');
    expect(describeFailure({ ok: false, ofHousehold: true, ...failure }, texts)).toEqual({ text, ...(details !== undefined && { details }) });
  });
});

it('falls back to the title behind "Details", and to the general sentence when a field is missing', async () => {
  const texts = await loadLanguage('en');
  expect(describeFailure({ ok: false, status: 409, code: 'barcode-taken', title: 'Barcode belongs to another item.' }, texts)).toEqual({
    text: 'That did not work: InventoryService answered with error 409.',
    details: 'Barcode belongs to another item.',
  });
});

describe('a refused unit', () => {
  it.each([
    ['en', 'Milk cannot be measured in pcs. Use ml or l.', 'Milk cannot be measured in box.'],
    ['bg', 'Продуктът „Milk“ не може да се мери в бр. Избери мл или л.', 'Продуктът „Milk“ не може да се мери в box.'],
    ['es', 'El producto «Milk» no se puede medir en uds. Usa ml o l.', 'El producto «Milk» no se puede medir en box.'],
  ] as const)('is worded in %s with the units the item takes, when InventoryService names them', async (language, withUnits, without) => {
    const texts = await loadLanguage(language);
    expect(describeUnitRefusal('Milk', 'pcs', ['ml', 'l'], texts)).toBe(withUnits);
    expect(describeUnitRefusal('Milk', 'box', [], texts)).toBe(without);
  });
});

describe('too little stock', () => {
  it.each([
    ['en', 'Not enough Milk: 0.5 l in stock, this takes 1.25 l.', 'Not enough Milk in stock.'],
    ['bg', 'Няма достатъчно от „Milk“: има 0,5 л, а трябва 1,25 л.', 'Няма достатъчно от „Milk“.'],
    ['es', 'No hay suficiente de «Milk»: hay 0,5 l y esto requiere 1,25 l.', 'No hay suficiente de «Milk».'],
  ] as const)('is worded in %s with the amounts, when InventoryService names them', async (language, withAmounts, without) => {
    const texts = await loadLanguage(language);
    const failure = { ok: false, status: 409, code: 'insufficient-stock' } as const;
    expect(describeShortStock('Milk', 'l', { ...failure, available: 0.5, required: 1.25 }, texts)).toBe(withAmounts);
    expect(describeShortStock('Milk', 'l', failure, texts)).toBe(without);
  });
});
