// Photo recognition of a household (CM-105): its owner manages key, models and limits without an admin key, a member sees
// whether it works; and what the plan of a household includes (CM-113). In the whole app with a fake gateway. Without accounts: src/photo/recognitionSettings.test.tsx.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { languageKey, type Language } from '../i18n/languages';
import { button, freshBrowserPerTest, gateway, goTo, item, openPage, signInAs, user } from '../test/accountPages';
import type { RecognitionAllowance, RecognitionSettings } from '../inventory/client';
import { engine, enteredKey, FakeRecognitionService } from '../test/fakeRecognition';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const newKey = 'sk-test-0123456789-WXYZ';
const page = '#/inventory/recognition';
const more = 'More: models and limits';
const works = 'Photo recognition is ready. The lists of this household have the button “Scan” for it.';
const off = /^Photo recognition does not work at the moment\./;
/** What only an owner may see: the key's end, the engine, limits, photos and cost. */
const secrets = /ABCD|claude|1234|56\.78|USD|Estimated|Limits|API key/;

freshBrowserPerTest();

// Loaded on first use by the app; here already, so that no test waits for them on a busy machine.
beforeAll(() => Promise.all([import('../inventory/InventorySection'), import('../photo/RecognitionSettingsScreen')]));

const go = (hash: string) => act(() => void (window.location.hash = hash));
const link = (name: string) => screen.findByRole('link', { name });
const back = () => act(() => void document.dispatchEvent(new Event('visibilitychange')));
const calls = (household: string) =>
  gateway.calls.filter(({ path }) => path.startsWith(`/parties/${household}/inventory/api/recognition`)).map(({ method }) => method);

const withKey = () =>
  new FakeRecognitionService(
    { engines: [engine('claude', { key: enteredKey('ABCD') })], monthlyPhotoLimit: 5000 },
    { photos: 1234, estimatedCost: 56.78 },
  );

const ownKey = { engines: [engine('claude', { key: enteredKey('ABCD') })] };

/** An installation that includes photos; the household uses those unless `settings` say otherwise. */
function including(allowance: Partial<RecognitionAllowance> = {}, settings: Partial<RecognitionSettings> = {}): FakeRecognitionService {
  const service = new FakeRecognitionService({ usesKey: 'included', ...settings });
  service.allowance = { ...service.allowance, ...allowance };
  return service;
}
const usedUp = { limit: { photos: 10, left: 0 } };
/** A further free household of the same owner. */
const none = { plan: 'none', limit: { photos: 0, left: 0 } };
const words = {
  usedUp: 'The included photos of this month are used up. There are new ones next month.',
  paid: 'A paid plan has more photos.',
  yoursElsewhere: 'There are no free photos here. They belong to your first household or business.',
  elsewhere: 'There are no free photos here. They belong to the first household or business of its owner.',
  ownKey: 'With a key of your own you can go on right away.',
  askOwner: 'An owner of the household can enter a key of their own, and it goes on right away.',
  unavailable: 'Photo recognition cannot be used at the moment. Try again later.',
  notYet: /^Photos are still read with what is included\./,
};
const radio = (name: 'Included' | 'My own key') => screen.findByRole('radio', { name });

/** Ana owns Home, Boris is a member; `who` is signed in and looks at photo recognition, or another page. */
async function open(who: 'Ana' | 'Boris', service: FakeRecognitionService | null = withKey(), hash = page) {
  const home = gateway.household('Home', ['Ana', 'Boris']);
  gateway.list(listId, home, ['milk']);
  if (service !== null) {
    gateway.recognition.set(home, service);
  }
  const app = await signInAs(who);
  go(hash);
  return { app, home, service: service as FakeRecognitionService };
}

