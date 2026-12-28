// What is missing before the first photo is said and done where the photo button is, one step at a time (CM-111). In the
// whole app with a fake gateway; the photo itself: photo.test.tsx.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import type { Me } from '../account/api';
import { languageKey, type Language } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { button, freshBrowserPerTest, gateway, item, openPage, signInAs, user } from '../test/accountPages';
import { engine, enteredKey, FakeRecognitionService } from '../test/fakeRecognition';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const newKey = 'sk-test-0123456789-WXYZ';
const name = 'Scan a receipt or cart';

freshBrowserPerTest();

// Loaded on first use by the app; here already, so that no test waits for them on a busy machine.
beforeAll(() => Promise.all([import('./PhotoTask'), import('./RecognitionSettingsScreen'), loadLanguage('bg'), loadLanguage('es')]));

const ready = () => new FakeRecognitionService({ engines: [engine('claude', { key: enteredKey('ABCD') })] });
const tapPhoto = async () => user.click(await button(name));
const step = async (text: string | RegExp) => within(await screen.findByRole('dialog', { name })).findByText(text);
const next = async (label = 'Continue') => user.click(await button(label));
const photoDialog = () => screen.findByLabelText('Photo from this device');
const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
const isOnList = (id = listId) => expect(window.location.hash).toBe(`#/l/${id}`);

/** Also the one that is still to be made. */
const everyHouseholdHas = (service: FakeRecognitionService) => vi.spyOn(gateway.recognition, 'get').mockReturnValue(service);

/** Leaves through the sign-in step and comes back as this person, or without having signed in. */
async function throughSignIn(page: ReturnType<typeof openPage>, who: string | null) {
  await user.click(await button('Test sign-in'));
  expect(page.goTo).toHaveBeenCalledTimes(1);
  page.close();
  if (who !== null) {
    gateway.signIn(who);
  }
  window.history.replaceState(null, '', who === null ? '/?signin=cancelled' : '/');
  return openPage();
}

/** `who` is signed in and looks at a list of the household, whose owner is Ana. */
async function openList(who: 'Ana' | 'Boris', service: FakeRecognitionService | null, roles = {}) {
  const home = gateway.household('Home', ['Ana', 'Boris'], roles);
  gateway.list(listId, home, ['milk']);
  if (service !== null) {
    gateway.recognition.set(home, service);
  }
  const page = await signInAs(who);
  act(() => void (window.location.hash = `#/l/${listId}`));
  await item('milk');
  return { page, home };
}

