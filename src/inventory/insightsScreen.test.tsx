// "Insights" (CM-127) in every language: the sentence of each chart, its values on tap and by key, its table, too little data, a
// service without it, and the stock of an item. Today is Wednesday, 30 December 2026.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey, languages } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { MemoryListStore } from '../store/MemoryListStore';
import { FakeBasket } from '../test/fakeBasket';
import { FakeInventoryApi, stockItem } from '../test/fakeInventory';
import { FakeTrends, startsUntilNow, type Recorded } from '../test/fakeTrends';
import { loadInsightsTexts } from './insightsTexts';
import { inventorySettingsKey } from './settings';

const words = {
  en: {
    ...{ title: 'Insights', weeks: 'Weeks', months: 'Months', year: '12 months', again: 'Try again', item: 'Item', showAll: 'Show all (8)' },
    unsupported: 'Insights need a newer version of InventoryService.',
    unreachable: /^Could not reach InventoryService\./,
    empty: 'Nothing is recorded yet. The first chart comes once there are three weeks to compare.',
    soon: 'The first chart comes on Jan 4, 2027. Then there are three weeks to compare.',
    soonMonth: 'The first chart comes on Feb 1, 2027. Then there are three months to compare.',
    purchases: ['Purchases per week', 'More purchases last week than the week before: 9 instead of 4.'],
    purchasesMonth: ['Purchases per month', 'Fewer purchases last month than the month before: 20 instead of 30.'],
    same: 'About the same last week as the week before.',
    none: 'Nothing last week, and nothing the week before.',
    nothing: 'Nothing was scanned or ticked off in this time.',
    values: ['Week from Dec 21, 2026: 9 purchases', 'Week from Dec 14, 2026: 4 purchases', 'This week so far: 1 purchase'],
    food: ['Products of each food group per week', 'Fewer products from “Sweets” last week than the week before: 1 instead of 3.'],
    foodMonth: 'Each product counts once a week, and a week counts in the month in which it begins.',
    foodUnsorted: 'The products are not sorted into groups yet.',
    groups: ['Week', 'Fruit', 'Sweets', 'Not sorted yet'],
    often: ['Bought most often', 'Most often: Pears, in 3 of 14 weeks.', '3 of 14'],
    sold: ['Sold per week', 'More “Latte” sold last week than the week before: 40 pcs instead of 25 pcs.'],
    batches: ['Batches per week: good and failed', 'More “Muffin” failed last week than the week before: 9 pcs instead of 1 pcs.'],
    batch: ['Week from Dec 21, 2026: Muffin 20 pcs, 9 pcs failed', 'Muffin: good', 'Muffin: failed'],
    otherUnit: {
      soldNone: 'More “Bread” sold last week than the week before: 9 kg instead of 0 kg.',
      soldSame: 'More “Bread” sold last week than the week before: 30 kg instead of 1 kg.',
      batches: 'More “Dough” made last week than the week before: 9 kg instead of 0 kg.',
      failed: 'More “Dough” failed last week than the week before: 4 kg instead of 0 kg.',
      unsorted: ['More products not sorted yet last week than the week before: 3 instead of 0.', 'Fewer products not sorted yet last week than the week before: 1 instead of 3.'],
    },
    stock: ['Flour: stock at the end of each week', 'Less in stock now than at the end of last week: 1.2 kg instead of 3 kg.', 'Now: 1.2 kg'],
    ...{ use: 'Used or sold: about 1.5 kg a week.', useLater: 'How much is used in a week can be said after four weeks.', noStock: 'Nothing is recorded for this item yet.' },
    gone: 'Flour is no longer in InventoryService.',
  },
  bg: {
    ...{ title: 'Тенденции', weeks: 'Седмици', months: 'Месеци', year: '12 месеца', again: 'Опитай пак', item: 'Продукт', showAll: 'Покажи всички (8)' },
    unsupported: 'За тенденциите трябва по-нова версия на InventoryService.',
    unreachable: /^Няма връзка с InventoryService\./,
    empty: 'Още нищо не е записано. Първата графика идва, когато има три седмици за сравнение.',
    soon: 'Първата графика идва на 4.01.2027 г. Тогава ще има три седмици за сравнение.',
    soonMonth: 'Първата графика идва на 1.02.2027 г. Тогава ще има три месеца за сравнение.',
    purchases: ['Покупки по седмици', 'Повече покупки миналата седмица, отколкото предишната седмица: 9 вместо 4.'],
    purchasesMonth: ['Покупки по месеци', 'По-малко покупки миналия месец, отколкото предишния месец: 20 вместо 30.'],
    same: 'Почти еднакво миналата седмица и предишната седмица.',
    none: 'Нищо миналата седмица и нищо предишната седмица.',
    nothing: 'През това време нищо не е сканирано или отметнато.',
    values: ['Седмица от 21.12.2026 г.: 9 покупки', 'Седмица от 14.12.2026 г.: 4 покупки', 'Тази седмица досега: 1 покупка'],
    food: ['Продукти от всяка група храни по седмици', 'По-малко продукти от „Сладко“ миналата седмица, отколкото предишната седмица: 1 вместо 3.'],
    foodMonth: 'Всеки продукт се брои веднъж на седмица, а седмицата се брои към месеца, в който започва.',
    foodUnsorted: 'Продуктите още не са разпределени по групи.',
    groups: ['Седмица', 'Плодове', 'Сладко', 'Още без група'],
    often: ['Най-често купувано', 'Най-често: Pears, в 3 от 14 седмици.', '3 от 14'],
    sold: ['Продадено по седмици', 'Продадено повече от „Latte“ миналата седмица, отколкото предишната седмица: 40 бр. вместо 25 бр.'],
    batches: ['Партиди по седмици: успешни и неуспешни', 'Повече неуспешни от „Muffin“ миналата седмица, отколкото предишната седмица: 9 бр. вместо 1 бр.'],
    batch: ['Седмица от 21.12.2026 г.: Muffin 20 бр., неуспешни: 9 бр.', 'Muffin: успешни', 'Muffin: неуспешни'],
    otherUnit: {
      soldNone: 'Продадено повече от „Bread“ миналата седмица, отколкото предишната седмица: 9 кг вместо 0 кг.',
      soldSame: 'Продадено повече от „Bread“ миналата седмица, отколкото предишната седмица: 30 кг вместо 1 кг.',
      batches: 'Направено повече от „Dough“ миналата седмица, отколкото предишната седмица: 9 кг вместо 0 кг.',
      failed: 'Повече неуспешни от „Dough“ миналата седмица, отколкото предишната седмица: 4 кг вместо 0 кг.',
      unsorted: ['Повече продукти без група миналата седмица, отколкото предишната седмица: 3 вместо 0.', 'По-малко продукти без група миналата седмица, отколкото предишната седмица: 1 вместо 3.'],
    },
    stock: ['Flour: запас в края на всяка седмица', 'Сега има по-малко, отколкото в края на миналата седмица: 1,2 кг вместо 3 кг.', 'Сега: 1,2 кг'],
    ...{ use: 'Използвано или продадено: около 1,5 кг на седмица.', useLater: 'Колко се използва на седмица, може да се каже след четири седмици.', noStock: 'За този продукт още нищо не е записано.' },
    gone: 'Продуктът „Flour“ вече не е в InventoryService.',
  },
  es: {
    ...{ title: 'Tendencias', weeks: 'Semanas', months: 'Meses', year: '12 meses', again: 'Reintentar', item: 'Producto', showAll: 'Mostrar todo (8)' },
    unsupported: 'Las tendencias necesitan una versión más reciente de InventoryService.',
    unreachable: /^No se ha podido conectar con InventoryService\./,
    empty: 'Aún no hay nada registrado. El primer gráfico llega cuando haya tres semanas que comparar.',
    soon: 'El primer gráfico llega el 4 ene 2027. Entonces habrá tres semanas que comparar.',
    soonMonth: 'El primer gráfico llega el 1 feb 2027. Entonces habrá tres meses que comparar.',
    purchases: ['Compras por semana', 'Más compras la semana pasada que la semana anterior: 9 en vez de 4.'],
    purchasesMonth: ['Compras por mes', 'Menos compras el mes pasado que el mes anterior: 20 en vez de 30.'],
    same: 'Más o menos igual la semana pasada que la semana anterior.',
    none: 'Nada la semana pasada y nada la semana anterior.',
    nothing: 'En este tiempo no se ha escaneado ni tachado nada.',
    values: ['Semana del 21 dic 2026: 9 compras', 'Semana del 14 dic 2026: 4 compras', 'Esta semana hasta ahora: 1 compra'],
    food: ['Productos de cada grupo de alimentos por semana', 'Menos productos de «Dulces» la semana pasada que la semana anterior: 1 en vez de 3.'],
    foodMonth: 'Cada producto cuenta una vez por semana, y una semana cuenta en el mes en que empieza.',
    foodUnsorted: 'Los productos aún no están clasificados en grupos.',
    groups: ['Semana', 'Fruta', 'Dulces', 'Sin clasificar'],
    often: ['Lo que más se compra', 'Lo más frecuente: Pears, en 3 de 14 semanas.', '3 de 14'],
    sold: ['Vendido por semana', 'Se ha vendido más «Latte» la semana pasada que la semana anterior: 40 uds. en vez de 25 uds.'],
    batches: ['Tandas por semana: buenas y fallidas', 'Ha salido mal más «Muffin» la semana pasada que la semana anterior: 9 uds. en vez de 1 ud.'],
    batch: ['Semana del 21 dic 2026: Muffin 20 uds., 9 uds. han salido mal', 'Muffin: ha salido bien', 'Muffin: ha salido mal'],
    otherUnit: {
      soldNone: 'Se ha vendido más «Bread» la semana pasada que la semana anterior: 9 kg en vez de 0 kg.',
      soldSame: 'Se ha vendido más «Bread» la semana pasada que la semana anterior: 30 kg en vez de 1 kg.',
      batches: 'Se ha hecho más «Dough» la semana pasada que la semana anterior: 9 kg en vez de 0 kg.',
      failed: 'Ha salido mal más «Dough» la semana pasada que la semana anterior: 4 kg en vez de 0 kg.',
      unsorted: ['Más productos sin clasificar la semana pasada que la semana anterior: 3 en vez de 0.', 'Menos productos sin clasificar la semana pasada que la semana anterior: 1 en vez de 3.'],
    },
    stock: ['Flour: existencias al final de cada semana', 'Ahora hay menos que al final de la semana pasada: 1,2 kg en vez de 3 kg.', 'Ahora: 1,2 kg'],
    ...{ use: 'Gastado o vendido: unos 1,5 kg por semana.', useLater: 'Cuánto se gasta por semana se podrá decir después de cuatro semanas.', noStock: 'Aún no hay nada registrado de este producto.' },
    gone: 'El producto «Flour» ya no está en InventoryService.',
  },
} as const;

