// "Our basket" (CM-126) in every language: switching it on, the groups with their words, too little data, nothing sorted, a
// service without it, correcting a group, and the ideas.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey, languages } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { MemoryListStore } from '../store/MemoryListStore';
import type { Item } from '../store/types';
import { FakeBasket } from '../test/fakeBasket';
import { FakeInventoryApi } from '../test/fakeInventory';
import { inventorySettingsKey } from './settings';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';

const words = {
  en: {
    title: 'Our basket',
    intro: /^“Our basket” shows every week .* their names go to the provider of photo recognition\.$/,
    ...{ on: 'Switch on for the household', off: 'Switch off “Our basket”', again: 'Try again', cancel: 'Cancel' },
    onlySeen: 'Only what was scanned or ticked off counts here.',
    unsupported: '“Our basket” needs a newer version of InventoryService.',
    unreachable: /^Could not reach InventoryService\./,
    empty: 'Nothing was scanned or ticked off in the last four weeks.',
    emptyWeek: 'Nothing was scanned or ticked off in this week.',
    ...{ vegetables: 'Vegetables', fruit: 'Fruit', sweets: 'Sweets', legumes: 'Beans, lentils and nuts', notFood: 'Not food', unsorted: 'Not sorted yet' },
    ...{ little: 'little', some: 'some', good: 'good variety', many: 'many kinds' },
    notSeen: 'Not seen: Whole grain, Other grains and potatoes, Beans, lentils and nuts, Fish, and Eggs and dairy.',
    notSeenWeek: 'Not seen: Vegetables, Fruit, Whole grain, Other grains and potatoes, Beans, lentils and nuts, Fish, and Eggs and dairy.',
    weeks: ['This week0 products', 'Last week1 product', 'Week from Dec 14, 20265 products', 'Week from Dec 7, 202612 products'],
    sorting: 'The products are being sorted. This can take a moment.',
    byHand: 'Products cannot be sorted automatically at the moment. Tap one and choose its group.',
    sort: 'Where does “Tofu” belong?',
    sorted: '“Tofu” is now under “Beans, lentils and nuts”.',
    few: 'Ideas come once something was seen in 3 of the last four weeks. So far it is 1 week.',
    ideasUnsorted: 'Ideas come once more of the products are sorted.',
    ideasNone: 'No ideas this week.',
    ideas: [
      ['Chickpeas', 'Chickpeas: in a salad, or mashed as a dip.', 'Not seen: Beans, lentils and nuts.'],
      ['Wholemeal bread', 'Wholemeal bread: a change for sandwiches.', 'Not seen: Whole grain.'],
      ['Frozen fish fillets', 'Frozen fish fillets: from the freezer into the oven.', 'Not seen: Fish.'],
    ],
    general: 'General tips, not medical advice.',
    ...{ add: 'Add to the list', onList: 'On the list', added: 'Added to the list: Chickpeas.', openList: 'Open the list' },
    ...{ notForUs: 'Not for us', gone: 'This idea does not come back on this device: Chickpeas.', undo: 'Undo', next: 'Beans' },
  },
  bg: {
    title: 'Нашата кошница',
    intro: /^„Нашата кошница“ показва всяка седмица .* имената им се изпращат на доставчика на разпознаването на снимки\.$/,
    ...{ on: 'Включи за домакинството', off: 'Изключи „Нашата кошница“', again: 'Опитай пак', cancel: 'Отказ' },
    onlySeen: 'Тук се брои само каквото е сканирано или отметнато.',
    unsupported: 'За „Нашата кошница“ трябва по-нова версия на InventoryService.',
    unreachable: /^Няма връзка с InventoryService\./,
    empty: 'През последните четири седмици нищо не е сканирано или отметнато.',
    emptyWeek: 'През тази седмица нищо не е сканирано или отметнато.',
    ...{ vegetables: 'Зеленчуци', fruit: 'Плодове', sweets: 'Сладко', legumes: 'Бобови и ядки', notFood: 'Не е храна', unsorted: 'Още без група' },
    ...{ little: 'малко', some: 'няколко вида', good: 'добро разнообразие', many: 'много видове' },
    notSeen: 'Не видяхме: Пълнозърнести, Други зърнени и картофи, Бобови и ядки, Риба и Яйца и млечни.',
    notSeenWeek: 'Не видяхме: Зеленчуци, Плодове, Пълнозърнести, Други зърнени и картофи, Бобови и ядки, Риба и Яйца и млечни.',
    weeks: ['Тази седмица0 продукта', 'Миналата седмица1 продукт', 'Седмица от 14.12.2026 г.5 продукта', 'Седмица от 7.12.2026 г.12 продукта'],
    sorting: 'Продуктите се разпределят по групи. Това може да отнеме малко време.',
    byHand: 'В момента продуктите не могат да се разпределят автоматично. Докосни продукт и избери групата му.',
    sort: 'В коя група е „Tofu“?',
    sorted: '„Tofu“ вече е в групата „Бобови и ядки“.',
    few: 'Идеите идват, когато има покупки в 3 от последните четири седмици. Засега е 1 седмица.',
    ideasUnsorted: 'Идеите идват, когато повече от продуктите имат група.',
    ideasNone: 'Тази седмица няма идеи.',
    ideas: [
      ['Нахут', 'Нахут: в салата или на пюре за топене.', 'Не видяхме: Бобови и ядки.'],
      ['Пълнозърнест хляб', 'Пълнозърнест хляб: за разнообразие в сандвичите.', 'Не видяхме: Пълнозърнести.'],
      ['Замразено рибно филе', 'Замразено рибно филе: от фризера право във фурната.', 'Не видяхме: Риба.'],
    ],
    general: 'Общи съвети, а не медицински.',
    ...{ add: 'Добави в списъка', onList: 'В списъка е', added: 'Добавено в списъка: Нахут.', openList: 'Отвори списъка' },
    ...{ notForUs: 'Не е за нас', gone: 'Тази идея няма да се появи пак на това устройство: Нахут.', undo: 'Отмени', next: 'Боб' },
  },
  es: {
    title: 'Nuestra cesta',
    intro: /^«Nuestra cesta» muestra cada semana .* sus nombres se envían al proveedor del reconocimiento de fotos\.$/,
    ...{ on: 'Activar para el hogar', off: 'Desactivar «Nuestra cesta»', again: 'Reintentar', cancel: 'Cancelar' },
    onlySeen: 'Aquí solo cuenta lo que se ha escaneado o tachado.',
    unsupported: '«Nuestra cesta» necesita una versión más reciente de InventoryService.',
    unreachable: /^No se ha podido conectar con InventoryService\./,
    empty: 'En las últimas cuatro semanas no se ha escaneado ni tachado nada.',
    emptyWeek: 'En esa semana no se escaneó ni se tachó nada.',
    ...{ vegetables: 'Verduras', fruit: 'Fruta', sweets: 'Dulces', legumes: 'Legumbres y frutos secos', notFood: 'No es comida', unsorted: 'Sin clasificar' },
    ...{ little: 'poco', some: 'algo de variedad', good: 'buena variedad', many: 'muchos tipos' },
    notSeen: 'No hemos visto: Cereales integrales, Otros cereales y patatas, Legumbres y frutos secos, Pescado y Huevos y lácteos.',
    notSeenWeek: 'No hemos visto: Verduras, Fruta, Cereales integrales, Otros cereales y patatas, Legumbres y frutos secos, Pescado y Huevos y lácteos.',
    weeks: ['Esta semana0 productos', 'La semana pasada1 producto', 'Semana del 14 dic 20265 productos', 'Semana del 7 dic 202612 productos'],
    sorting: 'Los productos se están clasificando. Puede tardar un momento.',
    byHand: 'Ahora mismo los productos no se pueden clasificar automáticamente. Toca uno y elige su grupo.',
    sort: '¿A qué grupo pertenece «Tofu»?',
    sorted: '«Tofu» está ahora en «Legumbres y frutos secos».',
    few: 'Las ideas llegan cuando hay compras en 3 de las últimas cuatro semanas. Por ahora es 1 semana.',
    ideasUnsorted: 'Las ideas llegan cuando haya más productos clasificados.',
    ideasNone: 'Esta semana no hay ideas.',
    ideas: [
      ['Garbanzos', 'Garbanzos: en ensalada o en puré para untar.', 'No hemos visto: Legumbres y frutos secos.'],
      ['Pan integral', 'Pan integral: un cambio para los bocadillos.', 'No hemos visto: Cereales integrales.'],
      ['Filetes de pescado congelados', 'Filetes de pescado congelados: del congelador al horno.', 'No hemos visto: Pescado.'],
    ],
    general: 'Consejos generales, no médicos.',
    ...{ add: 'Añadir a la lista', onList: 'En la lista', added: 'Añadido a la lista: Garbanzos.', openList: 'Abrir la lista' },
    ...{ notForUs: 'No es para nosotros', gone: 'Esta idea no volverá a aparecer en este dispositivo: Garbanzos.', undo: 'Deshacer', next: 'Alubias' },
  },
} as const;

