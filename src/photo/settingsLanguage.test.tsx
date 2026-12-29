// The settings of photo recognition in Bulgarian and Spanish (CM-087). The codes are in failures.test.ts.
import { beforeAll, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import { languageKey } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { inventorySettingsKey } from '../inventory/settings';
import { MemoryListStore } from '../store/MemoryListStore';
import { FakeInventoryApi } from '../test/fakeInventory';
import { adminKey, engine, FakeRecognitionService } from '../test/fakeRecognition';

const words = {
  bg: {
    open: 'Настройки за разпознаване',
    title: 'Разпознаване на снимки',
    adminKey: 'Администраторски ключ',
    refused: 'Този администраторски ключ не се приема. Въведи правилния.',
    next: 'Продължи',
    about: ['Плаща собственикът на API ключа', 'Първо задай лимит за разходи', 'Всяка снимка отива при този доставчик', 'Трябва да е API ключ.', 'Снимката се изпраща на сървъра'],
    none: 'Още няма ключ.',
    enter: 'Въведи ключ',
    field: 'Нов API ключ',
    wrong: /^API ключът е една дума без интервали/,
    save: 'Запази ключа',
    saved: 'Ключът е запазен. Провери дали работи.',
    set: /^Ключ, завършващ на WXYZ, въведен на 23\.12\.2026 г\., .*\.$/,
    test: 'Провери',
    works: 'Работи: claude отговори.',
    keyRefused: 'Доставчикът не приема този ключ. Провери дали е копиран целият и дали още съществува.',
    remove: 'Премахни ключа',
    ask: 'Да се премахне ли ключът на claude?',
    removed: 'Ключът е премахнат.',
    cart: 'Количка',
    off: 'Изключено',
    photos: 'Снимки',
    photosWrong: 'Въведи цяло число, 0 или повече.',
    cost: 'Приблизителен разход',
    saveChoices: 'Запази избора',
    choicesSaved: 'Запазено. Важи от следващата снимка.',
    usage: 'Този месец (декември 2026 г.)',
    used: /1234 снимкиПриблизителен разход: 0,3125\sUSDТова е приблизителна оценка, а не сметка\..*Разходът за 2 снимки не е известен/,
    limit: 'Месечният лимит е достигнат.',
  },
  es: {
    open: 'Ajustes del reconocimiento',
    title: 'Reconocimiento de fotos',
    adminKey: 'Clave de administrador',
    refused: 'Esta clave de administrador no es válida. Escribe la correcta.',
    next: 'Continuar',
    about: ['Paga el titular de la clave API', 'Fija antes un límite de gasto', 'Cada foto se envía a ese proveedor', 'Tiene que ser una clave API.', 'La foto se envía al servidor'],
    none: 'Todavía no hay clave.',
    enter: 'Introducir clave',
    field: 'Nueva clave API',
    wrong: /^Una clave API es una sola palabra sin espacios/,
    save: 'Guardar clave',
    saved: 'Clave guardada. Pruébala para ver si funciona.',
    set: /^Clave terminada en WXYZ, introducida el 23 dic 2026, .*\.$/,
    test: 'Probar',
    works: 'Funciona: claude ha respondido.',
    keyRefused: 'El proveedor no acepta esta clave. Comprueba que la has copiado entera y que todavía existe.',
    remove: 'Quitar clave',
    ask: '¿Quitar la clave de claude?',
    removed: 'Clave quitada.',
    cart: 'Carrito',
    off: 'Desactivado',
    photos: 'Fotos',
    photosWrong: 'Escribe un número entero, 0 o más.',
    cost: 'Coste estimado',
    saveChoices: 'Guardar selección',
    choicesSaved: 'Guardado. Se aplica a partir de la próxima foto.',
    usage: 'Este mes (diciembre de 2026)',
    used: /1234 fotosCoste estimado: 0,3125\sUSDEs una estimación, no una factura\..*El coste de 2 fotos no se conoce/,
    limit: 'Se ha alcanzado el límite mensual.',
  },
} as const;

beforeAll(async () => {
  await Promise.all([import('../inventory/InventorySection'), import('./RecognitionSettingsScreen'), loadLanguage('bg'), loadLanguage('es')]);
});

it.each(['bg', 'es'] as const)('goes from the admin key to a working engine, limits and usage in %s', async (language) => {
  const w = words[language];
  localStorage.setItem(languageKey, language);
  localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
  window.history.replaceState(null, '', '/#/inventory/settings');
  const service = new FakeRecognitionService({ engines: [engine('claude')] }, { photos: 1234, estimatedCost: 0.3125, photosWithoutCost: 2 });
  render(<App store={new MemoryListStore()} inventoryApi={() => new FakeInventoryApi({ recognition: service })} />);
  const user = userEvent.setup();
  const press = async (name: string) => user.click(await screen.findByRole('button', { name }));

  await press(w.open);
  expect(await screen.findByRole('heading', { name: w.title })).toBeInTheDocument();
  await user.type(await screen.findByLabelText(w.adminKey), 'wrong');
  await press(w.next);
  expect(await screen.findByText(w.refused)).toBeInTheDocument();
  await user.clear(screen.getByLabelText(w.adminKey));
  await user.type(screen.getByLabelText(w.adminKey), adminKey);
  await press(w.next);

  expect(await screen.findByText(w.none)).toBeInTheDocument();
  expect(screen.getAllByRole('listitem').map((x) => x.textContent)).toEqual(w.about.map((text) => expect.stringContaining(text)));
  await press(w.enter);
  await user.type(screen.getByLabelText(w.field), 'две думи');
  await press(w.save);
  expect(screen.getByText(w.wrong)).toBeInTheDocument();
  await user.clear(screen.getByLabelText(w.field));
  await user.type(screen.getByLabelText(w.field), 'sk-test-0123456789-WXYZ');
  await press(w.save);
  expect(await screen.findByText(w.set)).toBeInTheDocument();
  expect(screen.getByText(w.saved)).toBeInTheDocument();
  await press(w.test);
  expect(await screen.findByText(w.works)).toBeInTheDocument();
  service.testResult = { ok: false, code: 'key_refused' };
  await press(w.test);
  expect(await screen.findByText(w.keyRefused)).toBeInTheDocument();

  await user.selectOptions(screen.getByRole('combobox', { name: w.cart }), w.off);
  await user.type(screen.getByLabelText(w.photos), '1,5');
  await press(w.saveChoices);
  expect(screen.getByText(w.photosWrong)).toBeInTheDocument();
  await user.clear(screen.getByLabelText(w.photos));
  await user.type(screen.getByLabelText(w.photos), '1000');
  await user.type(screen.getByLabelText(w.cost), '2,5');
  await press(w.saveChoices);
  expect(await screen.findByText(w.choicesSaved)).toBeInTheDocument();
  expect(service.saved).toMatchObject([{ modes: { cart: null }, monthlyPhotoLimit: 1000, monthlyCostLimit: 2.5 }]);
  const usage = screen.getByRole('region', { name: w.usage });
  expect(usage).toHaveTextContent(w.used);
  expect(usage).toHaveTextContent(w.limit);

  await press(w.remove);
  const dialog = screen.getByRole('alertdialog', { name: w.ask });
  await user.click(within(dialog).getByRole('button', { name: w.remove }));
  expect(await screen.findByText(w.removed)).toBeInTheDocument();
  expect(screen.getByText(w.none)).toBeInTheDocument();
});