const flour = stockItem(7, 'Flour', { baseUnit: 'kg', amount: 1.2 });
/** What the last weeks had, the current one last; nothing in those before. */
const lately = (count: number, ...amounts: number[]): number[] => [...Array.from({ length: count - amounts.length }, () => 0), ...amounts];

function shop(): Record<'week' | 'month', Recorded> {
  return {
    week: {
      starts: startsUntilNow('week', 60),
      purchases: lately(60, 7, 4, 9, 1),
      products: [
        { itemId: 1, name: 'Latte', unit: 'pcs', sold: lately(60, 30, 25, 40, 3) },
        // More of it than of anything, but in grams.
        { itemId: 2, name: 'Coffee beans', unit: 'g', sold: lately(60, 0, 100, 900, 0) },
      ],
      items: [
        // What the lattes took is no sale of its own.
        { itemId: 3, name: 'Milk', unit: 'l', sold: lately(60, 9, 9, 9, 9) },
        { itemId: 4, name: 'Muffin', unit: 'pcs', made: lately(60, 20, 20, 20, 0), failed: lately(60, 0, 1, 9, 0) },
      ],
      stock: { 7: { unit: 'kg', stock: [5, 4, 3, 1.2], averageUsePerWeek: 1.483 } },
    },
    month: { starts: startsUntilNow('month', 24), purchases: lately(24, 30, 20, 5) },
  };
}

