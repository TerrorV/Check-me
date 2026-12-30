// "Probably running out" (CM-132), in the whole app with a fake gateway and in every language: the block above the lists,
// the page with every estimate, the question of the day and its switch. How a day and a reason are worded:
// src/inventory/forecast.test.ts. Today is Wednesday, 30 December 2026.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { languageKey, languages } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import type { ForecastQuestion, ItemForecast } from '../inventory/client';
import { noQuestionsKey } from '../inventory/questions';
import { freshBrowserPerTest, gateway, openHousehold, openPage, signInAs, user } from '../test/accountPages';
import { FakeBasket } from '../test/fakeBasket';
import { estimate, FakeInventoryApi, stockItem } from '../test/fakeInventory';

const words = {
  en: {
    ...{ title: 'Probably running out', add: 'Add to the list', onList: 'On the list', enough: 'Still enough', off: 'Do not ask about this' },
    ...{ options: 'Options for Eggs', all: 'Show all (4)', undo: 'Undo', open: 'Open the list', added: 'Added to “Groceries”: Eggs.' },
    ...{ enoughDone: 'Eggs does not come up here for a week.', offDone: 'Eggs does not come up here any more.' },
    rows: [
      'EggsProbably tomorrowYou buy Eggs about every 4 days, last on Monday.',
      'FlourAround FridayAbout 1.5 kg a week, 600 g left.',
      'SaltNone leftAbout 1.1 pcs a month.',
    ],
    ...{ ask: 'Do you still have Rice?', enoughLeft: 'Enough', little: 'A little', none: 'None', noted: 'Noted: Rice, “None”.' },
    ...{ noQuestions: 'No questions', soon: 'In the next seven days', later: 'Later', isOff: 'Not asked about', again: 'Show it again' },
    ...{ until: 'Comes up again on Jan 6, 2027.', unknown: '1 item has no estimate yet. It takes four purchases, or use in four different weeks.' },
    ...{ empty: 'There are no estimates to show. They come from what you buy and use.', oil: 'OilIn 3 to 6 weeksYou buy Oil about every 45 days, last on Dec 12, 2026.' },
    ...{ unsupported: 'Estimates of what runs out need a newer version of InventoryService.', retry: 'Try again', useSoon: 'Use soon', basket: 'Our basket' },
  },
  bg: {
    ...{ title: 'Вероятно свършва', add: 'Добави в списъка', onList: 'В списъка е', enough: 'Още има', off: 'Не питай за това' },
    ...{ options: 'Възможности за „Eggs“', all: 'Покажи всички (4)', undo: 'Отмени', open: 'Отвори списъка', added: 'Добавено в „Groceries“: Eggs.' },
    ...{ enoughDone: 'Eggs: няма да се показва тук една седмица.', offDone: 'Eggs: вече няма да се показва тук.' },
    rows: [
      'EggsВероятно утреКупувате Eggs на около 4 дни, последно: понеделник.',
      'FlourОколо петъкОколо 1,5 кг на седмица, има още 600 г.',
      'SaltСвършиОколо 1,1 бр. на месец.',
    ],
    ...{ ask: 'Имате ли още Rice?', enoughLeft: 'Достатъчно', little: 'Малко', none: 'Няма', noted: 'Записано: Rice, „Няма“.' },
    ...{ noQuestions: 'Без въпроси', soon: 'През следващите седем дни', later: 'По-късно', isOff: 'Без въпроси за тях', again: 'Показвай пак' },
    ...{ until: 'Ще се появи пак на 6.01.2027 г.', unknown: 'За 1 артикул още няма прогноза. Нужни са четири покупки или използване в четири различни седмици.' },
    ...{ empty: 'Няма прогнози за показване. Те идват от това, което купувате и използвате.', oil: 'OilСлед 3 до 6 седмициКупувате Oil на около 45 дни, последно: 12.12.2026 г.' },
    ...{ unsupported: 'За прогнозите какво свършва трябва по-нова версия на InventoryService.', retry: 'Опитай пак', useSoon: 'Използвай скоро', basket: 'Нашата кошница' },
  },
  es: {
    ...{ title: 'Quizá se acabe', add: 'Añadir a la lista', onList: 'En la lista', enough: 'Aún queda', off: 'No preguntar por esto' },
    ...{ options: 'Opciones de «Eggs»', all: 'Mostrar todos (4)', undo: 'Deshacer', open: 'Abrir la lista', added: 'Añadido a «Groceries»: Eggs.' },
    ...{ enoughDone: 'Eggs: no aparecerá aquí durante una semana.', offDone: 'Eggs: ya no aparecerá aquí.' },
    rows: [
      'EggsProbablemente mañanaCompráis Eggs cada 4 días, más o menos; la última vez, el lunes.',
      'FlourHacia el viernesAlrededor de 1,5 kg por semana; hay 600 g.',
      'SaltNo queda nadaAlrededor de 1,1 uds. al mes.',
    ],
    ...{ ask: '¿Todavía hay Rice?', enoughLeft: 'Suficiente', little: 'Un poco', none: 'Nada', noted: 'Anotado: Rice, «Nada».' },
    ...{ noQuestions: 'Sin preguntas', soon: 'En los próximos siete días', later: 'Más adelante', isOff: 'Sin preguntas', again: 'Volver a mostrar' },
    ...{ until: 'Volverá a aparecer el 6 ene 2027.', unknown: '1 artículo aún no tiene estimación. Hacen falta cuatro compras, o uso en cuatro semanas distintas.' },
    ...{ empty: 'No hay estimaciones que mostrar. Salen de lo que compráis y usáis.', oil: 'OilEn 3 a 6 semanasCompráis Oil cada 45 días, más o menos; la última vez, el 12 dic 2026.' },
    ...{ unsupported: 'Las estimaciones de lo que se acaba necesitan una versión más reciente de InventoryService.', retry: 'Reintentar', useSoon: 'Usar pronto', basket: 'Nuestra cesta' },
  },
} as const;

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const otherListId = '7c1d2e3f-4a5b-4c6d-8e7f-901a2b3c4d5e';
const eggs = estimate('Eggs', '2026-12-31');
const flour = estimate('Flour', '2027-01-01', { key: 'item-1', itemId: 1, use: { averagePerWeek: 1512, unit: 'g' } });
const salt = estimate('Salt', '2026-12-29', { key: 'item-2', itemId: 2, isOut: true, use: { averagePerWeek: 0.25, unit: 'pcs' } });
const oil = estimate('Oil', '2027-01-28', { earliest: '2027-01-20', latest: '2027-02-10', purchases: { last: '2026-12-12', days: 45 } });
const tea = estimate('Tea', null);
const rice: ForecastQuestion = { itemId: 3, name: 'Rice' };