const vegetables = ['Beetroot', 'Celery', 'Cucumber', 'Leek', 'Onion', 'Pepper', 'Radish', 'Tomato'];
const sweets = Array.from({ length: 9 }, (_, i) => `Cake ${i + 1}`);
const groups = { vegetables, fruit: ['Pears'], sweets, notFood: ['Soap'] };
const cart = { recognition: true, modes: ['cart'] } as const;
/** Four weeks; nothing yet in the current one. */
const months = () => new FakeBasket([[...vegetables.slice(0, 3), ...sweets], [...vegetables.slice(3), 'Tofu'].slice(0, 5), ['Cake 1'], []], groups);

beforeAll(async () => {
  await Promise.all([import('./InventorySection'), ...languages.map(loadLanguage)]);
});

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

describe.each(languages)('“Our basket” in %s', (language) => {
  const w = words[language];
  const user = userEvent.setup();
  const button = (name: string) => screen.findByRole('button', { name });
  const products = async (group: string) => within(await screen.findByRole('list', { name: group })).getAllByRole('button').map((x) => x.textContent);
  const wordOf = (group: string) => screen.getByRole('heading', { name: group }).nextSibling?.textContent;

  function open(api: FakeInventoryApi, items: readonly Item[] = []) {
    localStorage.setItem(languageKey, language);
    localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
    localStorage.setItem('checkme.lastListId', listId);
    window.history.replaceState(null, '', '/#/inventory/basket');
    const store = new MemoryListStore({ lists: [{ id: listId, items }] });
    return { store, ...render(<App store={store} inventoryApi={() => api} />) };
  }

  it('says what it does before it is switched on, reads nothing until then, and can be switched off', async () => {
    const basket = months();
    basket.enabled = false;
    const api = new FakeInventoryApi({ basket });
    open(api);
    const intro = await screen.findByText(w.intro);
    expect(intro.textContent?.match(/[.](?= |$)/g)).toHaveLength(2);
    expect(screen.getByRole('heading', { level: 1, name: w.title })).toBeInTheDocument();
    expect(api.calls).toEqual(['getBasketEnabled']);

    api.failNext.set('setBasketEnabled', { ok: false, status: 0 });
    await user.click(await button(w.on));
    expect(await screen.findByText(w.unreachable)).toBeInTheDocument();
    expect(basket.sent).toEqual([]);
    await user.click(await button(w.on));
    expect(await screen.findByText(w.onlySeen)).toBeInTheDocument();
    expect(basket.enabled).toBe(true);
    await user.click(await button(w.off));
    expect(await screen.findByText(w.intro)).toBeInTheDocument();
    expect(basket.enabled).toBe(false);
  });

  it('shows the groups of four weeks with a word each, and what was not seen', async () => {
    const basket = new FakeBasket([[...vegetables, 'Pears'], [...sweets, 'Soap'], ['PEARS']], groups);
    open(new FakeInventoryApi({ basket }));
    expect(await products(w.vegetables)).toEqual(vegetables);
    expect(wordOf(w.vegetables)).toBe(w.good);
    expect(await products(w.fruit)).toEqual(['PEARS']);
    expect(wordOf(w.fruit)).toBe(w.little);
    expect(wordOf(w.sweets)).toBe(w.many);
    expect(await products(w.notFood)).toEqual(['Soap']);
    expect(wordOf(w.notFood)).toBeUndefined();
    expect(screen.getByText(w.notSeen)).toBeInTheDocument();
    expect(screen.getByText(w.onlySeen)).toBeInTheDocument();
  });

  it('shows each week by itself', async () => {
    open(new FakeInventoryApi({ basket: months() }));
    await screen.findByText(w.onlySeen);
    const weeks = screen.getAllByRole('button', { expanded: false });
    expect(weeks.map((x) => x.textContent?.replace(/\s/g, ' '))).toEqual(w.weeks);
    await user.click(weeks[0]);
    expect(await screen.findByText(w.emptyWeek)).toBeInTheDocument();
    await user.click(weeks[1]);
    expect(await screen.findByText(w.notSeenWeek)).toBeInTheDocument();
    await user.click(weeks[2]);
    await waitFor(() => expect(screen.getAllByRole('heading', { name: w.vegetables })).toHaveLength(2));
    expect(screen.getAllByRole('heading', { name: w.vegetables })[1].nextSibling).toHaveTextContent(w.good);
  });

  it('has no ideas yet with too little data, and says so when there is none at all', async () => {
    const basket = new FakeBasket([['Pears']], groups);
    const page = open(new FakeInventoryApi({ basket }));
    expect(await screen.findByText(w.few)).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.queryByText(w.general)).not.toBeInTheDocument();
    page.unmount();

    basket.weeks = [];
    open(new FakeInventoryApi({ basket }));
    expect(await screen.findByText(w.empty)).toBeInTheDocument();
    expect(screen.queryByText(w.few)).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(w.notSeen.split(':')[0]);
  });

  it('claims nothing while nothing is sorted; a tap on a product says where it belongs', async () => {
    const basket = new FakeBasket([['Tofu', 'Pears'], ['tofu'], ['Tofu']]);
    const api = new FakeInventoryApi({ basket });
    open(api);
    expect(await products(w.unsorted)).toEqual(['Pears', 'Tofu']);
    expect(screen.getByText(w.byHand)).toBeInTheDocument();
    expect(screen.getByText(w.ideasUnsorted)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(w.notSeen.split(':')[0]);

    await user.click(await button('Tofu'));
    const dialog = await screen.findByRole('dialog', { name: w.sort });
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(13);
    api.failNext.set('setFoodGroup', { ok: false, status: 0 });
    await user.click(within(dialog).getByRole('button', { name: w.legumes }));
    expect(await within(dialog).findByText(w.unreachable)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: w.legumes }));
    expect(await screen.findByText(w.sorted)).toBeInTheDocument();
    expect(basket.groups.get('tofu')).toBe('legumesNuts');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await products(w.legumes)).toEqual(['Tofu']);
    expect(await products(w.unsorted)).toEqual(['Pears']);
  });

  it('looks again while products are being sorted, and leaves what nobody knows', async () => {
    const basket = new FakeBasket([['Pears', 'Tofu', 'X1']]);
    basket.recognised = { Pears: 'fruit', Tofu: 'legumesNuts' };
    open(new FakeInventoryApi({ basket, capabilities: cart }));
    expect(await screen.findByText(w.sorting)).toBeInTheDocument();
    expect(await products(w.unsorted)).toEqual(['Pears', 'Tofu', 'X1']);
    await waitFor(async () => expect(await products(w.unsorted)).toEqual(['X1']), { timeout: 5_000 });
    expect(await products(w.fruit)).toEqual(['Pears']);
    expect(basket.sent).toEqual(['Pears', 'Tofu', 'X1']);
  });

  it('says so when the service does not have it, and tries again after a failure', async () => {
    const page = open(new FakeInventoryApi());
    expect(await screen.findByText(w.unsupported)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: w.on })).not.toBeInTheDocument();
    page.unmount();

    const api = new FakeInventoryApi({ basket: months() });
    api.failNext.set('getBasket', { ok: false, status: 0 });
    open(api);
    expect(await screen.findByText(w.unreachable)).toBeInTheDocument();
    await user.click(await button(w.again));
    expect(await screen.findByText(w.onlySeen)).toBeInTheDocument();
  });

  it('has up to three ideas: one goes on the list, one never comes back', async () => {
    const enough = { vegetables: vegetables.slice(0, 4), fruit: ['Pears', 'Plums', 'Figs'], meat: ['Ham'] };
    const names = Object.values(enough).flat();
    const basket = new FakeBasket([names, names, names], enough);
    const page = open(new FakeInventoryApi({ basket }));
    const [idea] = await screen.findAllByRole('article');
    const ideas = () => screen.getAllByRole('article').map((x) => [x.getAttribute('aria-label'), ...[...x.querySelectorAll('p')].map((p) => p.textContent)]);
    expect(ideas()).toEqual(w.ideas);
    expect(screen.getByText(w.general)).toBeInTheDocument();

    await user.click(within(idea).getByRole('button', { name: w.add }));
    expect(await screen.findByText(w.added)).toBeInTheDocument();
    expect(within(idea).getByRole('button', { name: w.onList })).toBeDisabled();
    expect(page.store.getList()).toMatchObject({ id: listId, items: [{ name: w.ideas[0][0], state: 'outstanding' }] });
    expect(screen.getByRole('link', { name: w.openList })).toHaveAttribute('href', `#/l/${listId}`);

    await user.click(within(idea).getByRole('button', { name: w.notForUs }));
    expect(await screen.findByText(w.gone)).toBeInTheDocument();
    expect(ideas()[0][0]).toBe(w.next);
    await user.click(await button(w.undo));
    expect(ideas()).toEqual(w.ideas);
    await user.click(within(screen.getAllByRole('article')[0]).getByRole('button', { name: w.notForUs }));
    page.unmount();
    open(new FakeInventoryApi({ basket }));
    await screen.findAllByRole('article');
    expect(ideas()[0][0]).toBe(w.next);
  });

  it('says that there are none this week when there was some of everything', async () => {
    const all = { vegetables, fruit: ['A', 'B', 'C'], legumesNuts: ['D', 'E'], wholegrain: ['F', 'G'], fish: ['H', 'I'] };
    const names = Object.values(all).flat();
    open(new FakeInventoryApi({ basket: new FakeBasket([names, names, names], all) }));
    expect(await screen.findByText(w.ideasNone)).toBeInTheDocument();
    expect(screen.queryByText(w.general)).not.toBeInTheDocument();
  });
});

