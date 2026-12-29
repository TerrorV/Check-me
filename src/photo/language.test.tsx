// Photo recognition in Bulgarian and Spanish (CM-077), and the language that goes along with a photo (CM-118).
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { inventorySettingsKey } from '../inventory/settings';
import { MemoryListStore } from '../store/MemoryListStore';
import type { Item } from '../store/types';
import { FakeInventoryApi, recognized } from '../test/fakeInventory';
import { preparePhoto } from './preparePhoto';

vi.mock('./preparePhoto', () => ({ preparePhoto: vi.fn() }));

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const code = '4006381333931';

const item = (id: number, name: string, extra: Partial<Item> = {}): Item => ({
  id: `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`,
  name,
  state: 'outstanding',
  updatedAt: '2026-12-22T00:00:00.000Z',
  ...extra,
});

const words = {
  bg: {
    open: 'Сканирай бон или количка',
    modes: ['Продукт', 'Касов бон', 'Количка'],
    hint: 'Целият касов бон, изгладен и достатъчно ясен за четене.',
    buttons: ['Направи снимка', 'Избери снимка', 'Затвори'],
    device: 'Снимка от това устройство',
    title: 'Така ли е?',
    tick: 'За отмятане',
    add: 'За добавяне като купени',
    ask: 'За уточняване',
    question: 'Дали „Pampers гащи“ е „памперси“ от списъка?',
    yes: 'Да',
    no: 'Не',
    milk: 'мляко · 1,5 л',
    notes: `Баркод: ${code} Не е сигурно, че е този продукт.`,
    done: 'сол',
    alreadyDone: 'Вече е сред отметнатите. Отметни го тук само ако е купен отново.',
    edit: 'Редактирай ',
    change: 'Промени ',
    item: 'Продукт',
    addInstead: 'Добави като купен',
    name: 'Име',
    nameMissing: 'Въведи име.',
    twice: 'Тук „мляко“ се отмята два пъти.',
    quantity: 'Количество',
    confirm: (count: number) => `Потвърди (${count})`,
    tryAgain: 'Опитай пак',
    nothing: 'На снимката няма разпознати продукти. Опитай с друга, по-отблизо и на по-силна светлина.',
    notPhoto: 'Този файл не може да се отвори като снимка. Избери снимка във формат JPEG, PNG или WebP.',
    failures: {
      0: /^Няма връзка с InventoryService\./,
      400: 'Не се получи: InventoryService върна грешка 400.',
      401: 'InventoryService не приема API ключа. Провери настройките.',
      413: 'Снимката е твърде голяма за сървъра, въпреки че беше намалена. Който поддържа сървъра, може да увеличи допустимия размер.',
      415: 'Сървърът не може да прочете тази снимка. Опитай с друга.',
      429: 'Твърде много снимки за кратко време. Изчакай минута и опитай пак.',
      501: 'Разпознаването на снимки е изключено на сървъра.',
      502: 'Разпознаването не даде използваем отговор. Опитай пак или направи по-ясна снимка.',
      504: 'Разпознаването отне твърде много време. Опитай пак или снимай по-малко неща наведнъж.',
    },
  },
  es: {
    open: 'Escanear ticket o carrito',
    modes: ['Producto', 'Ticket', 'Carrito'],
    hint: 'El ticket entero, liso y lo bastante nítido para leerlo.',
    buttons: ['Hacer una foto', 'Elegir una foto', 'Cerrar'],
    device: 'Foto de este dispositivo',
    title: '¿Es correcto?',
    tick: 'Para tachar',
    add: 'Para añadir como comprados',
    ask: 'Para aclarar',
    question: '¿«Pampers гащи» corresponde a «памперси» de la lista?',
    yes: 'Sí',
    no: 'No',
    milk: 'мляко · 1,5 l',
    notes: `Código de barras: ${code} No es seguro que sea este producto.`,
    done: 'сол',
    alreadyDone: 'Ya está entre los tachados. Márcalo aquí solo si lo has comprado otra vez.',
    edit: 'Editar ',
    change: 'Cambiar ',
    item: 'Producto',
    addInstead: 'Añadir como comprado',
    name: 'Nombre',
    nameMissing: 'Escribe un nombre.',
    twice: 'Aquí «мляко» está marcado dos veces.',
    quantity: 'Cantidad',
    confirm: (count: number) => `Confirmar (${count})`,
    tryAgain: 'Reintentar',
    nothing: 'No se ha encontrado ningún producto en esta foto. Prueba con otra, más de cerca y con más luz.',
    notPhoto: 'Este archivo no se puede leer como foto. Elige una imagen JPEG, PNG o WebP.',
    failures: {
      0: /^No se ha podido conectar con InventoryService\./,
      400: 'No ha funcionado: InventoryService ha respondido con el error 400.',
      401: 'InventoryService no acepta la clave API. Revisa los ajustes.',
      413: 'La foto es demasiado grande para el servidor, aunque se ha reducido. Quien administra el servidor puede aumentar el tamaño permitido.',
      415: 'El servidor no puede leer esta foto. Prueba con otra.',
      429: 'Demasiadas fotos en poco tiempo. Espera un minuto y vuelve a intentarlo.',
      501: 'El reconocimiento de fotos está desactivado en el servidor.',
      502: 'El reconocimiento no ha dado una respuesta útil. Vuelve a intentarlo o haz una foto más nítida.',
      504: 'El reconocimiento ha tardado demasiado. Vuelve a intentarlo o haz una foto con menos cosas.',
    },
  },
} as const;

