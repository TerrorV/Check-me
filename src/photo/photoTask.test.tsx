// What is missing before the first photo is said and done where the photo button is, one step at a time (CM-111). In the
// whole app with a fake gateway; the photo itself: photo.test.tsx.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import type { Me } from '../account/api';
import type { RecognitionSettings } from '../inventory/client';
import { languageKey, type Language } from '../i18n/languages';
import { loadLanguage } from '../i18n/load';
import { inventorySettingsKey } from '../inventory/settings';
import { button, freshBrowserPerTest, gateway, item, openPage, signInAs, user } from '../test/accountPages';
import { engine, enteredKey, FakeRecognitionService } from '../test/fakeRecognition';

vi.mock('./preparePhoto', () => ({ preparePhoto: () => Promise.resolve(new Blob(['small'], { type: 'image/jpeg' })) }));

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const newKey = 'sk-test-0123456789-WXYZ';
const name = 'Scan a receipt or cart';

freshBrowserPerTest();

// Loaded on first use by the app; here already, so that no test waits for them on a busy machine.
beforeAll(() => Promise.all([import('./PhotoTask'), import('./RecognitionSettingsScreen'), loadLanguage('bg'), loadLanguage('es')]));

const ready = () => new FakeRecognitionService({ engines: [engine('claude', { key: enteredKey('ABCD') })] });
const openCamera = async () => user.click(await button('Scan'));
/** The camera opens whatever is missing, for barcodes (CM-122); that is asked for when a photo is wanted. No camera here: with a button. */
const tapPhoto = async () => {
  await openCamera();
  await user.click(await button('Take a photo'));
};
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
    await openCamera();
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
    await next('More: models and limits');
    expect(screen.getByRole('combobox', { name: 'Receipt' })).toBeInTheDocument();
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

/** A household on the photos its plan includes. */
function including(left: number, settings: Partial<RecognitionSettings> = {}, plan = 'free'): FakeRecognitionService {
  const service = new FakeRecognitionService({ usesKey: 'included', ...settings });
  service.allowance = { plan, limit: { photos: 10, left } };
  return service;
}
const usedUp = 'The included photos of this month are used up. There are new ones next month.';
const paid = 'A paid plan has more photos.';

describe('included photos', () => {
  it('need no key: a new household takes one at once', async () => {
    const service = including(10);
    const { page } = await openOwnList();
    await tapPhoto();
    await step(/sign in first/);
    await throughSignIn(page, 'Ana');
    everyHouseholdHas(service);
    await user.type(await screen.findByLabelText('Name of the household'), 'Home');
    await next();
    expect(await photoDialog()).toBeInTheDocument();
    expect(service.calls).toEqual([]);
  });

  it.each([
    ['free', true],
    ['paid', false],
  ])('that are used up on the plan %s: an owner is told and goes on with a key of their own', async (plan, hasMore) => {
    const service = including(0, {}, plan);
    await openList('Ana', service);
    await tapPhoto();
    expect(await step(usedUp)).toBeInTheDocument();
    expect(screen.queryAllByText(paid)).toHaveLength(hasMore ? 1 : 0);
    await next('Use my own key');
    expect(await step(/^One thing is missing: a key for claude/)).toBeInTheDocument();
    expect(await button('Where does a key come from?')).toHaveAttribute('aria-expanded', 'true');
    await user.type(screen.getByLabelText('New API key'), newKey);
    await next('Save and check');
    expect(await photoDialog()).toBeInTheDocument();
    expect(service.settings.usesKey).toBe('own');
    isOnList();
  });

  it('that are used up: a key that was entered before is used with one tap', async () => {
    const service = including(0, { engines: [engine('claude', { key: enteredKey('ABCD') })] });
    await openList('Ana', service);
    await tapPhoto();
    await next('Use my own key');
    expect(await photoDialog()).toBeInTheDocument();
    expect(service.keys).toEqual([]);
    expect(service.settings.usesKey).toBe('own');
  });

  it('that are used up: a key entered before that no longer works leads to the settings, and changes nothing', async () => {
    const service = including(0, { engines: [engine('claude', { key: enteredKey('ABCD') })] });
    service.testResult = { ok: false, code: 'key_refused' };
    await openList('Ana', service);
    await tapPhoto();
    await next('Use my own key');
    expect(await screen.findByRole('radio', { name: 'My own key' })).toBeInTheDocument();
    expect(service.saved).toEqual([]);
  });

  it('that are used up: a service that wants no key does not take the place of the key', async () => {
    const service = including(0, {
      engines: [engine('local', { needsKey: false }), engine('claude')],
      modes: { item: null, receipt: null, cart: null, shelf: null },
    });
    await openList('Ana', service);
    await tapPhoto();
    await next('Use my own key');
    expect(await step(/^One thing is missing: a key for claude/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('New API key'), newKey);
    await next('Save and check');
    expect(await photoDialog()).toBeInTheDocument();
    expect(service.settings.modes.receipt?.engine).toBe('claude');
  });

  it('that are used up: a member is told whom to ask', async () => {
    await openList('Boris', including(0));
    await tapPhoto();
    expect(await step(usedUp)).toBeInTheDocument();
    expect(await step(paid)).toBeInTheDocument();
    expect(await step('Ask Ana.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use my own key' })).not.toBeInTheDocument();
  });

  it('are there to go back to when the own key is gone', async () => {
    const service = including(4, { usesKey: 'own' });
    await openList('Ana', service);
    await tapPhoto();
    await step(/^One thing is missing: a key for claude/);
    await next('Use what is included');
    expect(await photoDialog()).toBeInTheDocument();
    expect(service.settings.usesKey).toBe('included');
  });
});