describe('an owner', () => {
  it('sets up the key, the models and the limits without an admin key, and the lists take photos', async () => {
    const { service } = await open('Ana', new FakeRecognitionService(), '#/lists');
    await user.click(await screen.findByRole('link', { name: /^Groceries/ }));
    await item('milk');
    await goTo('Household');
    await user.click(await link('Photo recognition settings'));

    expect(await screen.findByText('No key yet.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Admin key')).not.toBeInTheDocument();
    expect(screen.getByText(/^Everyone in the household takes photos with this key\./)).toBeInTheDocument();
    await user.click(await button('Enter key'));
    expect(screen.getByLabelText('New API key')).toHaveAccessibleDescription(/^It is sent to this server and not kept in this browser\./);
    await user.type(screen.getByLabelText('New API key'), newKey);
    await user.click(await button('Save and check'));
    expect(await screen.findByText(/^Key ending in WXYZ/)).toBeInTheDocument();
    expect(await screen.findByText('It works: claude answered.')).toBeInTheDocument();
    expect(await screen.findByText(works)).toBeInTheDocument();
    await user.click(await button(more));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Receipt' }), 'claude-large');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Single item' }), 'Off');
    await user.type(screen.getByLabelText('Photos'), '100');
    await user.click(await button('Save choices'));
    expect(await screen.findByText('Saved. It counts from the next photo on.')).toBeInTheDocument();

    expect(service.keys).toEqual([{ engine: 'claude', key: newKey }]);
    expect(service.saved).toEqual([
      {
        modes: { item: null, receipt: { engine: 'claude', model: 'claude-large' }, cart: { engine: 'claude', model: 'claude-small' }, shelf: null },
        monthlyPhotoLimit: 100,
        monthlyCostLimit: null,
      },
    ]);
    expect(gateway.keysSent).toEqual([]);
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain(newKey);

    await user.click(await button('Back to the household'));
    await goTo('Lists');
    await user.click(await button('Scan'));
    expect(await screen.findByLabelText('Photo from this device')).toBeInTheDocument();
  });

  it('sees the usage and removes the key', async () => {
    const { service } = await open('Ana');
    expect(await screen.findByText(/^Key ending in ABCD/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'This month (December 2026)' })).toHaveTextContent(/1,234 photosEstimated cost: USD\s56\.78/);
    await user.click(await button('Remove key'));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove key' }));
    expect(await screen.findByText('No key yet.')).toBeInTheDocument();
    expect(service.calls).toContain('removeKey');
  });

  it('sees only the key of the household on screen', async () => {
    const { app, home } = await open('Ana');
    const cabin = gateway.household('Cabin', ['Ana']);
    gateway.recognition.set(cabin, new FakeRecognitionService({ engines: [engine('claude', { key: enteredKey('EFGH') })] }));
    await back();
    expect(await screen.findByText(/^Key ending in ABCD/)).toBeInTheDocument();
    expect(await screen.findByText('Home')).toBeInTheDocument();
    const before = calls(home).length;
    act(() => app.account.chooseHousehold(cabin));
    expect(await screen.findByText(/^Key ending in EFGH/)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/ABCD|1,234/);
    expect(calls(home)).toHaveLength(before);
  });

  it('is told when the server has no photo recognition, or it cannot be reached, and can try again', async () => {
    const { home } = await open('Ana', null);
    expect(await screen.findByText('This server has no photo recognition.')).toBeInTheDocument();
    const service = withKey();
    service.failNext.set('getSettings', { ok: false, status: 502, code: 'unreachable', detail: 'Connection refused.' });
    gateway.recognition.set(home, service);
    await user.click(await button('Try again'));
    const alert = await screen.findByText(/^The server cannot reach photo recognition at the moment\./);
    expect(within(alert).getByText('Connection refused.')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/InventoryService|RecognitionService/);
    await user.click(await button('Try again'));
    expect(await screen.findByText(/^Key ending in ABCD/)).toBeInTheDocument();
  });

  it('keeps the settings on screen when only the usage cannot be read', async () => {
    const service = withKey();
    service.failNext.set('getUsage', { ok: false, status: 504, code: 'timeout' });
    await open('Ana', service);
    expect(await screen.findByText('Photo recognition did not answer in time. Try again.')).toBeInTheDocument();
    expect(screen.getByText(/^Key ending in ABCD/)).toBeInTheDocument();
  });

  it('who is one no more loses sight of the key and the cost with the next answer, and changes nothing', async () => {
    const { home, service } = await open('Ana');
    await user.click(await button('Replace key'));
    await user.type(screen.getByLabelText('New API key'), newKey);
    gateway.setMember(home, 'Boris', 'owner');
    gateway.setMember(home, 'Ana', 'member');
    await user.click(await button('Save and check'));
    expect(await screen.findByText(works)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(secrets);
    expect(screen.queryByLabelText('New API key')).not.toBeInTheDocument();
    expect(service.keys).toEqual([]);
  });

  it('loses sight of them also while the server does not say who is what', async () => {
    const { home } = await open('Ana');
    await screen.findByText(/^Key ending in ABCD/);
    gateway.setMember(home, 'Ana', 'member');
    gateway.refusals.set('GET /me', { status: 500, code: 'internal_error' });
    await user.click(await button('Refresh'));
    expect(await screen.findByText('Only an owner of the household can see and change this.')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(secrets);
  });

  it('is told that the session has ended', async () => {
    await open('Ana');
    await screen.findByText(/^Key ending in ABCD/);
    gateway.cookie = null;
    await user.click(await button('Test'));
    expect(await screen.findByText('You are no longer signed in. Sign in again first.')).toBeInTheDocument();
  });
});

