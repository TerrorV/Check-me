// How an estimate is worded (CM-132), in every language. Today is Wednesday, 30 December 2026.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { languages } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { estimate } from '../test/fakeInventory';
import { describeReason, describeWhen, isSoon, nextTime } from './forecast';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 23, 30) });
});

afterEach(() => {
  vi.useRealTimers();
});

const plain = (text: string) => text.replace(/\s+/g, ' ');

/** The likely day, the earliest and the latest. */
const days = {
  yesterday: ['2026-12-29', '2026-12-27', '2027-01-01'],
  today: ['2026-12-30', '2026-12-29', '2027-01-01'],
  tomorrow: ['2026-12-31', '2026-12-30', '2027-01-02'],
  friday: ['2027-01-01', '2026-12-31', '2027-01-04'],
  tuesday: ['2027-01-05', '2027-01-03', '2027-01-08'],
  week: ['2027-01-06', '2027-01-04', '2027-01-09'],
  nextWeeks: ['2027-01-08', '2027-01-01', '2027-01-21'],
  oneToTwo: ['2027-01-10', '2027-01-06', '2027-01-14'],
  threeWeeks: ['2027-01-20', '2027-01-19', '2027-01-21'],
  threeToSix: ['2027-02-24', '2027-01-20', '2027-02-10'],
  twoMonths: ['2027-02-26', '2027-02-24', '2027-02-28'],
  threeToFive: ['2027-04-30', '2027-03-31', '2027-05-31'],
  farApart: ['2027-06-30', '2027-02-28', '2036-12-27'],
  years: ['2028-01-01', '2027-06-30', '2036-12-27'],
} as const;

const when = {
  en: [
    ...['Perhaps used up already', 'Probably today', 'Probably tomorrow', 'Around Friday', 'Around Tuesday', 'In about a week'],
    ...['In the next 3 weeks', 'In 1 to 2 weeks', 'In about 3 weeks', 'In 3 to 6 weeks', 'In about 2 months', 'In 3 to 5 months'],
    ...['In about 6 months', 'In more than a year'],
  ],
  bg: [
    ...['Може би вече е свършило', 'Вероятно днес', 'Вероятно утре', 'Около петък', 'Около вторник', 'След около една седмица'],
    ...['През следващите 3 седмици', 'След 1 до 2 седмици', 'След около 3 седмици', 'След 3 до 6 седмици', 'След около 2 месеца', 'След 3 до 5 месеца'],
    ...['След около 6 месеца', 'След повече от година'],
  ],
  es: [
    ...['Quizá ya se ha acabado', 'Probablemente hoy', 'Probablemente mañana', 'Hacia el viernes', 'Hacia el martes', 'En una semana, más o menos'],
    ...['En las próximas 3 semanas', 'En 1 a 2 semanas', 'En unas 3 semanas', 'En 3 a 6 semanas', 'En unos 2 meses', 'En 3 a 5 meses'],
    ...['En unos 6 meses', 'En más de un año'],
  ],
} as const;

const used = (averagePerWeek: number, unit: 'g' | 'kg' | 'ml' | 'l' | 'pcs') => estimate('Flour', '2027-01-01', { use: { averagePerWeek, unit } });
const bought = (last: string, every: number) => estimate('Milk', '2027-01-01', { purchases: { last, days: every } });

/** The estimate, and how much is left. */
const reasons = [
  [bought('2026-12-25', 4.2), undefined],
  [bought('2026-12-30', 6.5), undefined],
  [bought('2026-12-29', 1.2), undefined],
  [bought('2026-12-12', 21), undefined],
  [used(1512.5, 'g'), 600],
  [used(1.5, 'kg'), 0.6],
  [used(0.734, 'l'), 1.25],
  [used(0.25, 'pcs'), 2],
  [used(6, 'pcs'), undefined],
  [{ ...used(300, 'ml'), isOut: true }, 0],
] as const;

const why = {
  en: [
    'You buy Milk about every 4 days, last on Friday.',
    'You buy Milk about every 7 days, most recently today.',
    'You buy Milk nearly every day, most recently yesterday.',
    'You buy Milk about every 21 days, last on Dec 12, 2026.',
    'About 1.5 kg a week, 600 g left.',
    'About 1.5 kg a week, 600 g left.',
    'About 730 ml a week, 1.25 l left.',
    'About 1.1 pcs a month, 2 pcs left.',
    'About 6 pcs a week.',
    'About 300 ml a week.',
  ],
  bg: [
    'Купувате Milk на около 4 дни, последно: петък.',
    'Купувате Milk на около 7 дни, последно днес.',
    'Купувате Milk почти всеки ден, последно вчера.',
    'Купувате Milk на около 21 дни, последно: 12.12.2026 г.',
    'Около 1,5 кг на седмица, има още 600 г.',
    'Около 1,5 кг на седмица, има още 600 г.',
    'Около 730 мл на седмица, има още 1,25 л.',
    'Около 1,1 бр. на месец, има още 2 бр.',
    'Около 6 бр. на седмица.',
    'Около 300 мл на седмица.',
  ],
  es: [
    'Compráis Milk cada 4 días, más o menos; la última vez, el viernes.',
    'Compráis Milk cada 7 días, más o menos; la última vez, hoy.',
    'Compráis Milk casi todos los días; la última vez, ayer.',
    'Compráis Milk cada 21 días, más o menos; la última vez, el 12 dic 2026.',
    'Alrededor de 1,5 kg por semana; hay 600 g.',
    'Alrededor de 1,5 kg por semana; hay 600 g.',
    'Alrededor de 730 ml por semana; hay 1,25 l.',
    'Alrededor de 1,1 uds. al mes; hay 2 uds.',
    'Alrededor de 6 uds. por semana.',
    'Alrededor de 300 ml por semana.',
  ],
} as const;

describe.each(languages)('in %s', (language) => {
  it('says when as roughly as it is known, never to the hour', async () => {
    const texts = await loadLanguage(language);
    const shown = Object.values(days).map(([runsOutOn, earliest, latest]) => describeWhen({ runsOutOn, earliest, latest, isOut: false }, texts));
    expect(shown).toEqual(when[language]);
    expect(shown.join()).not.toMatch(/\d:\d/);
  });

  it('says why, in units one would use', async () => {
    const texts = await loadLanguage(language);
    expect(reasons.map(([item, left]) => plain(describeReason(item, left, texts)))).toEqual(why[language]);
  });
});

it('soon is within seven days or past, unless nobody wants to hear about it', () => {
  expect(isSoon(estimate('Milk', '2027-01-06'))).toBe(true);
  expect(isSoon(estimate('Milk', '2026-12-01'))).toBe(true);
  expect(isSoon(estimate('Milk', '2027-01-07'))).toBe(false);
  expect(isSoon(estimate('Milk', null))).toBe(false);
  expect(isSoon(estimate('Milk', '2027-01-01', { off: true }))).toBe(false);
  expect(isSoon(estimate('Milk', '2027-01-01', { snoozedUntil: '2027-01-02' }))).toBe(false);
  expect(nextTime()).toBe('2027-01-06');
});