/** A list that was made on this device with nobody signed in. */
async function openOwnList(...items: string[]) {
  const page = openPage('');
  await page.started;
  await waitFor(() => expect(window.location.hash).toMatch(/^#\/l\//));
  const own = window.location.hash.slice('#/l/'.length);
  for (const each of items) {
    await user.type(await screen.findByLabelText('Add or search'), `${each}{Enter}`);
    await item(each);
  }
  return { page, own };
}

describe('nothing is missing', () => {
  it.each(['Ana', 'Boris'] as const)('opens the photo dialog at once for %s', async (who) => {
    await openList(who, ready());
    await tapPhoto();
    expect(await photoDialog()).toBeInTheDocument();
    isOnList();
    await user.click(await button('Close'));
    await noDialog();
  });
});

describe('nobody is signed in', () => {
  it.each([
    ['an empty list', []],
    ['a list with items', ['milk', 'bread']],
  ])('goes from %s to the photo dialog: sign in, make a household, enter the key', async (_, items) => {
    const service = new FakeRecognitionService();
    const { page, own } = await openOwnList(...items);
    await tapPhoto();
    expect(await step(/^Photos are read for a household, so sign in first\./)).toBeInTheDocument();
    await throughSignIn(page, 'Ana');

    // On its own, without the question what to copy.
    expect(await step(/^Photos are read for a household\. Make one/)).toBeInTheDocument();
    expect(await step('This list goes into it.')).toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    await next();
    expect(await step('Enter a name.')).toBeInTheDocument();
    everyHouseholdHas(service);
    await user.type(screen.getByLabelText('Name of the household'), 'Home');
    await next();

    expect(await step(/^One thing is missing: a key for claude/)).toBeInTheDocument();
    isOnList(own);
    expect(gateway.document(own)).toMatchObject({ access: 'members', name: items.length === 0 ? 'Shopping list' : expect.stringContaining('milk') as string });
    await user.type(screen.getByLabelText('New API key'), newKey);
    await next('Save and check');
    expect(await photoDialog()).toBeInTheDocument();
    isOnList(own);
    expect(service.keys).toEqual([{ engine: 'claude', key: newKey }]);
    expect(gateway.keysSent).toEqual([]);
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain(newKey);
    await user.click(await button('Close'));
    await noDialog();
    for (const each of items) {
      expect(await item(each)).toBeInTheDocument();
    }
  });

  it('says so when signing in was cancelled, and does not come back once it is closed', async () => {
    const { page } = await openOwnList('milk');
    await tapPhoto();
    const back = await throughSignIn(page, null);
    expect(await step('Signing in was cancelled.')).toBeInTheDocument();
    await next('Cancel');
    await noDialog();
    expect(await item('milk')).toBeInTheDocument();
    back.close();
    openPage();
    expect(await item('milk')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('puts the list into the household there is, once that is confirmed', async () => {
    gateway.recognition.set(gateway.household('Home', ['Ana']), ready());
    const { page, own } = await openOwnList('milk');
    await tapPhoto();
    await step(/sign in first/);
    await throughSignIn(page, 'Ana');
    expect(await step('Only this device has this list. It goes into Home, and all its members can see and change it.')).toBeInTheDocument();
    expect(gateway.document(own)).toBeUndefined();
    await next();
    expect(await photoDialog()).toBeInTheDocument();
    isOnList(own);
    expect(gateway.document(own)).toMatchObject({ access: 'members' });
    expect(await screen.findByRole('checkbox', { name: 'milk', hidden: true })).toBeInTheDocument();
  });

  it('asks which household it goes into when there are several', async () => {
    const [home, cabin] = [gateway.household('Home', ['Ana']), gateway.household('Cabin', ['Ana'])];
    gateway.recognition.set(cabin, ready());
    const { page, own } = await openOwnList('milk');
    await tapPhoto();
    await step(/sign in first/);
    await throughSignIn(page, 'Ana');
    expect(await step(/Choose the household it goes into/)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Cabin' }));
    await next();
    expect(await photoDialog()).toBeInTheDocument();
    expect(gateway.documentsOf(cabin).map((x) => x.id)).toEqual([own]);
    expect(gateway.documentsOf(home)).toEqual([]);
  });

  it('is told that it did not work, and makes no second household with the next try', async () => {
    const { page } = await openOwnList('milk');
    await tapPhoto();
    await step(/sign in first/);
    await throughSignIn(page, 'Ana');
    await user.type(await screen.findByLabelText('Name of the household'), 'Home');
    everyHouseholdHas(ready());
    gateway.loseAnswerTo = 'POST /parties';
    await next();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await next();
    expect(await photoDialog()).toBeInTheDocument();
    const { parties } = (await (await gateway.fetch(new Request(`${gateway.checkme.baseUrl}/accounts/v1/me`))).json()) as Me;
    expect(parties.map((party) => party.name)).toEqual(['Home']);
  });

  it('says that the server cannot be reached, and goes on when it can', async () => {
    gateway.checkme.online = false;
    const page = openPage('');
    await page.started;
    await tapPhoto();
    expect(await screen.findByText(/cannot be reached/)).toBeInTheDocument();
    gateway.checkme.online = true;
    await next('Try again');
    expect(await button('Test sign-in')).toBeInTheDocument();
  });
});

describe('an owner', () => {
  it('is told when the key is refused, and enters another', async () => {
    const service = new FakeRecognitionService();
    service.testResult = { ok: false, code: 'key_refused' };
    await openList('Ana', service);
    await tapPhoto();
    await step(/^One thing is missing: a key for claude/);
    await next('Save and check');
    expect(await step('Enter the API key.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('New API key'), newKey);
    await next('Save and check');
    expect(await step(/^The provider does not accept this key\./)).toBeInTheDocument();
    service.testResult = { ok: true, code: null };
    await next('Save and check');
    expect(await photoDialog()).toBeInTheDocument();
  });

  it('gets to all settings when the key is fine and something else is wrong', async () => {
    const service = new FakeRecognitionService();
    service.testResult = { ok: false, code: 'model_unavailable' };
    await openList('Ana', service);
    await tapPhoto();
    await user.type(await screen.findByLabelText('New API key'), newKey);
    await next('Save and check');
    expect(await step(/^The provider does not know the chosen model/)).toBeInTheDocument();
    await next('Photo recognition settings');
    expect(await screen.findByRole('combobox', { name: 'Receipt' })).toBeInTheDocument();
    await next();
    expect(await photoDialog()).toBeInTheDocument();
  });

  it('gets to all settings when a limit is reached', async () => {
    const service = new FakeRecognitionService({ engines: [engine('claude', { key: enteredKey('ABCD') })], monthlyPhotoLimit: 0 });
    await openList('Ana', service);
    await tapPhoto();
    expect(await step(/^Photo recognition does not work yet\. Check that/)).toBeInTheDocument();
    await user.clear(await screen.findByLabelText('Photos'));
    await next('Save choices');
    await step('Saved. It counts from the next photo on.');
    await next();
    expect(await photoDialog()).toBeInTheDocument();
  });
});

describe('a member', () => {
  it('is told whom to ask, and goes on once it is set up', async () => {
    const { home } = await openList('Boris', new FakeRecognitionService());
    await tapPhoto();
    expect(await step('Ask Ana.')).toBeInTheDocument();
    expect(screen.queryByLabelText('New API key')).not.toBeInTheDocument();
    gateway.recognition.set(home, ready());
    await next('Try again');
    expect(await photoDialog()).toBeInTheDocument();
  });
});

describe('an installation', () => {
  it('without photo recognition says so to an owner', async () => {
    await openList('Ana', null);
    await tapPhoto();
    expect(await step('This server has no photo recognition.')).toBeInTheDocument();
    await next('Cancel');
    await noDialog();
  });

  it('without an inventory says so to everybody', async () => {
    gateway.hasInventory = false;
    await openList('Boris', null);
    await tapPhoto();
    expect(await step('This server has no photo recognition.')).toBeInTheDocument();
  });

  it('without accounts asks for the address of the inventory, and for the admin key when nothing is set up there', async () => {
    gateway.accounts = 'missing';
    const page = openPage('');
    await page.started;
    let recognition = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const { pathname } = new URL(input instanceof Request ? input.url : String(input));
      return Response.json(pathname.endsWith('/capabilities') ? { productLookup: false, recognition } : []);
    });
    await tapPhoto();
    expect(await step(/^Photos are read by the server that keeps your inventory\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Test sign-in' })).not.toBeInTheDocument();
    expect(await button('Continue')).toBeDisabled();
    await user.type(screen.getByLabelText('InventoryService address'), 'http://inventory.test:5190');
    await user.type(screen.getByLabelText('API key'), 'household-key');
    await next('Save');
    await next();
    expect(await step(/^Photo recognition is not set up here/)).toBeInTheDocument();
    expect(await screen.findByLabelText('Admin key')).toBeInTheDocument();
    recognition = true;
    await next('Try again');
    expect(await photoDialog()).toBeInTheDocument();
  });
});

it('closes when the user goes to another page', async () => {
  await openList('Boris', new FakeRecognitionService());
  await tapPhoto();
  await step('Ask Ana.');
  act(() => void (window.location.hash = '#/lists'));
  await noDialog();
  act(() => void (window.location.hash = `#/l/${listId}`));
  await item('milk');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

interface Words {
  readonly open: string;
  readonly signIn: string;
  readonly household: string;
  readonly along: string;
  readonly name: string;
  readonly next: string;
  readonly key: string;
  readonly field: string;
  readonly save: string;
  readonly device: string;
}

describe.each<[Language, Words]>([
  [
    'bg',
    {
      open: 'Сканирай бон или количка',
      signIn: 'Снимките се разпознават за домакинство, затова първо влез в профила си. След това ще се върнеш в този списък.',
      household:
        'Снимките се разпознават за домакинство. Създай едно: можеш да си единственият му член и да поканиш други по-късно. Ако имаш покана за друго домакинство, отвори нея.',
      along: 'Този списък ще бъде в него.',
      name: 'Име на домакинството',
      next: 'Продължи',
      key: 'Липсва само едно: ключ за claude, услугата, която разпознава снимките.',
      field: 'Нов API ключ',
      save: 'Запази и провери',
      device: 'Снимка от това устройство',
    },
  ],
  [
    'es',
    {
      open: 'Escanear ticket o carrito',
      signIn: 'Las fotos se reconocen para un hogar, así que primero inicia sesión. Después volverás a esta lista.',
      household:
        'Las fotos se reconocen para un hogar. Crea uno: puedes ser su único miembro e invitar a otras personas más tarde. Si alguien te ha invitado al suyo, abre esa invitación.',
      along: 'Esta lista pasará a ese hogar.',
      name: 'Nombre del hogar',
      next: 'Continuar',
      key: 'Solo falta una cosa: una clave para claude, el servicio que reconoce las fotos.',
      field: 'Nueva clave API',
      save: 'Guardar y comprobar',
      device: 'Foto de este dispositivo',
    },
  ],
])('in %s', (language, words) => {
  it('words every step up to the photo dialog', async () => {
    localStorage.setItem(languageKey, language);
    const page = openPage('');
    await page.started;
    await user.click(await button(words.open));
    expect(await screen.findByText(words.signIn)).toBeInTheDocument();
    await throughSignIn(page, 'Ana');
    expect(await screen.findByText(words.household)).toBeInTheDocument();
    expect(screen.getByText(words.along)).toBeInTheDocument();
    everyHouseholdHas(new FakeRecognitionService());
    await user.type(screen.getByLabelText(words.name), 'Home');
    await next(words.next);
    expect(await screen.findByText(words.key)).toBeInTheDocument();
    await user.type(screen.getByLabelText(words.field), newKey);
    await next(words.save);
    expect(await screen.findByLabelText(words.device)).toBeInTheDocument();
  });
});