freshBrowserPerTest();

// Loaded on first use by the app; here already, so that no test waits for it on a busy machine.
beforeAll(() =>
  Promise.all([
    ...[import('../inventory/InventorySection'), import('../inventory/InventoryLines'), import('../inventory/ForecastScreen'), import('../inventory/QuestionsSwitch')],
    ...languages.map(loadLanguage),
  ]),
);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 12) });
});

afterEach(() => {
  vi.useRealTimers();
});

const go = (hash: string) => act(() => void (window.location.hash = hash));
const asked = () => gateway.calls.filter(({ path }) => path.includes('/inventory/api/forecast')).length;
/** Long enough for a line that is not to come. */
const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
const plain = (x: Element) => x.textContent?.replace(/\s+/g, ' ');
const comeBack = () => act(() => void document.dispatchEvent(new Event('visibilitychange')));
const notice = (text: string) => screen.findByText((_, x) => x?.classList.contains('MuiAlert-message') === true && plain(x) === text);
const itemsOf = (id: string) => gateway.checkme.items(id).map(({ name }) => name);

/** Ana in Home, whose list has milk on it, with these estimates; null: from an InventoryService without them. */
async function openHome(items: readonly ItemForecast[] | null, { ask = null, hash = '#/lists' }: { ask?: ForecastQuestion | null; hash?: string } = {}) {
  const home = gateway.household('Home', ['Ana']);
  gateway.list(otherListId, home, ['Butter'], { name: 'Party' });
  gateway.list(listId, home, ['milk'], { feedsInventory: true });
  const api = new FakeInventoryApi({
    items: [stockItem(1, 'Flour', { baseUnit: 'g', amount: 600 }), stockItem(2, 'Salt'), stockItem(3, 'Rice', { amount: 2, baseUnit: 'kg' })],
    hasDates: true,
  });
  api.forecast = items === null ? null : { items, ask };
  gateway.dated.set(home, api);
  await signInAs('Ana');
  go(hash);
  if (hash === '#/lists') {
    await screen.findByRole('link', { name: /^Groceries/ });
  }
  return { api, home };
}