describe('an owner, where the installation includes photos', () => {
  it('sees first that it works and how many are left, and nothing about keys, models or cost', async () => {
    await open('Ana', including({ limit: { photos: 10, left: 7 } }));
    expect((await screen.findAllByRole('alert'))[0]).toHaveTextContent(`${works}7 of 10 included photos are left this month.`);
    expect(await radio('Included')).toBeChecked();
    expect(await radio('Included')).toHaveAccessibleDescription(/^Nothing to set up\./);
    expect(await radio('My own key')).toHaveAccessibleDescription(/The provider bills you for every photo/);
    for (const role of ['textbox', 'combobox'] as const) {
      expect(screen.queryByRole(role)).not.toBeInTheDocument();
    }
    expect(screen.queryByRole('button', { name: more })).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/claude|USD|Estimated/);
  });

  it('sees no count on a plan without a limit', async () => {
    await open('Ana', including({ plan: 'unlimited', limit: null }));
    expect((await screen.findAllByRole('alert'))[0]).toHaveTextContent(new RegExp(`${works.slice(-20)}$`));
    expect(document.body).not.toHaveTextContent(/left this month/);
  });

  it.each([
    ['free', true],
    ['paid', false],
  ])('is told that the photos of the plan %s are used up, and what helps', async (plan, hasMore) => {
    await open('Ana', including({ ...usedUp, plan }));
    expect(await screen.findByText(words.usedUp)).toBeInTheDocument();
    expect(screen.queryAllByText(words.paid)).toHaveLength(hasMore ? 1 : 0);
    expect(screen.getByText(words.ownKey)).toBeInTheDocument();
    expect(screen.queryByText(works)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /buy|upgrade/i })).not.toBeInTheDocument();
  });

  it('is told that the free photos are in their first household, not that there are new ones next month', async () => {
    await open('Ana', including(none));
    expect((await screen.findAllByRole('alert'))[0].textContent).toBe([words.yoursElsewhere, words.paid, words.ownKey].join(''));
    expect(document.body).not.toHaveTextContent(/next month|used up/);
  });

  it('is not told that photos are used up when the installation has reached its total', async () => {
    const service = including();
    service.isTotalReached = true;
    await open('Ana', service);
    expect(await screen.findByText(words.unavailable)).toBeInTheDocument();
    expect(screen.getByText(words.ownKey)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/used up|left this month/);
  });

  it('changes to a key of their own, which counts once it works, and back', async () => {
    const service = including(usedUp, { monthlyPhotoLimit: 50 });
    await open('Ana', service);
    await user.click(await radio('My own key'));
    expect(await screen.findByText(words.notYet)).toBeInTheDocument();
    expect(await button('Where does a key come from?')).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'Open the Claude Console' })).toHaveAttribute('href', 'https://platform.claude.com/settings/keys');
    expect(service.saved).toEqual([]);

    service.testResult = { ok: false, code: 'key_refused' };
    await user.click(await button('Enter key'));
    await user.type(screen.getByLabelText('New API key'), newKey);
    await user.click(await button('Save and check'));
    expect(await screen.findByText(/^The provider does not accept this key\./)).toBeInTheDocument();
    expect(screen.getByText(words.notYet)).toBeInTheDocument();
    expect(service.saved).toEqual([]);

    service.testResult = { ok: true, code: null };
    await user.click(await button('Test'));
    expect(await screen.findByText(works)).toBeInTheDocument();
    expect(screen.getByText('50 photos are left this month before the limit you have set.')).toBeInTheDocument();
    expect(screen.queryByText(words.notYet)).not.toBeInTheDocument();
    expect(await radio('My own key')).toBeChecked();
    const small = { engine: 'claude', model: 'claude-small' };
    const kept = { modes: { item: small, receipt: small, cart: small, shelf: null }, monthlyPhotoLimit: 50, monthlyCostLimit: null };
    expect(service.saved).toEqual([{ ...kept, usesKey: 'own' }]);

    await user.click(await radio('Included'));
    expect(await screen.findByText(words.usedUp)).toBeInTheDocument();
    expect(service.saved.slice(1)).toEqual([{ ...kept, usesKey: 'included' }]);
    expect(screen.queryByText(/^Key ending in/)).not.toBeInTheDocument();
    expect(service.settings.engines[0].key).not.toBeNull();
  });

  it('stays with what is included when only looking at their own key', async () => {
    const service = including();
    await open('Ana', service);
    await user.click(await radio('My own key'));
    await screen.findByText(words.notYet);
    await user.click(await radio('Included'));
    expect(screen.queryByText(words.notYet)).not.toBeInTheDocument();
    expect(service.saved).toEqual([]);
  });

  it('is told when the choice could not be saved, and keeps what there was', async () => {
    const service = including({}, { ...ownKey, usesKey: 'own' });
    await open('Ana', service);
    service.failNext.set('saveChoices', { ok: false, status: 504, code: 'timeout' });
    await user.click(await radio('Included'));
    expect(await screen.findByText('Photo recognition did not answer in time. Try again.')).toBeInTheDocument();
    expect(await radio('My own key')).toBeChecked();
  });
});

