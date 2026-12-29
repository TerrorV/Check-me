// The language of the app (CM-076): which one a start uses, switching, and the screens in Bulgarian and Spanish.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { MemoryListStore } from '../store/MemoryListStore';
import type { Item } from '../store/types';
import { languageKey, startLanguage, type Language } from './languages';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const milkCode = '4006381333931';

let seq = 0;
function item(name: string, extra: Partial<Item> = {}): Item {
  seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    name,
    state: 'outstanding',
    updatedAt: '2026-12-22T00:00:00.000Z',
    ...extra,
  };
}

function renderApp(items: Item[] = [], language?: Language) {
  if (language !== undefined) {
    localStorage.setItem(languageKey, language);
  }
  window.history.replaceState(null, '', `/#/l/${listId}`);
  const store = new MemoryListStore({ lists: [{ id: listId, items }] });
  render(<App store={store} />);
  return { store, user: userEvent.setup() };
}

const button = (name: string) => screen.getByRole('button', { name });
const names = (list: HTMLElement) => within(list).getAllByRole('checkbox').map((x) => x.textContent);

beforeEach(() => {
  document.documentElement.lang = '';
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.doUnmock('./language-bg');
  vi.resetModules();
});

describe('the language of a start', () => {
  it('is the choice on this device, else the browser\'s, else the brand\'s, else English', () => {
    expect(startLanguage(['de-DE', 'pt'], 'fr')).toBe('en');
    expect(startLanguage(['de-DE', 'pt'], 'bg')).toBe('bg');
    expect(startLanguage(['es-MX', 'bg'], 'bg')).toBe('es');
    localStorage.setItem(languageKey, 'en');
    expect(startLanguage(['es-MX', 'bg'], 'bg')).toBe('en');
  });

  it('takes the first of the browser\'s languages that the app has', () => {
    expect(startLanguage(['fr-FR', 'BG-bg', 'en'], 'en')).toBe('bg');
  });

  it('ignores a stored value that is not a language, and storage that cannot be read', () => {
    localStorage.setItem(languageKey, 'constructor');
    expect(startLanguage(['es'], 'en')).toBe('es');
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('no', 'SecurityError');
    });
    expect(startLanguage(['es'], 'en')).toBe('es');
  });

  it('is the browser\'s in the app, and on <html>', async () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['es-AR', 'en']);
    renderApp();
    expect(await screen.findByText('No queda nada por comprar.')).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('es');
    expect(localStorage.getItem(languageKey)).toBeNull();
  });
});

describe('the language menu', () => {
  it('lists the languages by their own names, switches at once and keeps the choice', async () => {
    const { user } = renderApp([item('milk', { quantity: 1.5, unit: 'l' })]);
    expect(await screen.findByRole('checkbox', { name: 'milk 1.5 l' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');

    await user.click(button('Language'));
    const choices = within(screen.getByRole('menu', { name: 'Language' })).getAllByRole('menuitemradio');
    expect(choices.map((x) => [x.textContent, x.lang, x.getAttribute('aria-checked')])).toEqual([
      ['English', 'en', 'true'],
      ['Български', 'bg', 'false'],
      ['Español', 'es', 'false'],
    ]);
    await user.click(choices[1]);

    expect(await screen.findByRole('checkbox', { name: 'milk 1,5 л' })).toBeInTheDocument();
    expect(screen.getByLabelText('Добави/търси')).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('bg');
    expect(localStorage.getItem(languageKey)).toBe('bg');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());

    await user.click(button('Език'));
    await user.click(screen.getByRole('menuitemradio', { name: 'English' }));
    expect(await screen.findByLabelText('Add or search')).toBeInTheDocument();
    expect(localStorage.getItem(languageKey)).toBe('en');
  });

  it('keeps what is being typed, and rewords an error already shown', async () => {
    const { user } = renderApp();
    await user.type(await screen.findByLabelText('Add or search'), 'rice');
    await user.click(button('Amount'));
    await user.type(screen.getByLabelText('Quantity'), '0{Enter}');
    expect(screen.getByText('Use a number above 0.')).toBeInTheDocument();

    await user.click(button('Language'));
    await user.click(screen.getByRole('menuitemradio', { name: 'Español' }));
    expect(await screen.findByText('Escribe un número mayor que 0.')).toBeInTheDocument();
    expect(screen.getByLabelText('Añadir o buscar')).toHaveValue('rice');
  });

  it('stays in the old language and says so when the new one cannot be loaded', async () => {
    vi.resetModules();
    vi.doMock('./language-bg', () => Promise.reject(new Error('offline')));
    const { default: FreshApp } = await import('../App');
    window.history.replaceState(null, '', `/#/l/${listId}`);
    render(<FreshApp store={new MemoryListStore({ lists: [{ id: listId, items: [] }] })} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Language' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Български' }));

    expect(await screen.findByText('The language could not be loaded. Check the connection and try again.')).toBeInTheDocument();
    expect(screen.getByText('Nothing left to get.')).toBeInTheDocument();
    expect(localStorage.getItem(languageKey)).toBeNull();
  });

  it('starts in another language when the chosen one cannot be loaded, and keeps the choice', async () => {
    vi.resetModules();
    vi.doMock('./language-bg', () => Promise.reject(new Error('offline')));
    localStorage.setItem(languageKey, 'bg');
    const { default: FreshApp } = await import('../App');
    window.history.replaceState(null, '', `/#/l/${listId}`);
    render(<FreshApp store={new MemoryListStore({ lists: [{ id: listId, items: [] }] })} />);

    expect(await screen.findByText('Nothing left to get.')).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('en');
    expect(localStorage.getItem(languageKey)).toBe('bg');
  });
});