const groups = { fruit: ['Pears'], sweets: ['Cake', 'Pie', 'Jam'], notFood: ['Soap'] };
const basket = () => new FakeBasket([['Pears'], ['Pears', 'Cake', 'Pie', 'Jam', 'Soap'], ['Pears', 'Cake', 'X1'], []], groups);

beforeAll(async () => {
  await Promise.all([import('./InventorySection'), import('./InsightsScreen'), ...languages.map(loadLanguage), ...languages.map(loadInsightsTexts)]);
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 30, 12) });
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  vi.useRealTimers();
});

describe.each(languages)('“Insights” in %s', (language) => {
  const w = words[language];
  const user = userEvent.setup();
  const button = (name: string) => screen.findByRole('button', { name });
  const plain = (text: string | null | undefined) => text?.replace(/\s/g, ' ');
  const chart = (name: string) => screen.findByRole('slider', { name });
  const value = async (name: string) => plain((await chart(name)).getAttribute('aria-valuetext'));
  /** The rows of a table, without the headings. */
  const table = async (name: string) => (await screen.findByRole('table', { name })).querySelectorAll('tbody tr');
  const cells = (row: Element) => [...row.children].map((x) => plain(x.textContent));
  const sentence = async (text: string) => expect(await screen.findByText((_, element) => element?.tagName === 'P' && plain(element.textContent) === text)).toBeInTheDocument();

  function open(api: FakeInventoryApi, hash = '#/inventory/insights') {
    localStorage.setItem(languageKey, language);
    localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
    window.history.replaceState(null, '', `/${hash}`);
    return render(<App store={new MemoryListStore()} inventoryApi={() => api} />);
  }

  it('says in a sentence how purchases changed; shows the values by key and by tap, and all of them in a table', async () => {
    const trends = new FakeTrends(shop());
    open(new FakeInventoryApi({ trends, basket: basket() }));
    const [title, change] = w.purchases;
    await sentence(change);
    expect(screen.getByRole('heading', { level: 1, name: w.title })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: title })).toBeInTheDocument();
    expect(trends.asked).toEqual([{ by: 'week', from: '2026-09-28' }]);

    const slider = await chart(title);
    expect(await value(title)).toBe(w.values[0]);
    act(slider);
    await user.keyboard('{ArrowLeft}');
    expect(await value(title)).toBe(w.values[1]);
    await user.keyboard('{End}{ArrowRight}');
    expect(await value(title)).toBe(w.values[2]);
    await user.keyboard('{Home}{ArrowLeft}');
    expect(slider).toHaveAttribute('aria-valuenow', '0');

    const plot = slider.querySelector('svg') as SVGSVGElement;
    plot.getBoundingClientRect = () => ({ left: 10, width: 280 }) as DOMRect;
    fireEvent.click(plot, { clientX: 10 + 20 * 12 + 3 });
    expect(await value(title)).toBe(w.values[0]);
    expect(within(slider).getByText(w.values[0].split(/: (?=\d)/)[1])).toBeVisible();

    const rows = await table(title);
    expect(rows).toHaveLength(14);
    expect([...rows].slice(-3).map((row) => cells(row)[1])).toEqual(['4', '9', '1']);
    expect(cells(rows[12])[0]).toBe(w.values[0].split(/: (?=\d)/)[0]);
  });

  it('compares months, over a longer time', async () => {
    const trends = new FakeTrends(shop());
    open(new FakeInventoryApi({ trends, basket: basket() }));
    await user.click(await button(w.months));
    await sentence(w.purchasesMonth[1]);
    expect(await table(w.purchasesMonth[0])).toHaveLength(4);
    expect(screen.getByText(w.foodMonth)).toBeInTheDocument();
    await user.click(await button(w.year));
    await waitFor(async () => expect(await table(w.purchasesMonth[0])).toHaveLength(13));
    expect(trends.asked.slice(1)).toEqual([{ by: 'month', from: '2026-09-01' }, { by: 'month', from: '2025-12-01' }]);
  });

  it('has no chart with fewer than three periods, but says when there will be one', async () => {
    const trends = new FakeTrends({
      week: { starts: startsUntilNow('week', 2), purchases: [3, 1], stock: { 7: { unit: 'kg', stock: [3, 1], averageUsePerWeek: null } } },
      month: { starts: startsUntilNow('month', 1), purchases: [4] },
    });
    const page = open(new FakeInventoryApi({ trends, basket: basket(), items: [flour] }), '#/inventory/insights/7');
    expect(await screen.findByText(w.useLater)).toBeInTheDocument();
    expect(screen.getAllByText((_, x) => x?.tagName === 'P' && plain(x.textContent) === w.soon)).toHaveLength(2); // the item says so as well
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await user.click(await button(w.months));
    await sentence(w.soonMonth);
    page.unmount();

    open(new FakeInventoryApi({ trends: new FakeTrends(), basket: basket() }));
    expect(await screen.findByText(w.empty)).toBeInTheDocument();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
  });

  it('says so when nothing changed, or there was nothing', async () => {
    const starts = startsUntilNow('week', 4);
    const page = open(new FakeInventoryApi({ trends: new FakeTrends({ week: { starts, purchases: [1, 5, 5, 0] } }), basket: basket() }));
    expect(await screen.findByText(w.same)).toBeInTheDocument();
    page.unmount();
    const quiet = open(new FakeInventoryApi({ trends: new FakeTrends({ week: { starts, purchases: [1, 0, 0, 0] } }), basket: basket() }));
    expect(await screen.findByText(w.none)).toBeInTheDocument();
    quiet.unmount();
    open(new FakeInventoryApi({ trends: new FakeTrends({ week: { starts } }), basket: new FakeBasket([]) }));
    expect(await screen.findByText(w.nothing)).toBeInTheDocument();
    // Nothing sold, nothing made: not a word about it.
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1);
  });

  it('shows food groups only where they are switched on, and what was bought in the most weeks anyway', async () => {
    const page = open(new FakeInventoryApi({ trends: new FakeTrends(shop()), basket: basket() }));
    await sentence(w.food[1]);
    const heads = [...(await screen.findByRole('table', { name: w.food[0] })).querySelectorAll('thead th')].map((x) => x.textContent);
    expect(heads).toEqual(w.groups);
    expect([...(await table(w.food[0]))].slice(-4).map((row) => cells(row).slice(1))).toEqual([['1', '0', '0'], ['1', '3', '0'], ['1', '1', '1'], ['0', '0', '0']]);
    expect(screen.getByText(w.often[1])).toBeInTheDocument();
    expect(cells((await table(w.often[0]))[0])).toEqual(['Pears', w.often[2]]);
    page.unmount();

    const off = basket();
    off.enabled = false;
    const without = open(new FakeInventoryApi({ trends: new FakeTrends(shop()), basket: off }));
    expect(await screen.findByText(w.often[1])).toBeInTheDocument();
    expect(screen.queryByText(w.food[0])).not.toBeInTheDocument();
    expect(off.sent).toEqual([]);
    without.unmount();

    open(new FakeInventoryApi({ trends: new FakeTrends(shop()), basket: new FakeBasket([['A'], ['A'], []]) }));
    expect(await screen.findByText(w.foodUnsorted)).toBeInTheDocument();
    expect(screen.queryByRole('slider', { name: w.food[0] })).not.toBeInTheDocument();
  });

  it('shows what was sold, from the products, and batches with good and failed ones', async () => {
    const recorded = shop();
    const page = open(new FakeInventoryApi({ trends: new FakeTrends(recorded), basket: basket() }));
    await sentence(w.sold[1]);
    const heads = [...(await screen.findByRole('table', { name: w.sold[0] })).querySelectorAll('thead th')].map((x) => x.textContent);
    expect(heads.slice(1)).toEqual(['Latte', 'Coffee beans']); // no milk
    await sentence(w.batches[1]);
    expect(await value(w.batches[0])).toBe(w.batch[0]);
    const [, ...parts] = [...(await screen.findByRole('table', { name: w.batches[0] })).querySelectorAll('thead th')].map((x) => x.textContent);
    expect(parts).toEqual(w.batch.slice(1));
    // Both parts of the bar of last week.
    expect((await chart(w.batches[0])).querySelectorAll('[data-bar="12"]')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: w.showAll })).not.toBeInTheDocument();
    page.unmount();

    const products = Array.from({ length: 8 }, (_, i) => ({ itemId: 10 + i, name: `Cake ${i}`, unit: 'pcs', sold: lately(60, 1, 2, 3, 4) }));
    open(new FakeInventoryApi({ trends: new FakeTrends({ ...recorded, week: { ...recorded.week, products } }), basket: basket() }));
    expect((await chart(w.sold[0])).querySelectorAll('svg')).toHaveLength(6);
    await user.click(await button(w.showAll));
    expect((await chart(w.sold[0])).querySelectorAll('svg')).toHaveLength(8);
  });

  describe('when nothing changed in the first unit, or in the sorted groups', () => {
    const purchases = [1, 2, 3, 4, 5, 0];
    /** The sentence under the heading of a chart. */
    const sentenceOf = async (title: string) => plain((await screen.findByRole('heading', { level: 2, name: title })).nextElementSibling?.textContent);
    const latte = (...sold: number[]) => ({ itemId: 1, name: 'Latte', unit: 'pcs', sold });
    const bread = (...sold: number[]) => ({ itemId: 2, name: 'Bread', unit: 'kg', sold });
    const muffin = (...made: number[]) => ({ itemId: 3, name: 'Muffin', unit: 'pcs', made });
    const dough = (made: number[], failed: number[]) => ({ itemId: 4, name: 'Dough', unit: 'kg', made, failed });
    const openWith = (recorded: Partial<Recorded>, bought = new FakeBasket([])) =>
      open(new FakeInventoryApi({ trends: new FakeTrends({ week: { starts: startsUntilNow('week', 6), purchases, ...recorded } }), basket: bought }));

    it.each([
      ['there was none of the first', [latte(5, 5, 5, 0, 0, 0), bread(0, 0, 0, 0, 9, 0)], w.otherUnit.soldNone],
      ['the first stayed the same', [latte(5, 5, 5, 5, 5, 0), bread(0, 0, 0, 1, 30, 0)], w.otherUnit.soldSame],
      ['nothing changed at all', [latte(5, 5, 5, 0, 0, 0), bread(0, 0, 0, 9, 9, 0)], w.same],
      ['there was nothing at all', [latte(5, 5, 5, 0, 0, 0), bread(0, 0, 9, 0, 0, 9)], w.none],
    ])('sold: %s', async (_, products, said) => {
      openWith({ products });
      expect(await sentenceOf(w.sold[0])).toBe(said);
    });

    it.each([
      ['more of another was made', [muffin(5, 5, 5, 0, 0, 0), dough([0, 0, 0, 0, 9, 0], [0, 0, 0, 0, 4, 0])], w.otherUnit.batches],
      ['more of another failed', [muffin(5, 5, 5, 5, 5, 0), dough([0, 0, 0, 9, 9, 0], [0, 0, 0, 0, 4, 0])], w.otherUnit.failed],
      ['nothing changed at all', [muffin(5, 5, 5, 0, 0, 0), dough([0, 0, 0, 0, 0, 0], [0, 0, 0, 4, 4, 0])], w.same],
      ['there was nothing at all', [muffin(5, 5, 5, 0, 0, 0), dough([0, 0, 9, 0, 0, 0], [0, 0, 4, 0, 0, 0])], w.none],
    ])('batches: %s', async (_, items, said) => {
      openWith({ items });
      expect(await sentenceOf(w.batches[0])).toBe(said);
    });

    it.each([
      ['more of what is not sorted yet', [['Pears'], ['Pears'], [], ['X1', 'X2', 'X3'], []], w.otherUnit.unsorted[0]],
      ['less of what is not sorted yet', [['Pears'], ['Pears', 'X1', 'X2', 'X3'], ['Pears', 'X1'], []], w.otherUnit.unsorted[1]],
      ['nothing changed at all', [['Pears'], ['X1'], ['X2'], []], w.same],
      ['there was nothing at all', [['Pears'], ['X1'], [], [], []], w.none],
    ])('food groups: %s', async (_, weeks, said) => {
      openWith({}, new FakeBasket(weeks, groups));
      expect(await sentenceOf(w.food[0])).toBe(said);
    });
  });

  it('shows the stock of an item over time and about how much of it is used in a week', async () => {
    const api = new FakeInventoryApi({ trends: new FakeTrends(shop()), basket: basket(), items: [flour, stockItem(8, 'Salt')] });
    open(api);
    await user.click(await screen.findByRole('combobox', { name: w.item }));
    await user.click(await screen.findByRole('option', { name: 'Flour' }));
    await sentence(w.use);
    await sentence(w.stock[1]);
    expect(screen.getByRole('heading', { level: 3, name: w.stock[0] })).toBeInTheDocument();
    expect(await value(w.stock[0])).toBe(w.stock[2]);
    expect(await table(w.stock[0])).toHaveLength(4);

    await user.click(screen.getByRole('combobox', { name: w.item }));
    await user.click(await screen.findByRole('option', { name: 'Salt' }));
    expect(await screen.findByText(w.noStock)).toBeInTheDocument();
    api.items = [stockItem(8, 'Salt')];
    await user.click(screen.getByRole('combobox', { name: w.item }));
    await user.click(await screen.findByRole('option', { name: 'Flour' }));
    expect(await screen.findByText(w.gone)).toBeInTheDocument();
  });

  it('can be reached from the inventory and from an item, which is chosen then', async () => {
    open(new FakeInventoryApi({ trends: new FakeTrends(shop()), basket: basket(), items: [flour] }), '#/inventory/stock');
    expect(await screen.findByRole('link', { name: w.title })).toHaveAttribute('href', '#/inventory/insights');
    await user.click(await screen.findByRole('button', { name: /Flour/ }));
    const link = (await screen.findAllByRole('link', { name: w.title })).at(-1) as HTMLElement;
    expect(link).toHaveAttribute('href', '#/inventory/insights/7');
    window.location.hash = '#/inventory/insights/7';
    expect(await screen.findByRole('heading', { level: 3, name: w.stock[0] })).toBeInTheDocument();
  });

  it('says when InventoryService is too old for it, and tries again after a failure', async () => {
    const page = open(new FakeInventoryApi({ basket: basket() }));
    expect(await screen.findByText(w.unsupported)).toBeInTheDocument();
    page.unmount();
    const api = new FakeInventoryApi({ trends: new FakeTrends(shop()), basket: basket() });
    api.failNext.set('getBasket', { ok: false, status: 0 });
    open(api);
    expect(await screen.findByText(w.unreachable)).toBeInTheDocument();
    await user.click(await button(w.again));
    await sentence(w.purchases[1]);
  });
});

function act(slider: HTMLElement): void {
  slider.focus();
  expect(slider).toHaveFocus();
}