describe('a photo that is refused', () => {
  beforeEach(() => {
    // The photo itself stays out of the call: the test environment cannot send a jsdom blob.
    const RealRequest = globalThis.Request;
    vi.spyOn(globalThis, 'Request').mockImplementation(function (url: RequestInfo | URL, init?: RequestInit) {
      return new RealRequest(url, init?.body instanceof FormData ? { ...init, body: undefined } : init);
    } as never);
  });
  const takePhoto = async () => user.upload(await photoDialog(), new File(['a photo'], 'photo.jpg', { type: 'image/jpeg' }));

  it('says that someone else has used up what was included, and leads an owner to the key', async () => {
    const service = including(1);
    await openList('Ana', service);
    await tapPhoto();
    await photoDialog();
    service.allowance = { plan: 'free', limit: { photos: 10, left: 0 } };
    await takePhoto();
    expect(await screen.findByRole('alert')).toHaveTextContent(`${usedUp} ${paid} With a key of your own you can go on right away.`);
    await next('Use my own key');
    expect(await step(/^One thing is missing: a key for claude/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('New API key'), newKey);
    await next('Save and check');
    await takePhoto();
    expect(await screen.findByText(/^No products were found in this photo\./)).toBeInTheDocument();
  });

  it('says that the free ones are in another household', async () => {
    const service = including(1);
    await openList('Ana', service);
    await tapPhoto();
    await photoDialog();
    service.allowance = { plan: 'none', limit: { photos: 0, left: 0 } };
    await takePhoto();
    expect(await screen.findByRole('alert')).toHaveTextContent(`There are no free photos here. They belong to your first household or business. ${paid} With a key of your own you can go on right away.`);
    expect(await button('Use my own key')).toBeInTheDocument();
  });

  it('tells a member who can help when it was used up meanwhile', async () => {
    const service = including(1);
    await openList('Boris', service);
    await tapPhoto();
    await photoDialog();
    service.allowance = { plan: 'paid', limit: { photos: 10, left: 0 } };
    await takePhoto();
    expect(await screen.findByRole('alert')).toHaveTextContent(`${usedUp} An owner of the household can enter a key of their own`);
    expect(screen.queryByRole('button', { name: 'Use my own key' })).not.toBeInTheDocument();
  });

  it('says that the whole installation has nothing left', async () => {
    const service = including(5);
    await openList('Ana', service);
    await tapPhoto();
    await photoDialog();
    service.isTotalReached = true;
    await takePhoto();
    expect(await screen.findByRole('alert')).toHaveTextContent(/^This server has read all the photos it includes for this month\./);
    expect(await button('Use my own key')).toBeInTheDocument();
  });

  it('says no word about what is included when the limit is that of the own key', async () => {
    const service = new FakeRecognitionService({ usesKey: 'own', engines: [engine('claude', { key: enteredKey('ABCD') })], monthlyPhotoLimit: 3 });
    await openList('Ana', service);
    await tapPhoto();
    await photoDialog();
    service.usage = { ...service.usage, photos: 3 };
    await takePhoto();
    expect(await screen.findByRole('alert')).toHaveTextContent(/^The monthly limit for photo recognition is reached\./);
    expect(screen.queryByRole('button', { name: 'Use my own key' })).not.toBeInTheDocument();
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
    // Back to where barcodes work without it.
    const dialog = await screen.findByRole('dialog', { name: 'Scan' });
    expect(within(dialog).getByLabelText('Barcode number')).toBeInTheDocument();
    await next('Close');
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

describe('finding things on a shelf', () => {
  const shelf = 'Find on the shelf';
  const tapShelf = async () => user.click(await button(shelf));
  const shelfStep = async (text: string | RegExp) => within(await screen.findByRole('dialog', { name: shelf })).findByText(text);
  const isReady = async () => {
    expect(await photoDialog()).toBeInTheDocument(); // another dialog than that of the steps
    expect(await shelfStep(/^Take a photo of the shelf\./)).toBeInTheDocument();
  };
  const isOff = 'Finding products on a shelf is not switched on yet.';
  const models = ['claude-haiku-5-5', 'claude-sonnet-5-5'];

  it('opens at once when it is included', async () => {
    const service = including(10);
    await openList('Boris', service);
    await tapShelf();
    await isReady();
    isOnList();
    expect(service.calls).toEqual([]);
  });

  it('asks nobody for it to take a photo of a receipt', async () => {
    await openList('Boris', ready());
    await tapPhoto();
    expect(await photoDialog()).toBeInTheDocument();
    expect(screen.getByText(/^A product, a receipt or a full cart\./)).toBeInTheDocument();
  });

  it('is switched on by an owner with one tap, and keeps the other choices', async () => {
    const service = new FakeRecognitionService({ engines: [engine('claude', { key: enteredKey('ABCD'), models })], monthlyPhotoLimit: 50 });
    const { item: chosen } = service.settings.modes;
    await openList('Ana', service);
    await tapShelf();
    expect(await shelfStep(isOff)).toBeInTheDocument();
    expect(await shelfStep(/^Photos of a shelf will be read by the model claude-sonnet-5-5\./)).toBeInTheDocument();
    expect(service.saved).toEqual([]);
    await next('Switch on');
    await isReady();
    expect(service.settings).toMatchObject({
      modes: { item: chosen, receipt: chosen, cart: chosen, shelf: { engine: 'claude', model: 'claude-sonnet-5-5' } },
      monthlyPhotoLimit: 50,
    });
  });

  it('says that switching it on did not work', async () => {
    const service = ready();
    service.failNext.set('saveChoices', { ok: false, status: 502 });
    await openList('Ana', service);
    await tapShelf();
    await next('Switch on');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await next('Switch on');
    await isReady();
  });

  it('can be set up with another model in the settings', async () => {
    const service = ready();
    await openList('Ana', service);
    await tapShelf();
    await shelfStep(isOff);
    await next('Photo recognition settings');
    await next('More: models and limits');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Shelf' }), 'claude-large');
    await next('Save choices');
    await screen.findByText('Saved. It counts from the next photo on.');
    await next();
    await isReady();
    expect(service.settings.modes.shelf).toEqual({ engine: 'claude', model: 'claude-large' });
  });

  it('works right after the first key', async () => {
    const none = { item: null, receipt: null, cart: null, shelf: null };
    const service = new FakeRecognitionService({ engines: [engine('claude', { models })], modes: none });
    await openList('Ana', service);
    await tapShelf();
    await shelfStep(/^One thing is missing: a key for claude/);
    await user.type(screen.getByLabelText('New API key'), newKey);
    await next('Save and check');
    await isReady();
    expect(service.settings.modes).toMatchObject({ cart: { model: 'claude-haiku-5-5' }, shelf: { model: 'claude-sonnet-5-5' } });
  });

  it('tells a member whom to ask', async () => {
    const service = ready();
    const { home } = await openList('Boris', service);
    await tapShelf();
    expect(await shelfStep(isOff)).toBeInTheDocument();
    expect(await shelfStep('Ask Ana.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Switch on' })).not.toBeInTheDocument();
    gateway.recognition.set(home, including(10));
    await next('Try again');
    await isReady();
  });

  it('that is not included is there for an owner with a key of their own', async () => {
    const service = including(10, { engines: [engine('claude', { models })] });
    service.includedModes = ['item', 'receipt', 'cart'];
    await openList('Ana', service);
    await tapShelf();
    expect(await shelfStep('Finding products on a shelf is not part of what is included here.')).toBeInTheDocument();
    expect(await shelfStep('With a key of your own you can go on right away.')).toBeInTheDocument();
    expect(screen.queryByText(usedUp)).not.toBeInTheDocument();
    await next('Use my own key');
    await shelfStep(/^One thing is missing: a key for claude/);
    await user.type(screen.getByLabelText('New API key'), newKey);
    await next('Save and check');
    // The other kinds had a model chosen before.
    await next('Switch on');
    await isReady();
    expect(service.settings).toMatchObject({ usesKey: 'own', modes: { shelf: { model: 'claude-sonnet-5-5' } } });
  });

  it('that is used up says that, not that it is switched off', async () => {
    await openList('Boris', including(0));
    await tapShelf();
    expect(await shelfStep(usedUp)).toBeInTheDocument();
    expect(screen.queryByText(isOff)).not.toBeInTheDocument();
  });

  it('is still what was wanted after signing in', async () => {
    gateway.recognition.set(gateway.household('Home', ['Ana']), including(10));
    const { page } = await openOwnList('milk');
    await tapShelf();
    await shelfStep(/sign in first/);
    await throughSignIn(page, 'Ana');
    await next();
    await isReady();
  });

  it('without accounts is set up by whoever runs the server', async () => {
    gateway.accounts = 'missing';
    localStorage.setItem(inventorySettingsKey, JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'key' }));
    const page = openPage('');
    await page.started;
    let recognitionModes = ['item', 'receipt', 'cart'];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const { pathname } = new URL(input instanceof Request ? input.url : String(input));
      return Response.json(pathname.endsWith('/capabilities') ? { productLookup: false, recognition: true, recognitionModes } : []);
    });
    await tapShelf();
    expect(await shelfStep(/^Finding products on a shelf is not set up here\./)).toBeInTheDocument();
    expect(await screen.findByLabelText('Admin key')).toBeInTheDocument();
    recognitionModes = [...recognitionModes, 'shelf'];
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
  readonly take: string;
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
      open: 'Сканирай',
      take: 'Направи снимка',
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
      open: 'Escanear',
      take: 'Hacer una foto',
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
    await user.click(await button(words.take));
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