/** What the tests below look for; the rest of the wording is for a reader to judge. */
const words = {
  bg: {
    places: ['Списъци', 'Наличности'],
    appBar: ['Отвори списък', 'Нов списък', 'Език'],
    empty: 'Няма нищо за купуване.',
    outstanding: 'За купуване',
    done: 'Отметнати',
    doneOne: 'Отметнат (1)',
    doneTwo: 'Отметнати (2)',
    field: 'Добави/търси',
    amount: 'Количество',
    quantity: 'Количество',
    units: ['бр.', 'г', 'кг', 'мл', 'л'],
    flour: 'брашно 1,5 кг',
    pieces: ['ябълка 1 бр.', 'круши 2 бр.'],
    edit: 'Редактирай ',
    editTitle: 'Редактиране на продукт',
    name: 'Име',
    save: 'Запази',
    taken: '„Хляб“ вече е в списъка.',
    decimals: 'Въведи число с най-много 3 знака след запетаята.',
    openTitle: 'Отваряне на списък',
    openField: 'ID или връзка към списък',
    open: 'Отвори',
    invalid: 'Това не е ID или връзка към списък.',
    scan: 'Сканирай',
    scanTitle: 'Сканирай баркод',
    number: 'Баркод',
    insecure: /^Камерата работи само през HTTPS\./,
    wrong: 'Номерът не е верен. Провери за сгрешена цифра.',
    ticked: 'Отметнато: мляко',
    undo: 'Отмени: мляко',
    which: 'Кой продукт е това?',
    fresh: `Този продукт е нов. Баркод ${milkCode}.`,
    undone: `Отмятането на „мляко“ беше отменено. Баркод ${milkCode}.`,
    add: 'Добави като купен',
  },
  es: {
    places: ['Listas', 'Inventario'],
    appBar: ['Abrir lista', 'Lista nueva', 'Idioma'],
    empty: 'No queda nada por comprar.',
    outstanding: 'Por comprar',
    done: 'Tachados',
    doneOne: 'Tachado (1)',
    doneTwo: 'Tachados (2)',
    field: 'Añadir o buscar',
    amount: 'Cantidad',
    quantity: 'Cantidad',
    units: ['uds.', 'g', 'kg', 'ml', 'l'],
    flour: 'брашно 1,5 kg',
    pieces: ['ябълка 1 ud.', 'круши 2 uds.'],
    edit: 'Editar ',
    editTitle: 'Editar producto',
    name: 'Nombre',
    save: 'Guardar',
    taken: '«Хляб» ya está en la lista.',
    decimals: 'Escribe un número con 3 decimales como máximo.',
    openTitle: 'Abrir una lista',
    openField: 'ID o enlace de la lista',
    open: 'Abrir',
    invalid: 'Eso no es el ID ni el enlace de una lista.',
    scan: 'Escanear',
    scanTitle: 'Escanea un código de barras',
    number: 'Código',
    insecure: /^La cámara solo funciona con HTTPS\./,
    wrong: 'Ese número no es correcto. Revisa si te has equivocado en alguna cifra.',
    ticked: 'Tachado: мляко',
    undo: 'Deshacer: мляко',
    which: '¿Qué producto es?',
    fresh: `Este producto es nuevo. Código de barras: ${milkCode}.`,
    undone: `Has vuelto a poner «мляко» en la lista. Código de barras: ${milkCode}.`,
    add: 'Añadir como comprado',
  },
} as const;

