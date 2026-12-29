// What the user says about a match is remembered for the household (PLAN.md D28, CM-120): what is sent when the sheet of
// a photo is confirmed, and what is not. In the whole app with a fake InventoryService, in every language.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import type { MatchAnswer, RecognizedItem } from '../inventory/client';
import { inventorySettingsKey } from '../inventory/settings';
import { MemoryListStore } from '../store/MemoryListStore';
import type { Item } from '../store/types';
import { FakeInventoryApi, recognized, type Answers } from '../test/fakeInventory';
import { preparePhoto } from './preparePhoto';

vi.mock('./preparePhoto', () => ({ preparePhoto: vi.fn() }));

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const breadCode = '4006381333931';

let seq = 0;
function item(name: string, extra: Partial<Item> = {}): Item {
  seq += 1;
  return { id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`, name, state: 'outstanding', updatedAt: '2026-12-29T00:00:00.000Z', ...extra };
}

const same = (candidate: string, product: string): MatchAnswer => ({ candidate, product, same: true });
const other = (candidate: string, product: string): MatchAnswer => ({ candidate, product, same: false });

const words = {
  en: {
    open: 'Scan a receipt or cart',
    shelf: 'Find on the shelf',
    camera: 'Photo from the camera',
    device: 'Photo from this device',
    title: 'Is this right?',
    question: (seen: string, name: string) => `Is “${seen}” your “${name}”?`,
    remembered: 'Your answer is remembered for the household.',
    yes: 'Yes',
    no: 'No',
    edit: 'Edit',
    item: 'Item',
    addInstead: 'Add as bought',
    quantity: 'Quantity',
    confirm: /^Confirm/,
    cancel: 'Cancel',
  },
  bg: {
    open: 'Сканирай бон или количка',
    shelf: 'Намери на рафта',
    camera: 'Снимка от камерата',
    device: 'Снимка от това устройство',
    title: 'Така ли е?',
    question: (seen: string, name: string) => `Дали „${seen}“ е „${name}“ от списъка?`,
    remembered: 'Отговорът ще се помни за цялото домакинство.',
    yes: 'Да',
    no: 'Не',
    edit: 'Редактирай',
    item: 'Продукт',
    addInstead: 'Добави като купен',
    quantity: 'Количество',
    confirm: /^Потвърди/,
    cancel: 'Отказ',
  },
  es: {
    open: 'Escanear ticket o carrito',
    shelf: 'Buscar en el estante',
    camera: 'Foto de la cámara',
    device: 'Foto de este dispositivo',
    title: '¿Es correcto?',
    question: (seen: string, name: string) => `¿«${seen}» corresponde a «${name}» de la lista?`,
    remembered: 'Tu respuesta se recordará para todo el hogar.',
    yes: 'Sí',
    no: 'No',
    edit: 'Editar',
    item: 'Producto',
    addInstead: 'Añadir como comprado',
    quantity: 'Cantidad',
    confirm: /^Confirmar/,
    cancel: 'Cancelar',
  },
} as const;

// Loaded on first use by the app; here already, so that no test waits for it on a busy machine.
beforeAll(async () => {
  await Promise.all([import('./PhotoTask'), loadLanguage('bg'), loadLanguage('es')]);
});

beforeEach(() => {
  vi.mocked(preparePhoto).mockReset().mockResolvedValue(new Blob(['small'], { type: 'image/jpeg' }));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe.each(['en', 'bg', 'es'] as const)('in %s', (language) => {
  const w = words[language];
  const pampers = recognized('Pampers гащи');
  const zewa = recognized('Zewa Deluxe');

  function openApp(items: readonly Item[], api: FakeInventoryApi) {
    localStorage.setItem(languageKey, language);
    localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
    window.history.replaceState(null, '', `/#/l/${listId}`);
    const store = new MemoryListStore({ lists: [{ id: listId, items }] });
    render(<App store={store} inventoryApi={() => api} />);
    const states = () => (store.getList()?.items ?? []).map((x) => `${x.name} ${x.state}`);
    return { api, store, states, user: userEvent.setup() };
  }

  /** The sheet of a photo that shows these products, on a list with these items. */
  async function openSheet(names: readonly (string | Item)[], answers: Answers, ...inPhoto: RecognizedItem[]) {
    const api = new FakeInventoryApi({ capabilities: { recognition: true }, inPhoto });
    api.answers = answers;
    const opened = openApp(names.map((x) => (typeof x === 'string' ? item(x) : x)), api);
    const { user } = opened;
    await user.click(await screen.findByRole('button', { name: w.open }));
    await user.upload(await screen.findByLabelText(w.device), new File(['photo'], 'photo.jpg', { type: 'image/jpeg' }));
    const sheet = await screen.findByRole('dialog', { name: w.title });
    const question = (seen: string, name: string) => within(sheet).getByRole('group', { name: w.question(seen, name) });
    return {
      ...opened,
      sheet,
      question,
      reply: (seen: string, name: string, answer: 'yes' | 'no') => user.click(within(question(seen, name)).getByRole('button', { name: w[answer] })),
      /** Taps the name of a line and picks another entry of the list there. */
      move: async (from: string, to: string) => {
        await user.click(within(sheet).getByRole('button', { name: `${w.edit} ${from}` }));
        await user.selectOptions(within(sheet).getByRole('combobox', { name: w.item }), to);
        await user.click(within(sheet).getByRole('button', { name: `${w.edit} ${to === w.addInstead ? inPhoto[0].name : to}` }));
      },
      confirm: async () => {
        await user.click(within(sheet).getByRole('button', { name: w.confirm }));
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      },
    };
  }

  it('says at a question that the answer is remembered', async () => {
    const { sheet, question, reply } = await openSheet(['памперси', 'тоалетна хартия'], { памперси: ['unsure', 0], 'тоалетна хартия': ['unsure', 1] }, pampers, zewa);
    expect(within(sheet).getAllByText(w.remembered)).toHaveLength(1);
    expect(question('Pampers гащи', 'памперси')).toHaveAccessibleDescription(expect.stringContaining(w.remembered));
    await reply('Pampers гащи', 'памперси', 'yes');
    expect(question('Zewa Deluxe', 'тоалетна хартия')).toHaveAccessibleDescription(expect.stringContaining(w.remembered));
    await reply('Zewa Deluxe', 'тоалетна хартия', 'no');
    expect(within(sheet).queryByText(w.remembered)).not.toBeInTheDocument();
  });

  it('sends a yes, once the sheet is confirmed', async () => {
    const { api, states, reply, confirm } = await openSheet(['памперси'], { памперси: ['unsure', 0] }, pampers);
    await reply('Pampers гащи', 'памперси', 'yes');
    expect(api.remembered).toEqual([]);
    await confirm();
    expect(api.remembered).toEqual([[same('памперси', 'Pampers гащи')]]);
    expect(states()).toEqual(['памперси done']);
  });

  it('sends a no', async () => {
    const { api, states, reply, confirm } = await openSheet(['памперси'], { памперси: ['unsure', 0] }, pampers);
    await reply('Pampers гащи', 'памперси', 'no');
    await confirm();
    expect(api.remembered).toEqual([[other('памперси', 'Pampers гащи')]]);
    expect(states()).toEqual(['памперси outstanding', 'Pampers гащи done']);
  });

  it('sends the answers to several questions about one product, and nothing for the one without', async () => {
    const asked = { памперси: ['unsure', 0], пелени: ['unsure', 0], гащи: ['unsure', 0] } as const;
    const { api, reply, confirm } = await openSheet(['памперси', 'пелени', 'гащи'], asked, pampers);
    await reply('Pampers гащи', 'памперси', 'no'); // its line goes: the product may still be one of the others
    await reply('Pampers гащи', 'пелени', 'yes');
    await confirm();
    expect(api.remembered).toEqual([[other('памперси', 'Pampers гащи'), same('пелени', 'Pampers гащи')]]);
  });

  it('sends a changed match: the new entry is the same, the earlier one is not', async () => {
    const { api, states, move, confirm } = await openSheet(['памперси', 'мокри кърпи'], { памперси: ['yes', 0] }, pampers);
    await move('памперси', 'мокри кърпи');
    await confirm();
    expect(api.remembered).toEqual([[other('памперси', 'Pampers гащи'), same('мокри кърпи', 'Pampers гащи')]]);
    expect(states()).toEqual(['памперси outstanding', 'мокри кърпи done']);
  });

  it('sends only what holds in the end when a yes is changed again', async () => {
    const { api, reply, move, confirm } = await openSheet(['памперси', 'мокри кърпи'], { памперси: ['unsure', 0] }, pampers);
    await reply('Pampers гащи', 'памперси', 'yes');
    await move('памперси', 'мокри кърпи');
    await confirm();
    expect(api.remembered).toEqual([[other('памперси', 'Pampers гащи'), same('мокри кърпи', 'Pampers гащи')]]);
  });

  it('sends one half where there is no other entry', async () => {
    const out = await openSheet(['памперси'], { памперси: ['yes', 0] }, pampers);
    await out.move('памперси', w.addInstead);
    await out.confirm();
    expect(out.api.remembered).toEqual([[other('памперси', 'Pampers гащи')]]);
  });

  it('sends the entry that a product to add is moved to', async () => {
    const { api, move, confirm } = await openSheet(['памперси'], {}, pampers);
    await move('Pampers гащи', 'памперси');
    await confirm();
    expect(api.remembered).toEqual([[same('памперси', 'Pampers гащи')]]);
  });

  it('sends one answer for each product of a line, with its own name', async () => {
    // The barcode makes one line of the first two, and the answer brings the third.
    const bread = item('хляб', { barcode: breadCode });
    const { api, move, confirm } = await openSheet(
      [bread, 'питка'],
      { хляб: ['yes', 2] },
      recognized('Ръжен', { barcode: breadCode }),
      recognized(' Ръжен хляб ', { barcode: breadCode }),
      recognized('Симид'),
    );
    await move('хляб', 'питка');
    await confirm();
    const seen = ['Ръжен', 'Ръжен хляб', 'Симид'];
    expect(api.remembered).toEqual([[...seen.map((x) => other('хляб', x)), ...seen.map((x) => same('питка', x))]]);
  });

  it('says of two entries that change places what each is now', async () => {
    const { api, sheet, user, confirm } = await openSheet(['памперси', 'пелени'], { памперси: ['yes', 0], пелени: ['yes', 0] }, pampers);
    for (const name of ['памперси', 'пелени']) {
      await user.click(within(sheet).getByRole('button', { name: `${w.edit} ${name}` }));
    }
    const [first, second] = within(sheet).getAllByRole('combobox', { name: w.item });
    await user.selectOptions(first, 'пелени');
    await user.selectOptions(second, 'памперси');
    await confirm();
    expect(api.remembered[0]).toHaveLength(2);
    expect(api.remembered[0]).toEqual(expect.arrayContaining([same('памперси', 'Pampers гащи'), same('пелени', 'Pampers гащи')]));
  });

  it('sends nothing for lines that were left alone, unticked, given another amount or moved back', async () => {
    const { api, sheet, user, move, confirm } = await openSheet(
      ['памперси', 'тоалетна хартия', 'хляб', 'сапун'],
      { памперси: ['yes', 0], 'тоалетна хартия': ['yes', 1], хляб: ['yes', 2], сапун: ['unsure', 3] },
      pampers,
      zewa,
      recognized('Ръжен'),
      recognized('Nivea'),
    );
    await user.click(within(sheet).getByRole('checkbox', { name: 'памперси' }));
    await move('тоалетна хартия', 'сапун');
    await move('сапун', 'тоалетна хартия');
    await user.click(within(sheet).getByRole('button', { name: `${w.edit} хляб` }));
    await user.type(within(sheet).getByLabelText(w.quantity), '2');
    await confirm();
    expect(api.calls).not.toContain('rememberAnswers');
  });

  it('sends nothing about an entry that has the name of the product', async () => {
    const { api, move, confirm } = await openSheet(['мляко', 'сметана'], { мляко: ['yes', 0] }, recognized('Мляко'));
    await move('мляко', 'сметана');
    await confirm();
    expect(api.remembered).toEqual([[same('сметана', 'Мляко')]]);
  });

  it('sends nothing when the sheet is closed without confirming', async () => {
    const { api, sheet, user, reply } = await openSheet(['памперси'], { памперси: ['unsure', 0] }, pampers);
    await reply('Pampers гащи', 'памперси', 'yes');
    await user.click(within(sheet).getByRole('button', { name: w.cancel }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.calls).not.toContain('rememberAnswers');
  });

  it.each([
    ['there is no connection', 0],
    ['InventoryService does not have the call', 404],
    ['InventoryService refuses it', 400],
  ])('ticks and says nothing when %s', async (_, status) => {
    const { api, states, reply, confirm } = await openSheet(['памперси'], { памперси: ['unsure', 0] }, pampers);
    api.failNext.set('rememberAnswers', { ok: false, status, title: 'In English.' });
    await reply('Pampers гащи', 'памперси', 'yes');
    await confirm();
    expect(api.remembered).toHaveLength(1);
    expect(states()).toEqual(['памперси done']);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/In English/)).not.toBeInTheDocument();
  });

  it('does not wait for the answer', async () => {
    const { api, states, reply, confirm } = await openSheet(['памперси'], { памперси: ['unsure', 0] }, pampers);
    const remember = vi.spyOn(api, 'rememberAnswers').mockReturnValue(new Promise(() => undefined));
    await reply('Pampers гащи', 'памперси', 'yes');
    await confirm();
    expect(remember).toHaveBeenCalledTimes(1);
    expect(states()).toEqual(['памперси done']);
  });

  it('goes by a barcode before an answer that was remembered', async () => {
    const { api, states, sheet, confirm } = await openSheet(
      ['питка', item('хляб', { barcode: breadCode })],
      { питка: ['yes', 0] },
      recognized('Ръжен', { barcode: breadCode }),
    );
    expect(within(sheet).getAllByRole('checkbox').map((x) => x.getAttribute('aria-label'))).toEqual(['хляб']);
    await confirm();
    expect(states()).toEqual(['питка outstanding', 'хляб done']);
    expect(api.calls).not.toContain('rememberAnswers');
  });

  it('sends nothing for a photo of a shelf', async () => {
    const api = new FakeInventoryApi({ capabilities: { recognition: true, modes: ['shelf'] } });
    api.onShelf = { хляб: { answer: 'unsure', seen: 'Ръжен', boxes: [{ x1: 0.1, y1: 0.2, x2: 0.3, y2: 0.4 }] } };
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:photo'); // jsdom has none
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    const { states, user } = openApp([item('хляб'), item('сол')], api);
    await user.click(await screen.findByRole('button', { name: w.shelf }));
    await user.upload(await screen.findByLabelText(w.camera), new File(['photo'], 'photo.jpg', { type: 'image/jpeg' }));
    await user.click(await within(await screen.findByRole('dialog')).findByRole('checkbox', { name: 'хляб' }));
    await waitFor(() => expect(states()).toEqual(['хляб done', 'сол outstanding']));
    expect(api.recognitions).toHaveLength(1);
    expect(api.calls).not.toContain('rememberAnswers');
  });
});
