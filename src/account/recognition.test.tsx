// Photo recognition of a household (CM-105): its owner manages key, models and limits without an admin key, a member sees
// whether it works. In the whole app with a fake gateway. Without accounts: src/photo/recognitionSettings.test.tsx.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import { languageKey, type Language } from '../i18n/languages';
import { button, freshBrowserPerTest, gateway, item, openPage, signInAs, user } from '../test/accountPages';
import { engine, enteredKey, FakeRecognitionService } from '../test/fakeRecognition';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';
const newKey = 'sk-test-0123456789-WXYZ';
const page = '#/inventory/recognition';
const works = 'Photo recognition is ready. The lists of this household have the button “Scan a receipt or cart” for it.';
const off = /^Photo recognition does not work at the moment\./;
/** What only an owner may see: the key's end, the engine, limits, photos and cost. */
const secrets = /ABCD|claude|1234|56\.78|USD|Estimated|Limits|API key/;

freshBrowserPerTest();

// Loaded on first use by the app; here already, so that no test waits for them on a busy machine.
beforeAll(() => Promise.all([import('../inventory/InventorySection'), import('../photo/RecognitionSettingsScreen')]));

const go = (hash: string) => act(() => void (window.location.hash = hash));
const back = () => act(() => void document.dispatchEvent(new Event('visibilitychange')));
const calls = (household: string) =>
  gateway.calls.filter(({ path }) => path.startsWith(`/parties/${household}/inventory/api/recognition`)).map(({ method }) => method);

const withKey = () =>
  new FakeRecognitionService(
    { engines: [engine('claude', { key: enteredKey('ABCD') })], monthlyPhotoLimit: 5000 },
    { photos: 1234, estimatedCost: 56.78 },
  );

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
    await user.click(await button('Inventory'));
    await user.click(await button('Photo recognition settings'));

    expect(await screen.findByText('No key yet.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Admin key')).not.toBeInTheDocument();
    expect(screen.getByText(/^Everyone in the household takes photos with this key\./)).toBeInTheDocument();
    await user.click(await button('Enter key'));
    expect(screen.getByLabelText('New API key')).toHaveAccessibleDescription(/^It is sent to this server and not kept in this browser\./);
    await user.type(screen.getByLabelText('New API key'), newKey);
    await user.click(await button('Save key'));
    expect(await screen.findByText(/^Key ending in WXYZ/)).toBeInTheDocument();
    await user.click(await button('Test'));
    expect(await screen.findByText('It works: claude answered.')).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Receipt' }), 'claude: claude-large');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Cart' }), 'Off');
    await user.type(screen.getByLabelText('Photos'), '100');
    await user.click(await button('Save choices'));
    expect(await screen.findByText('Saved. It counts from the next photo on.')).toBeInTheDocument();

    expect(service.keys).toEqual([{ engine: 'claude', key: newKey }]);
    expect(service.saved).toEqual([
      {
        modes: { item: { engine: 'claude', model: 'claude-small' }, receipt: { engine: 'claude', model: 'claude-large' }, cart: null },
        monthlyPhotoLimit: 100,
        monthlyCostLimit: null,
      },
    ]);
    expect(gateway.keysSent).toEqual([]);
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain(newKey);

    await user.click(await button('Back to inventory'));
    await user.click(await button('Shopping list'));
    await user.click(await button('Scan a receipt or cart'));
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
    await user.click(await button('Save key'));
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

describe('a member', () => {
  it('sees that it works, and nothing of the key, the limits or the cost; those are not even asked for', async () => {
    const { home, service } = await open('Boris');
    expect(await screen.findByText(works)).toBeInTheDocument();
    expect(screen.getByText('Only the owners of the household see and change the key, the models and the limits.')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(secrets);
    for (const role of ['textbox', 'combobox'] as const) {
      expect(screen.queryByRole(role)).not.toBeInTheDocument();
    }
    expect(screen.getAllByRole('button').map((x) => x.getAttribute('aria-label') ?? x.textContent)).toEqual(['Back to inventory', 'Refresh']);
    expect(calls(home)).toEqual([]);
    expect(service.calls).toEqual([]);

    await user.click(await button('Back to inventory'));
    expect(await screen.findByRole('tab', { name: 'Put away' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('button', { name: 'Photo recognition settings' })).not.toBeInTheDocument();
    await user.click(await button('Photo recognition'));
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
  expect(screen.queryByRole('button', { name: /^Photo recognition/ })).not.toBeInTheDocument();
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

describe.each<[Language, Readonly<Record<'open' | 'title' | 'about' | 'works' | 'off' | 'owners' | 'none', string>>]>([
  [
    'bg',
    {
      open: 'Настройки за разпознаване',
      title: 'Разпознаване на снимки',
      about: 'С този ключ снимат всички в домакинството. Членовете виждат дали разпознаването работи, но не и ключа или разхода.',
      works: 'Разпознаването на снимки е готово. В списъците на домакинството за него има бутон „Сканирай бон или количка“.',
      off: 'В момента разпознаването на снимки не работи.',
      owners: 'Само собствениците на домакинството виждат и променят ключа, моделите и лимитите.',
      none: 'На този сървър няма разпознаване на снимки.',
    },
  ],
  [
    'es',
    {
      open: 'Ajustes del reconocimiento',
      title: 'Reconocimiento de fotos',
      about: 'Todos en el hogar hacen fotos con esta clave. Los miembros ven si el reconocimiento funciona, pero no la clave ni el coste.',
      works: 'El reconocimiento de fotos está listo. Las listas de este hogar tienen para ello el botón «Escanear ticket o carrito».',
      off: 'El reconocimiento de fotos no funciona en este momento.',
      owners: 'Solo los propietarios del hogar ven y cambian la clave, los modelos y los límites.',
      none: 'Este servidor no tiene reconocimiento de fotos.',
    },
  ],
])('in %s', (language, words) => {
  it('words what an owner and what a member sees', async () => {
    localStorage.setItem(languageKey, language);
    const { app, home } = await open('Ana');
    expect(await screen.findByText(words.about)).toBeInTheDocument();
    go('#/inventory');
    await user.click(await button(words.open));
    gateway.recognition.delete(home);
    go('#/inventory');
    await user.click(await button(words.open));
    expect(await screen.findByText(words.none)).toBeInTheDocument();
    app.close();

    gateway.recognition.set(home, withKey());
    await signInAs('Boris');
    go('#/inventory');
    await user.click(await button(words.title));
    expect(await screen.findByText(words.works)).toBeInTheDocument();
    expect(screen.getByText(words.owners)).toBeInTheDocument();
    gateway.recognition.set(home, new FakeRecognitionService());
    go('#/inventory');
    await user.click(await button(words.title));
    await waitFor(() => expect(screen.getByText((text) => text.startsWith(words.off))).toBeInTheDocument());
  });
});