// The items' names stay as typed in every language.
describe.each(['bg', 'es'] as const)('in %s', (language) => {
  const w = words[language];

  it('has the places, the app bar, the empty list and the done count in its plural forms', async () => {
    const { user } = renderApp([item('мляко', { state: 'done' }), item('хляб', { state: 'done' })], language);
    expect(await screen.findByText(w.empty)).toBeInTheDocument();
    expect(screen.getAllByRole('link').map((x) => x.textContent)).toEqual(w.places);
    for (const name of w.appBar) {
      expect(button(name)).toBeInTheDocument();
    }
    expect(button(w.doneTwo)).toBeInTheDocument();
    await user.click(within(screen.getByRole('list', { name: w.done })).getByRole('checkbox', { name: 'мляко' }));
    expect(button(w.doneOne)).toBeInTheDocument();
    expect(names(screen.getByRole('list', { name: w.outstanding }))).toEqual(['мляко']);
  });

  it('adds with a comma or a dot and the units in words, and sends the API\'s units', async () => {
    const { store, user } = renderApp(
      [item('ябълка', { quantity: 1, unit: 'pcs' }), item('круши', { quantity: 2, unit: 'pcs' })],
      language,
    );
    const field = await screen.findByLabelText(w.field);
    expect(names(screen.getByRole('list', { name: w.outstanding }))).toEqual(w.pieces);

    for (const [name, typed] of [
      ['брашно', '1,5'],
      ['захар', '1.5'],
    ]) {
      await user.type(field, name);
      await user.click(button(w.amount));
      const units = within(screen.getByRole('group', { name: /^(Мерна единица|Unidad)$/ })).getAllByRole('button');
      expect(units.map((x) => x.textContent)).toEqual(w.units);
      await user.type(screen.getByRole('textbox', { name: w.quantity }), typed);
      await user.click(units[2]);
      await user.type(field, '{Enter}');
      expect(store.getList()?.items.at(-1)).toMatchObject({ name, quantity: 1.5, unit: 'kg' });
      await waitFor(() => expect(screen.queryByRole('textbox', { name: w.quantity })).not.toBeInTheDocument());
    }
    expect(screen.getByRole('checkbox', { name: w.flour })).toBeInTheDocument();
  });

  it('edits an item, with its amount written the language\'s way', async () => {
    const { store, user } = renderApp([item('сирене', { quantity: 0.5, unit: 'kg' }), item('Хляб')], language);
    await user.click(await screen.findByRole('button', { name: `${w.edit}сирене` }));
    const dialog = screen.getByRole('dialog', { name: w.editTitle });
    const quantity = within(dialog).getByLabelText(w.quantity);
    expect(quantity).toHaveValue('0,5');

    await user.clear(within(dialog).getByLabelText(w.name));
    await user.type(within(dialog).getByLabelText(w.name), 'хляб');
    await user.click(within(dialog).getByRole('button', { name: w.save }));
    expect(await within(dialog).findByText(w.taken.replace('Хляб', 'хляб'))).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText(w.name));
    await user.type(within(dialog).getByLabelText(w.name), 'сирене');
    await user.type(quantity, '555{Enter}');
    expect(within(dialog).getByText(w.decimals)).toBeInTheDocument();

    await user.clear(quantity);
    await user.type(quantity, '0,5');
    await user.click(within(dialog).getByRole('button', { name: w.save }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(store.getList()?.items[0]).toMatchObject({ name: 'сирене', quantity: 0.5, unit: 'kg' });
  });

  it('has the open-list dialog', async () => {
    const { user } = renderApp([], language);
    await user.click(await screen.findByRole('button', { name: w.appBar[0] }));
    const dialog = screen.getByRole('dialog', { name: w.openTitle });
    await user.type(within(dialog).getByLabelText(w.openField), 'x');
    await user.click(within(dialog).getByRole('button', { name: w.open }));
    expect(within(dialog).getByText(w.invalid)).toBeInTheDocument();
  });

  it('has the scanner: a tick with undo, a wrong number and a new product', async () => {
    vi.stubGlobal('isSecureContext', false);
    vi.stubGlobal('__FEATURE_RECOGNITION__', false); // with it: src/photo/scanCamera.test.tsx
    try {
      const { store, user } = renderApp([item('мляко', { barcode: milkCode })], language);
      await user.click(await screen.findByRole('button', { name: w.scan }));
      const scanner = screen.getByRole('dialog', { name: w.scanTitle });
      expect(within(scanner).getByRole('alert')).toHaveTextContent(w.insecure);
      const number = within(scanner).getByRole('textbox', { name: w.number });

      await user.type(number, '4006381333932{Enter}');
      expect(screen.getByText(w.wrong)).toBeInTheDocument();
      await user.clear(number);
      await user.type(number, `${milkCode}{Enter}`);
      expect(await screen.findByText(w.ticked)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: w.undo }));
      await waitFor(() => expect(store.getList()?.items[0].state).toBe('outstanding'));

      await user.type(number, `${milkCode}{Enter}`);
      expect(await screen.findByRole('dialog', { name: w.which })).toHaveTextContent(w.undone);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('asks about an unknown barcode and adds it as bought', async () => {
    vi.stubGlobal('isSecureContext', false);
    vi.stubGlobal('__FEATURE_RECOGNITION__', false); // with it: src/photo/scanCamera.test.tsx
    try {
      const { store, user } = renderApp([], language);
      await user.click(await screen.findByRole('button', { name: w.scan }));
      await user.type(screen.getByRole('textbox', { name: w.number }), `${milkCode}{Enter}`);
      const question = await screen.findByRole('dialog', { name: w.which });
      expect(question).toHaveTextContent(w.fresh);
      await user.type(within(question).getByLabelText(w.name), 'кафе');
      await user.type(within(question).getByLabelText(w.quantity), '0,25');
      await user.click(within(question).getByRole('button', { name: w.units[2] }));
      await user.click(within(question).getByRole('button', { name: w.add }));
      await waitFor(() =>
        expect(store.getList()?.items[0]).toMatchObject({ name: 'кафе', state: 'done', quantity: 0.25, unit: 'kg', barcode: milkCode }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