beforeAll(async () => {
  await Promise.all([import('./PhotoTask'), loadLanguage('bg'), loadLanguage('es')]);
});

beforeEach(() => {
  vi.mocked(preparePhoto).mockReset().mockResolvedValue(new Blob(['small'], { type: 'image/jpeg' }));
});

describe.each(['bg', 'es'] as const)('in %s', (language) => {
  const w = words[language];

  async function open(items: Item[], api: FakeInventoryApi) {
    localStorage.setItem(languageKey, language);
    localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
    window.history.replaceState(null, '', `/#/l/${listId}`);
    const store = new MemoryListStore({ lists: [{ id: listId, items }] });
    render(<App store={store} inventoryApi={() => api} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: w.open }));
    await screen.findByLabelText(w.device);
    const choose = () => user.upload(screen.getByLabelText(w.device), new File(['photo'], 'photo.jpg', { type: 'image/jpeg' }));
    return { store, user, choose };
  }

  const seeing = (...inPhoto: Parameters<typeof recognized>[]) =>
    new FakeInventoryApi({ capabilities: { recognition: true }, inPhoto: inPhoto.map((x) => recognized(...x)) });

  it('goes from the photo to the confirmed list', async () => {
    const api = seeing(['мляко', { quantity: 1.5, unit: 'l' }], ['кафе', { barcode: code, confidence: 0.3 }], ['сол']);
    const { store, user, choose } = await open([item(1, 'мляко'), item(2, 'сол', { state: 'done' })], api);
    for (const name of [...w.modes, ...w.buttons]) {
      expect(screen.getByRole('button', { name })).toBeInTheDocument();
    }
    await user.click(screen.getByRole('button', { name: w.modes[1] }));
    expect(screen.getByText(w.hint)).toBeInTheDocument();
    await choose();

    const sheet = await screen.findByRole('dialog', { name: w.title });
    expect(within(within(sheet).getByRole('list', { name: w.tick })).getByRole('checkbox', { name: w.milk })).toBeChecked();
    const added = within(sheet).getByRole('list', { name: w.add });
    expect(within(added).getByRole('checkbox', { name: 'кафе' })).toHaveAccessibleDescription(w.notes);
    expect(within(added).getByRole('checkbox', { name: w.done })).toHaveAccessibleDescription(w.alreadyDone);

    await user.click(within(added).getByRole('checkbox', { name: 'кафе' }));
    await user.click(within(sheet).getByRole('button', { name: `${w.edit}кафе` }));
    const form = within(sheet).getByRole('group', { name: `${w.change}кафе` });
    await user.type(within(form).getByLabelText(w.quantity), '0,25');
    await user.click(within(sheet).getByRole('button', { name: w.confirm(2) }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(store.getList()?.items.map(({ name, state, quantity }) => [name, state, quantity])).toEqual([
      ['мляко', 'done', 1.5],
      ['сол', 'done', undefined],
      ['кафе', 'done', 0.25],
    ]);
  });

  it.each(['yes', 'no'] as const)('asks whether a product is the item, and takes a %s', async (reply) => {
    const api = seeing(['Pampers гащи']);
    api.answers = { памперси: ['unsure', 0] };
    const { user, choose } = await open([item(1, 'памперси')], api);
    await choose();
    const sheet = await screen.findByRole('dialog', { name: w.title });
    const question = within(within(sheet).getByRole('list', { name: w.ask })).getByRole('group', { name: w.question });
    await user.click(within(question).getByRole('button', { name: w[reply] }));
    expect(within(sheet).queryByRole('list', { name: w.ask })).not.toBeInTheDocument();
    const [list, name] = reply === 'yes' ? [w.tick, 'памперси'] : [w.add, 'Pampers гащи'];
    expect(within(within(sheet).getByRole('list', { name: list })).getByRole('checkbox', { name })).toBeChecked();
  });

  it('points out a missing name and an item that is ticked twice', async () => {
    const { user, choose } = await open([item(1, 'мляко')], seeing(['мляко'], ['кафе']));
    await choose();
    const sheet = await screen.findByRole('dialog', { name: w.title });
    await user.click(within(sheet).getByRole('button', { name: `${w.edit}кафе` }));
    const form = within(sheet).getByRole('group', { name: `${w.change}кафе` });
    expect(within(form).getByRole('option', { name: w.addInstead })).toBeInTheDocument();
    await user.clear(within(form).getByLabelText(w.name));
    await user.click(within(sheet).getByRole('button', { name: w.confirm(2) }));
    expect(await within(sheet).findByText(w.nameMissing)).toBeInTheDocument();
    await user.selectOptions(within(sheet).getByRole('combobox', { name: w.item }), 'мляко');
    await user.click(within(sheet).getByRole('button', { name: w.confirm(2) }));
    expect(await within(sheet).findByText(w.twice)).toBeInTheDocument();
  });

  it('says when there is nothing in the photo, or the file is none', async () => {
    const { choose } = await open([], seeing());
    await choose();
    expect(await screen.findByText(w.nothing)).toBeInTheDocument();
    vi.mocked(preparePhoto).mockResolvedValue(null);
    await choose();
    expect(await screen.findByText(w.notPhoto)).toBeInTheDocument();
  });

  it.each([0, 400, 401, 413, 415, 429, 501, 502, 504] as const)('words the failure %i', async (status) => {
    const api = seeing(['мляко']);
    api.failNext.set('recognize', { ok: false, status, title: 'In English.' });
    const { choose } = await open([], api);
    await choose();
    expect(await screen.findByText(w.failures[status])).toBeInTheDocument();
    expect(screen.queryAllByRole('button', { name: w.tryAgain })).toHaveLength([0, 429, 502, 504].includes(status) ? 1 : 0);
  });
});

// Loose goods, which have no name to read on them, are then named in the household's language (CM-118).
it.each([
  ['en', 'Scan a receipt or cart', 'Photo from this device'],
  ['bg', words.bg.open, words.bg.device],
  ['es', words.es.open, words.es.device],
] as const)('sends the language of the app with a photo: %s', async (language, open, device) => {
  localStorage.setItem(languageKey, language);
  localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
  window.history.replaceState(null, '', `/#/l/${listId}`);
  const api = new FakeInventoryApi({ capabilities: { recognition: true }, inPhoto: [recognized('Milk')] });
  render(<App store={new MemoryListStore({ lists: [{ id: listId, items: [] }] })} inventoryApi={() => api} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: open }));
  await user.upload(await screen.findByLabelText(device), new File(['photo'], 'photo.jpg', { type: 'image/jpeg' }));
  await waitFor(() => expect(api.recognitions.map((x) => x.language)).toEqual([language]));
});