it('is reached from every tab of the inventory, and leads back there', async () => {
  const user = userEvent.setup();
  localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
  window.history.replaceState(null, '', '/#/inventory/stock');
  render(<App store={new MemoryListStore()} inventoryApi={() => new FakeInventoryApi({ basket: months() })} />);
  expect(await screen.findByRole('link', { name: 'Our basket' })).toHaveAttribute('href', '#/inventory/basket');
  window.location.hash = '#/inventory/basket';
  expect(await screen.findByRole('heading', { level: 1, name: 'Our basket' })).toBeInTheDocument();
  expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Back to inventory' }));
  expect(await screen.findByRole('tab', { name: 'Put away' })).toBeInTheDocument();
});

it('does not take back what a member sorted when an answer from before comes later', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const basket = new FakeBasket([['Tofu', 'X1']]);
    const api = new FakeInventoryApi({ basket, capabilities: cart });
    localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
    window.history.replaceState(null, '', '/#/inventory/basket');
    render(<App store={new MemoryListStore()} inventoryApi={() => api} />);
    await screen.findByRole('button', { name: 'Tofu' });
    let answer = (): void => {};
    const before = basket.read(4);
    vi.spyOn(api, 'getBasket').mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => (answer = resolve));
      return { ok: true, value: before };
    });
    await vi.advanceTimersByTimeAsync(2_000);
    await user.click(screen.getByRole('button', { name: 'Tofu' }));
    await user.click(await screen.findByRole('button', { name: 'Meat' }));
    await screen.findByText('“Tofu” is now under “Meat”.');
    answer();
    await vi.advanceTimersByTimeAsync(100);
    expect(within(screen.getByRole('list', { name: 'Meat' })).getByRole('button', { name: 'Tofu' })).toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});