describe.each(languages)('what is probably running out, in %s', (language) => {
  const w = words[language];
  const line = (name: string = w.title) => screen.findByRole('region', { name });
  /** The line of the block above the lists, opened by a tap. */
  const openLine = async (name: string = w.title) => {
    const found = await line(name);
    await user.click(within(found).getByRole('button', { expanded: false }));
    return found;
  };
  const rowsOf = (found: HTMLElement) => within(found).getAllByRole('listitem');
  const texts = (row: HTMLElement) => plain(row.querySelector('.MuiListItemText-root') as Element);
  const tap = (action: string, name: string) => user.click(screen.getByRole('button', { name: `${action}: ${name}` }));
  const isGone = () => waitFor(() => expect(screen.queryByRole('region', { name: w.title })).not.toBeInTheDocument());

  beforeEach(() => localStorage.setItem(languageKey, language));

  it('is one line, and a tap shows when and why for each kind of estimate', async () => {
    await openHome([eggs, flour, salt, oil, tea]);
    const found = await line();
    const heading = within(found).getByRole('heading', { level: 3, name: `${w.title} · 3` });
    expect(within(found).getAllByRole('button')).toEqual([within(heading).getByRole('button', { expanded: false })]);
    expect(within(found).queryByRole('list')).not.toBeInTheDocument();
    await openLine();
    expect(rowsOf(found).map(texts)).toEqual(w.rows); // the oil lasts longer, and nothing is known about the tea
    expect(within(found).getByRole('link', { name: /^Flour/ })).toHaveAttribute('href', '#/inventory/stock/1');
    expect(within(found).queryByRole('link', { name: /^Eggs/ })).not.toBeInTheDocument(); // it is in no stock
    expect(within(rowsOf(found)[0]).getAllByRole('button').map((x) => x.getAttribute('aria-label'))).toEqual([
      ...[w.options, `${w.add}: Eggs`, `${w.enough}: Eggs`],
    ]);
    expect(within(found).getByRole('link', { name: w.all })).toHaveAttribute('href', '#/inventory/forecast');
    await user.click(within(heading).getByRole('button', { expanded: true }));
    expect(within(found).queryByRole('list')).not.toBeInTheDocument();
  });

  it('there is no line without an estimate, and none when all of it is on a list, also another one', async () => {
    const { api } = await openHome([oil, tea]);
    await waitFor(() => expect(asked()).toBe(1));
    await settle();
    expect(screen.queryByRole('region', { name: w.title })).not.toBeInTheDocument();
    api.forecast = { items: [estimate('Milk ', '2026-12-31'), estimate('butter', '2027-01-01')], ask: null };
    comeBack();
    await waitFor(() => expect(asked()).toBe(2));
    await settle();
    expect(screen.queryByRole('region', { name: w.title })).not.toBeInTheDocument();
    api.forecast = { items: [estimate('Milk ', '2026-12-31'), eggs], ask: null };
    comeBack();
    await openLine();
    expect(rowsOf(await line()).map(texts)).toEqual([w.rows[0]]);
  });

  it('“add” puts it on the list that feeds the inventory, and leads there', async () => {
    await openHome([eggs]);
    await openLine();
    await tap(w.add, 'Eggs');
    await waitFor(async () => expect((await notice(w.added)).closest('[role="status"]')).toHaveFocus());
    await isGone();
    await waitFor(() => expect(itemsOf(listId)).toEqual(['milk', 'Eggs']));
    comeBack();
    await settle();
    expect(screen.queryByRole('region', { name: w.title })).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: w.open }));
    expect(await screen.findByRole('checkbox', { name: 'Eggs' })).not.toBeChecked();
  });

  it('“still enough” puts it off for a week, “do not ask” for good, and both can be undone', async () => {
    const { api } = await openHome([eggs]);
    await openLine();
    await tap(w.enough, 'Eggs');
    await notice(w.enoughDone);
    await isGone();
    expect(api.forecast?.items[0]).toMatchObject({ snoozedUntil: '2027-01-06', off: false });
    await user.click(screen.getByRole('button', { name: w.undo }));
    expect(rowsOf(await line())).toHaveLength(1);
    expect(api.forecast?.items[0]).toEqual(eggs);

    await user.click(screen.getByRole('button', { name: w.options }));
    await user.click(await screen.findByRole('menuitem', { name: w.off }));
    await notice(w.offDone);
    await isGone();
    expect(api.forecast?.items[0]).toMatchObject({ off: true });
    await user.click(screen.getByRole('button', { name: w.undo }));
    expect(rowsOf(await line())).toHaveLength(1);
    expect(api.forecast?.items[0]).toEqual(eggs);
  });

  it('asks one question below it, and as the line itself when nothing runs out', async () => {
    const { api } = await openHome([eggs], { ask: rice });
    const found = await openLine();
    const group = within(found).getByRole('group', { name: w.ask });
    expect(within(group).getAllByRole('button').map(plain)).toEqual([w.enoughLeft, w.little, w.none]);
    api.forecast = { items: [oil], ask: rice };
    comeBack();
    await isGone();
    const question = await line(w.ask); // still open
    await user.click(within(within(question).getByRole('group', { name: w.ask })).getByRole('button', { name: w.none }));
    await notice(w.noted);
    await waitFor(() => expect(screen.queryByRole('region', { name: w.ask })).not.toBeInTheDocument());
    expect(api.answered).toEqual([{ itemId: 3, answer: 'none' }]);
    expect(api.items[2].amount).toBe(0);
  });

  it('“no questions” in the settings of the household closes the question for good, and only that', async () => {
    const { home } = await openHome([eggs], { ask: rice });
    go('#/household');
    const toggle = await screen.findByRole('switch', { name: w.noQuestions });
    expect(toggle).not.toBeChecked();
    expect(toggle).toHaveAccessibleDescription();
    await user.click(toggle);
    expect(toggle).toBeChecked();
    expect(JSON.parse(localStorage.getItem(`${noQuestionsKey}@${gateway.accountId('Ana')}`) as string)).toEqual([home]);
    go('#/lists');
    await screen.findByRole('link', { name: /^Groceries/ });
    const found = await openLine();
    expect(rowsOf(found)).toHaveLength(1);
    expect(screen.queryByText(w.ask)).not.toBeInTheDocument();
    go('#/inventory/forecast');
    await screen.findByRole('region', { name: w.soon });
    expect(screen.queryByText(w.ask)).not.toBeInTheDocument();
    go('#/household');
    await user.click(await screen.findByRole('switch', { name: w.noQuestions, checked: true }));
    go('#/inventory/forecast');
    expect(await screen.findByRole('group', { name: w.ask })).toBeInTheDocument();
  });

  it('the page has all of them, also what was put off or switched off', async () => {
    const { api } = await openHome([eggs, estimate('Milk', '2027-01-01'), oil, estimate('Bread', '2027-01-01', { snoozedUntil: '2027-01-06' }), estimate('Jam', null, { off: true })], {
      hash: '#/inventory/forecast',
    });
    expect(await screen.findByRole('heading', { level: 1, name: w.title })).toBeInTheDocument();
    const soon = await line(w.soon);
    expect(rowsOf(soon).map((x) => texts(x)?.slice(0, 4))).toEqual(['Eggs', 'Milk']);
    expect(within(soon).getByRole('button', { name: `${w.onList}: Milk` })).toBeDisabled();
    const later = await line(w.later);
    expect(rowsOf(later).map(texts)).toEqual([w.oil]);
    expect(within(later).queryByRole('button', { name: new RegExp(w.enough) })).not.toBeInTheDocument();
    expect(rowsOf(await line(w.enough)).map(texts)).toEqual([`Bread${w.until}`]);
    expect(rowsOf(await line(w.isOff)).map(texts)).toEqual(['Jam']);
    expect(screen.getByText((_, x) => x?.tagName === 'P' && plain(x) === w.unknown)).toBeInTheDocument();

    await tap(w.again, 'Bread');
    await waitFor(() => expect(rowsOf(soon)).toHaveLength(3));
    await tap(w.again, 'Jam');
    await waitFor(() => expect(screen.queryByRole('region', { name: w.isOff })).not.toBeInTheDocument());
    expect(api.forecast?.items.every(({ off, snoozedUntil }) => !off && snoozedUntil === null)).toBe(true);
    await tap(w.add, 'Oil');
    expect(await screen.findByRole('button', { name: `${w.onList}: Oil` })).toBeDisabled();
  });

  it('the page says what it takes, and what is wrong', async () => {
    const { api } = await openHome([], { hash: '#/inventory/forecast' });
    expect(await screen.findByText(w.empty)).toBeInTheDocument();
    go('#/inventory/reorder');
    api.failNext.set('getForecast', { ok: false, status: 503 });
    await user.click(await screen.findByRole('link', { name: w.title }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: w.retry }));
    expect(await screen.findByText(w.empty)).toBeInTheDocument();
    go('#/inventory/reorder');
    api.forecast = null;
    await user.click(await screen.findByRole('link', { name: w.title }));
    expect(await screen.findByText(w.unsupported)).toBeInTheDocument();
  });

  it('there is no line and no message from an InventoryService without estimates, without an inventory, and for a guest', async () => {
    await openHome(null);
    await waitFor(() => expect(asked()).toBe(1));
    await settle();
    expect(screen.queryByRole('region', { name: w.title })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    gateway.hasInventory = false;
    openPage('#/lists');
    await settle();
    expect(screen.queryByRole('region', { name: w.title })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('is one block with “use soon” and the basket, of which one line is open at a time', async () => {
    const { api, home } = await openHome([eggs]);
    api.items = [stockItem(4, 'Yoghurt', { amount: 1, portions: [{ expiresAt: '2027-01-01', amount: 1 }] })];
    const basket = new FakeBasket([['Ham'], ['Ham']], { meat: ['Ham'] });
    basket.enabled = true;
    gateway.baskets.set(home, basket);
    openPage('#/lists');
    const names = [w.title, w.useSoon, w.basket];
    const lines = await waitFor(async () => {
      const found = names.map((name) => screen.getAllByRole('region', { name }).at(-1) as HTMLElement);
      expect(new Set(found.map((x) => x.parentElement)).size).toBe(1);
      return found;
    });
    expect([...(lines[0].parentElement as HTMLElement).children]).toEqual(lines);
    const states = () => lines.map((x) => within(x).getAllByRole('button')[0].getAttribute('aria-expanded'));
    expect(states()).toEqual(['false', 'false', 'false']);
    await user.click(within(lines[0]).getAllByRole('button')[0]);
    expect(states()).toEqual(['true', 'false', 'false']);
    await user.click(within(lines[2]).getAllByRole('button')[0]);
    expect(states()).toEqual(['false', 'false', 'true']);
  });
});

describe('what goes wrong', () => {
  const w = words.en;
  const openLine = async () => user.click(within(await screen.findByRole('region', { name: w.title })).getByRole('button', { expanded: false }));

  it('is said, and the item stays', async () => {
    const { api } = await openHome([eggs], { ask: rice });
    await openLine();
    for (const [method, name] of [['snoozeForecast', `${w.enough}: Eggs`], ['answerForecastQuestion', w.little]] as const) {
      api.failNext.set(method, { ok: false, status: 503 });
      await user.click(await screen.findByRole('button', { name }));
      expect(await screen.findByRole('alert')).toHaveFocus();
      expect(screen.getByRole('button', { name })).toBeEnabled();
    }
    expect(api.forecast?.items).toEqual([eggs]);
    expect(api.answered).toEqual([]);
  });

  it('without the stock the reason says less', async () => {
    const { api } = await openHome([]);
    api.forecast = { items: [flour], ask: null };
    api.failNext.set('getItems', { ok: false, status: 503 });
    comeBack();
    await openLine();
    expect(screen.getByText('About 1.5 kg a week.')).toBeInTheDocument();
  });

  it('nobody is asked anything as a guest', async () => {
    openPage('');
    await waitFor(() => expect(window.location.hash).not.toBe(''));
    go('#/lists');
    await settle();
    await openHousehold();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(asked()).toBe(0);
  });
});