describe('an owner with a key of their own', () => {
  it('has no choice where the installation includes no photos', async () => {
    await open('Ana', new FakeRecognitionService(ownKey));
    expect(await screen.findByText(works)).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/included|plan/);
    expect(await button('Where does a key come from?')).toHaveAttribute('aria-expanded', 'false');
  });

  it('gets a sensible choice of models with the first key, where none was made', async () => {
    const none = { item: null, receipt: null, cart: null, shelf: null };
    const { service } = await open('Ana', new FakeRecognitionService({ engines: [engine('other', { kind: 'openai-compatible' }), engine('claude')], modes: none }));
    expect(await screen.findByText('Photo recognition does not work yet: it needs a key.')).toBeInTheDocument();
    expect(screen.getByText(/^Another service has its keys on the website of its provider/)).toBeInTheDocument();
    const card = within(screen.getByRole('region', { name: 'claude' }));
    await user.click(card.getByRole('button', { name: 'Enter key' }));
    await user.type(screen.getByLabelText('New API key'), newKey);
    await user.click(await button('Save and check'));
    expect(await screen.findByText(works)).toBeInTheDocument();
    const small = { engine: 'claude', model: 'claude-small' };
    expect(service.settings.modes).toEqual({ item: small, receipt: small, cart: small, shelf: small });
  });

  it('keeps what they have switched off, also when they test the key', async () => {
    const none = { item: null, receipt: null, cart: null, shelf: null };
    const { service } = await open('Ana', new FakeRecognitionService({ ...ownKey, modes: none }));
    expect(await screen.findByText(/^Photo recognition is switched off for every kind of photo\./)).toBeInTheDocument();
    expect(await button(more)).toHaveAttribute('aria-expanded', 'true');
    await user.click(await button('Test'));
    expect(await screen.findByText('It works: claude answered.')).toBeInTheDocument();
    expect(service.saved).toEqual([]);
  });

  it('reads what the models mean, and no name of a service when there is one only', async () => {
    const models = ['claude-haiku-5-5', 'claude-sonnet-5-6', 'claude-opus-5-6', 'claude-new'];
    await open('Ana', new FakeRecognitionService({ engines: [engine('claude', { key: enteredKey('ABCD'), models })] }));
    await user.click(await button(more));
    expect(within(screen.getByRole('combobox', { name: 'Cart' })).getAllByRole('option').map((x) => x.textContent)).toEqual([
      'Off',
      'claude-haiku-5-5 (cheaper)',
      'claude-sonnet-5-6 (better with carts and shelves)',
      'claude-opus-5-6 (most expensive)',
      'claude-new',
    ]);
    expect(screen.getByText(/A cheaper one is enough for most receipts/)).toBeInTheDocument();
  });

  it('is told that their own limit is reached, with the limits open', async () => {
    await open('Ana', new FakeRecognitionService({ ...ownKey, monthlyPhotoLimit: 3 }, { photos: 3 }));
    expect(await screen.findByText(/^The monthly limit is reached\./)).toBeInTheDocument();
    expect(await button(more)).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('a member', () => {
  it.each<[string, Partial<RecognitionAllowance>, readonly string[]]>([
    ['how many included photos are left', { limit: { photos: 10, left: 1 } }, [works, '1 of 10 included photos is left this month.']],
    ['no count on a plan without a limit', { plan: 'unlimited', limit: null }, [works]],
    ['that the free ones are used up, and what helps', usedUp, [words.usedUp, words.paid, words.askOwner]],
    ['that the paid ones are used up, and what helps', { ...usedUp, plan: 'paid' }, [words.usedUp, words.askOwner]],
    ['that the free ones are in another household', none, [words.elsewhere, words.paid, words.askOwner]],
  ])('sees %s', async (_, allowance, lines) => {
    const { home } = await open('Boris', including(allowance));
    expect((await screen.findByRole('alert')).textContent).toBe(lines.join(''));
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(calls(home)).toEqual([]);
  });

  it('sees that it works, and nothing of the key, the limits or the cost; those are not even asked for', async () => {
    const { home, service } = await open('Boris');
    expect(await screen.findByText(works)).toBeInTheDocument();
    expect(screen.getByText('Only the owners of the household see and change the key, the models and the limits.')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(secrets);
    for (const role of ['textbox', 'combobox'] as const) {
      expect(screen.queryByRole(role)).not.toBeInTheDocument();
    }
    expect(screen.getAllByRole('button').map((x) => x.getAttribute('aria-label') ?? x.textContent)).toEqual(['Back to the household', 'Refresh']);
    expect(calls(home)).toEqual([]);
    expect(service.calls).toEqual([]);

    await user.click(await button('Back to the household'));
    expect(window.location.hash).toBe('#/household');
    await user.click(await link('See whether it works'));
    expect(screen.queryByRole('link', { name: 'Photo recognition settings' })).not.toBeInTheDocument();
    expect(await screen.findByText(works)).toBeInTheDocument();
  });

  it.each([
    ['there is no key', new FakeRecognitionService()],
    ['the limit is reached', new FakeRecognitionService({ engines: [engine('claude', { key: enteredKey('ABCD') })], monthlyPhotoLimit: 0 })],
  ])('sees that it does not when %s, and that it does later', async (_, service) => {
    const { home } = await open('Boris', service);
    expect(await screen.findByText(off)).toBeInTheDocument();
    expect(screen.queryByText(works)).not.toBeInTheDocument();
    gateway.recognition.set(home, withKey());
    await user.click(await button('Refresh'));
    expect(await screen.findByText(works)).toBeInTheDocument();
  });

  it('is told when that cannot be found out', async () => {
    await open('Boris');
    await screen.findByText(works);
    gateway.checkme.online = false;
    await user.click(await button('Refresh'));
    expect(await screen.findByText('The server cannot be reached. Check the connection and try again.')).toBeInTheDocument();
    gateway.checkme.online = true;
    await user.click(await button('Try again'));
    expect(await screen.findByText(works)).toBeInTheDocument();
  });

  it('gets the settings once an owner has made them one', async () => {
    const { home } = await open('Boris');
    await screen.findByText(works);
    gateway.setMember(home, 'Boris', 'owner');
    await back();
    expect(await screen.findByText(/^Key ending in ABCD/)).toBeInTheDocument();
  });
});

it('opens the first page of the inventory for someone without a household', async () => {
  await signInAs('Ana');
  go(page);
  expect(await screen.findByText(/^You are not in a household\./)).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Inventory');
  await goTo('Household');
  expect(screen.queryByText(/^Photo recognition/)).not.toBeInTheDocument();
});

it('still asks for the admin key where the server has no accounts', async () => {
  gateway.accounts = 'missing';
  localStorage.setItem('checkme.inventory.settings', JSON.stringify({ baseUrl: 'http://inventory.test:5190', apiKey: 'household-key' }));
  const sent = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json([]));
  await openPage(page).started;
  expect(await screen.findByLabelText('Admin key')).toBeInTheDocument();
  expect(await button('Back to the inventory settings')).toBeInTheDocument();
  expect(sent).not.toHaveBeenCalled();
});

describe.each<[Language, Readonly<Record<'open' | 'look' | 'about' | 'works' | 'off' | 'owners' | 'none' | 'left' | 'usedUp' | 'paid' | 'yoursElsewhere' | 'elsewhere' | 'own' | 'notYet' | 'from' | 'more', string>>]>([
  [
    'bg',
    {
      open: 'Настройки за разпознаване',
      look: 'Виж дали работи',
      about: 'С този ключ снимат всички в домакинството. Членовете виждат дали разпознаването работи, но не и ключа или разхода.',
      works: 'Разпознаването на снимки е готово. В списъците на домакинството за него има бутон „Сканирай“.',
      off: 'В момента разпознаването на снимки не работи.',
      owners: 'Само собствениците на домакинството виждат и променят ключа, моделите и лимитите.',
      none: 'На този сървър няма разпознаване на снимки.',
      left: 'Остават 7 от 10 снимки, включени в плана за този месец.',
      usedUp: 'Снимките, включени в плана за този месец, свършиха. От следващия месец ще има нови.',
      paid: 'В платения план има повече снимки.',
      yoursElsewhere: 'Тук няма безплатни снимки. Те са в първото ти домакинство или първата ти фирма.',
      elsewhere: 'Тук няма безплатни снимки. Те са в първото домакинство или първата фирма на собственика.',
      own: 'Мой ключ',
      notYet: 'Засега снимките се разпознават с включеното в плана.',
      from: 'Откъде се взима ключ?',
      more: 'Още: модели и лимити',
    },
  ],
  [
    'es',
    {
      open: 'Ajustes del reconocimiento',
      look: 'Ver si funciona',
      about: 'Todos en el hogar hacen fotos con esta clave. Los miembros ven si el reconocimiento funciona, pero no la clave ni el coste.',
      works: 'El reconocimiento de fotos está listo. Las listas de este hogar tienen para ello el botón «Escanear».',
      off: 'El reconocimiento de fotos no funciona en este momento.',
      owners: 'Solo los propietarios del hogar ven y cambian la clave, los modelos y los límites.',
      none: 'Este servidor no tiene reconocimiento de fotos.',
      left: 'Quedan 7 de las 10 fotos incluidas este mes.',
      usedUp: 'Se han agotado las fotos incluidas de este mes. El mes que viene habrá nuevas.',
      paid: 'Un plan de pago tiene más fotos.',
      yoursElsewhere: 'Aquí no hay fotos gratuitas. Están en tu primer hogar o negocio.',
      elsewhere: 'Aquí no hay fotos gratuitas. Están en el primer hogar o negocio del propietario.',
      own: 'Mi propia clave',
      notYet: 'Por ahora las fotos se reconocen con lo incluido.',
      from: '¿De dónde sale una clave?',
      more: 'Más: modelos y límites',
    },
  ],
])('in %s', (language, words) => {
  it('words what is included, and the way to a key', async () => {
    localStorage.setItem(languageKey, language);
    const { service } = await open('Ana', including({ limit: { photos: 10, left: 7 } }));
    expect(await screen.findByText(words.left)).toBeInTheDocument();
    service.allowance = { plan: 'free', ...usedUp };
    await user.click(await screen.findByRole('radio', { name: words.own }));
    expect(screen.getByText((text) => text.startsWith(words.notYet))).toBeInTheDocument();
    expect(await button(words.from)).toBeInTheDocument();
    expect(await button(words.more)).toBeInTheDocument();
    go('#/household');
    await user.click(await link(words.open));
    expect(await screen.findByText(words.usedUp)).toBeInTheDocument();
    expect(screen.getByText(words.paid)).toBeInTheDocument();
  });

  it('words where the free photos are', async () => {
    localStorage.setItem(languageKey, language);
    const { app } = await open('Ana', including(none));
    expect(await screen.findByText(words.yoursElsewhere)).toBeInTheDocument();
    app.close();
    await signInAs('Boris');
    go(page);
    expect(await screen.findByText(words.elsewhere)).toBeInTheDocument();
  });

  it('words what an owner and what a member sees', async () => {
    localStorage.setItem(languageKey, language);
    const { app, home } = await open('Ana');
    expect(await screen.findByText(words.about)).toBeInTheDocument();
    go('#/household');
    await user.click(await link(words.open));
    gateway.recognition.delete(home);
    go('#/household');
    await user.click(await link(words.open));
    expect(await screen.findByText(words.none)).toBeInTheDocument();
    app.close();

    gateway.recognition.set(home, withKey());
    await signInAs('Boris');
    go('#/household');
    await user.click(await link(words.look));
    expect(await screen.findByText(words.works)).toBeInTheDocument();
    expect(screen.getByText(words.owners)).toBeInTheDocument();
    gateway.recognition.set(home, new FakeRecognitionService());
    go('#/household');
    await user.click(await link(words.look));
    await waitFor(() => expect(screen.getByText((text) => text.startsWith(words.off))).toBeInTheDocument());
  });
});
