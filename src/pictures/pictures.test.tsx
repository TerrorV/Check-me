// The picture of an item on screen (CM-104, PLAN.md D24), kept as soon as it is there (CM-116): the whole app with the real stores on IndexedDB and a fake
// gateway, first with nobody signed in, so that the list lives on the device only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { languageKey } from '../i18n/languages';
import { button, choose, confirm, freshBrowserPerTest, gateway, item, openPage, signInAs, signInButton, user } from '../test/accountPages';
import { cameraFile, fakePictures, jpegBytes } from '../test/fakePictures';

const sharedId = '254aff23-20dd-4438-a07c-1569d28eb70e';
let drawn: string[];

freshBrowserPerTest();
beforeEach(() => {
  ({ drawn } = fakePictures());
});
afterEach(() => vi.unstubAllGlobals());

const add = async (name: string) => {
  await user.type(await screen.findByLabelText('Add or search'), `${name}{Enter}`);
  await item(name);
};
const editor = async (name: string) => {
  await user.click(await button(`Edit ${name}`));
  return within(await screen.findByRole('dialog', { name: 'Edit item' }));
};
const pick = (from: 'the camera' | 'this device', file = cameraFile()) =>
  fireEvent.change(screen.getByLabelText(`Picture from ${from}`), { target: { files: [file] } });
const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
const small = (name: string) => screen.queryByRole('button', { name: `Show the picture of ${name}` });
const pictureCalls = () => gateway.calls.filter(({ path }) => path.includes('/pictures/')).map(({ method }) => method);
/** Everything about lists that was asked of the server. */
const listCalls = () => gateway.calls.filter(({ path }) => path.startsWith('/api/'));

const kept = 'The picture of milk is saved.';
const tapBeside = async () => user.click([...document.querySelectorAll('.MuiDialog-container')].at(-1) as HTMLElement);
const back = async () => act(async () => window.history.back());
/** The ways out of the item's dialog that are not "Save". */
const waysOut = [
  ['"Cancel"', async () => user.click(await button('Cancel'))],
  ['a tap beside the dialog', tapBeside],
  ['Escape', () => user.keyboard('{Escape}')],
  ['Back', back],
] as const;
/** From now on photos are made smaller only once this is called. */
function holdPhotos(): () => void {
  let finish = (): void => {};
  vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementationOnce((done) => {
    finish = () => done(new Blob([jpegBytes(9)], { type: 'image/jpeg' }));
  });
  return () => act(() => finish());
}

async function give(name: string): Promise<void> {
  const dialog = await editor(name);
  pick('the camera');
  await dialog.findByRole('img', { name: `Picture of ${name}` });
  await user.click(dialog.getByRole('button', { name: 'Save' }));
  await noDialog();
  await waitFor(() => expect(small(name)?.querySelector('img')).toBeInTheDocument());
}

describe('the picture of an item', () => {
  it('is taken, shown small on the list and large on tap, and is there after a reload, without a request', async () => {
    const page = openPage('');
    await add('milk');
    expect(small('milk')).not.toBeInTheDocument();
    await give('milk');
    expect(drawn).toEqual(['1280x960']);
    expect(await item('milk')).not.toBeChecked();

    await user.click(small('milk') as HTMLElement);
    const large = await screen.findByRole('dialog', { name: 'milk' });
    expect(within(large).getByRole('img', { name: 'Picture of milk' })).toHaveAttribute('src', expect.stringMatching(/^blob:/));
    await user.click(within(large).getByRole('button', { name: 'Close' }));
    await noDialog();
    expect(await item('milk')).not.toBeChecked(); // the tap did not tick it off
    page.close();

    await openPage('').started;
    await item('milk');
    await waitFor(() => expect(small('milk')?.querySelector('img')).toBeInTheDocument());
    await user.click(await item('milk'));
    expect(small('milk')).toBeInTheDocument(); // among the done ones too
    expect(listCalls()).toEqual([]);
  });

  it('is chosen, replaced and removed', async () => {
    openPage('');
    await add('milk');
    let dialog = await editor('milk');
    expect(dialog.queryByRole('button', { name: 'Remove picture' })).not.toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    await noDialog();

    await give('milk');
    const first = small('milk')?.querySelector('img')?.src;
    dialog = await editor('milk');
    await dialog.findByRole('img');
    await user.click(dialog.getByRole('button', { name: 'Remove picture' }));
    expect(await dialog.findByText('The picture of milk is removed.')).toBeInTheDocument();
    expect(dialog.queryByRole('img')).not.toBeInTheDocument();
    pick('this device'); // after all
    await dialog.findByRole('img');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    await noDialog();
    await waitFor(() => expect(small('milk')?.querySelector('img')).toBeInTheDocument());
    expect(small('milk')?.querySelector('img')?.src).not.toBe(first);

    dialog = await editor('milk');
    await user.click(await dialog.findByRole('button', { name: 'Remove picture' }));
    await dialog.findByText('The picture of milk is removed.');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    await noDialog();
    expect(small('milk')).not.toBeInTheDocument();
  });

  it('from a file that is no picture is refused in words', async () => {
    openPage('');
    await add('milk');
    const dialog = await editor('milk');
    pick('this device', cameraFile('notes.txt'));
    expect(await dialog.findByText('This file cannot be read as a picture. Choose a JPEG, PNG or WebP file.')).toBeInTheDocument();
    pick('this device');
    await dialog.findByRole('img');
    expect(dialog.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('that the device has no space for is not lost silently', async () => {
    openPage('');
    await add('milk');
    const dialog = await editor('milk');
    const { put } = IDBObjectStore.prototype;
    const full = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === 'pictures') {
        throw new DOMException('full', 'QuotaExceededError');
      }
      return put.apply(this, args);
    });
    pick('the camera');
    const text = 'The picture could not be saved on this device. It may have no space left.';
    expect(await dialog.findByText(text)).toBeInTheDocument();
    await tapBeside();
    await noDialog();
    expect(await screen.findByText(text)).toBeInTheDocument();
    full.mockRestore();
    await user.click(await button('Try again'));
    expect(await screen.findByText(kept)).toBeInTheDocument();
    expect(screen.queryByText(text)).not.toBeInTheDocument();
    await waitFor(() => expect(small('milk')?.querySelector('img')).toBeInTheDocument());
  });
});

describe('a picture that was just taken', () => {
  beforeEach(async () => {
    gateway.checkme.seed(sharedId, ['milk', 'bread']);
    openPage(`#/l/${sharedId}`);
    await item('milk');
  });
  const onServer = (name = 'milk') => gateway.checkme.pictureOf(sharedId, name);

  it.each(waysOut)('is kept and said to be, and stays after %s', async (_, leave) => {
    const { hash } = window.location;
    const dialog = await editor('milk');
    pick('the camera');
    expect(await dialog.findByText(kept)).toBeInTheDocument();
    await waitFor(() => expect(onServer()).toEqual(jpegBytes(1))); // before the dialog is closed
    await leave();
    await noDialog();
    expect(window.location.hash).toBe(hash);
    expect(await item('milk')).toBeInTheDocument();
    await waitFor(() => expect(small('milk')?.querySelector('img')).toBeInTheDocument());
    expect(screen.getByText(kept)).toBeInTheDocument(); // still, with the way back
    await user.click(await button('Undo'));
    await waitFor(() => expect(onServer()).toBeUndefined());
    expect(small('milk')).not.toBeInTheDocument();
  });

  it.each([...waysOut, ['"Save"', async () => user.click(await button('Save'))] as const])(
    'is kept when the dialog is closed by %s before it was made smaller',
    async (_, leave) => {
      const finish = holdPhotos();
      const dialog = await editor('milk');
      pick('the camera');
      expect(await dialog.findByText('Making the picture smaller…')).toBeInTheDocument();
      expect(dialog.getByRole('button', { name: 'Take a picture' })).toBeDisabled();
      await leave();
      await noDialog();
      expect(onServer()).toBeUndefined();
      finish();
      expect(await screen.findByText(kept)).toBeInTheDocument();
      await waitFor(() => expect(onServer()).toEqual(jpegBytes(9)));
    },
  );

  it('goes to its own list when another one is opened before it was made smaller', async () => {
    const otherId = '354aff23-20dd-4438-a07c-1569d28eb70e';
    gateway.checkme.seed(otherId, ['nails']);
    const finish = holdPhotos();
    await editor('milk');
    pick('the camera');
    await screen.findByText('Making the picture smaller…');
    act(() => void (window.location.hash = `#/l/${otherId}`));
    await item('nails');
    finish();
    await waitFor(() => expect(onServer()).toEqual(jpegBytes(9)));
  });

  it('is undone: the earlier one comes back, also after a removal', async () => {
    let dialog = await editor('milk');
    pick('the camera');
    await dialog.findByText(kept);
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    await noDialog();
    expect(screen.queryByText(kept)).not.toBeInTheDocument();
    await waitFor(() => expect(onServer()).toEqual(jpegBytes(1)));

    dialog = await editor('milk');
    pick('this device');
    await dialog.findByText(kept);
    await waitFor(() => expect(onServer()).toEqual(jpegBytes(2)));
    await user.click(dialog.getByRole('button', { name: 'Undo' }));
    expect(await dialog.findByText('The last change to the picture of milk is undone.')).toBeInTheDocument();
    await waitFor(() => expect(onServer()).toEqual(jpegBytes(1)));

    await user.click(dialog.getByRole('button', { name: 'Remove picture' }));
    await dialog.findByText('The picture of milk is removed.');
    await waitFor(() => expect(onServer()).toBeUndefined());
    await user.click(dialog.getByRole('button', { name: 'Undo' }));
    expect(await dialog.findByRole('img', { name: 'Picture of milk' })).toBeInTheDocument();
    await waitFor(() => expect(onServer()).toEqual(jpegBytes(1)));
  });

  it('has no undo when the earlier one cannot be loaded, and says so', async () => {
    gateway.checkme.givePicture(sharedId, 'bread', jpegBytes(7));
    const { picture } = gateway.checkme.items(sharedId)[1];
    for (let i = 0; i < 5; i += 1) {
      gateway.checkme.fail('GET', new RegExp(picture as string), 503);
    }
    await act(async () => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(small('bread')).toBeInTheDocument());
    const dialog = await editor('bread');
    pick('the camera');
    const text = 'The picture of bread is saved. The earlier one could not be loaded, so it cannot be brought back.';
    expect(await dialog.findByText(text)).toBeInTheDocument();
    expect(dialog.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });
});

describe('a name or an amount that was typed and not saved', () => {
  const asks = () => screen.findByRole('alertdialog', { name: 'Save the changes?' });
  const type = async (label: string, text: string) => {
    const dialog = await editor('milk');
    await user.type(dialog.getByLabelText(label), text);
    return dialog;
  };
  beforeEach(async () => {
    openPage('');
    await add('milk');
  });

  it.each(waysOut.filter(([name]) => name !== '"Cancel"'))('is asked about on %s, and saved', async (_, leave) => {
    await type('Name', ' oat');
    await leave();
    await user.click(within(await asks()).getByRole('button', { name: 'Save' }));
    await noDialog();
    expect(await item('milk oat')).toBeInTheDocument();
  });

  it('is dropped on request, and the picture is not', async () => {
    const dialog = await type('Quantity', '2');
    pick('the camera');
    await dialog.findByText(kept);
    await tapBeside();
    await user.click(within(await asks()).getByRole('button', { name: 'Do not save' }));
    await noDialog();
    expect(await item('milk')).toBeInTheDocument();
    expect(small('milk')).toBeInTheDocument();
  });

  it('can be gone on with, and Back asks each time', async () => {
    const dialog = await type('Name', ' oat');
    for (const goOn of [async () => user.click(await button('Keep editing')), back]) {
      await back();
      await asks();
      await goOn();
      await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
      expect(dialog.getByLabelText('Name')).toHaveValue('milk oat');
    }
  });

  it('stays in the dialog when it cannot be saved', async () => {
    const dialog = await type('Quantity', 'two');
    await back();
    await user.click(within(await asks()).getByRole('button', { name: 'Save' }));
    expect(await dialog.findByText('Use a number with up to 3 decimals.')).toBeInTheDocument();
  });

  it('is no question when it is the same again, nor after "Cancel"', async () => {
    const dialog = await type('Name', 'x{Backspace}');
    await tapBeside();
    await noDialog();
    expect(dialog.queryByRole('alertdialog')).not.toBeInTheDocument();
    await type('Name', ' oat');
    await user.click(await button('Cancel'));
    await noDialog();
    expect(await item('milk')).toBeInTheDocument();
  });
});

describe('a page that ends while the camera is open', () => {
  const lost = 'The picture did not arrive, because the page was loaded again meanwhile. Take or choose it again.';
  const start = async () => {
    const page = openPage('');
    await add('milk');
    await add('bread');
    return page;
  };

  /** A reload does not close the dialog first, as `close` does. */
  const reload = async (page: ReturnType<typeof openPage>) => {
    page.close();
    await waitFor(() => expect(window.history.state).toBeNull());
    return openPage();
  };

  it.each(['Take a picture', 'Choose a picture'])('opens the item again and says that the picture is lost ("%s")', async (way) => {
    const page = await start();
    await user.click((await editor('milk')).getByRole('button', { name: way }));
    await reload(page);
    const dialog = within(await screen.findByRole('dialog', { name: 'Edit item' }));
    expect(dialog.getByLabelText('Name')).toHaveValue('milk');
    expect(dialog.getByText(lost)).toBeInTheDocument();
    pick('the camera');
    await dialog.findByText(kept);
    expect(dialog.queryByText(lost)).not.toBeInTheDocument();
  });

  it('says so too when the picture was being made smaller, also with the dialog closed', async () => {
    const page = await start();
    holdPhotos();
    await user.click((await editor('milk')).getByRole('button', { name: 'Take a picture' }));
    pick('the camera');
    await screen.findByText('Making the picture smaller…');
    await tapBeside();
    await noDialog();
    await reload(page);
    expect(await screen.findByText(lost)).toBeInTheDocument();
  });

  it.each([
    ['the picture has arrived', async () => (pick('the camera'), screen.findByText(kept))],
    ['the camera was closed without one', async () => fireEvent(screen.getByLabelText('Picture from the camera'), new Event('cancel'))],
    ['the dialog was closed', async () => (await tapBeside(), noDialog())],
  ])('opens nothing when %s', async (_, end) => {
    const page = await start();
    await user.click((await editor('milk')).getByRole('button', { name: 'Take a picture' }));
    expect(sessionStorage).toHaveLength(1);
    await end();
    await waitFor(() => expect(sessionStorage).toHaveLength(0));
    await reload(page);
    await item('milk');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('on a list others have too', () => {
  it('only what was drawn anew is sent, not the file of the camera', async () => {
    gateway.checkme.seed(sharedId, ['milk']);
    openPage(`#/l/${sharedId}`);
    await item('milk');
    await give('milk');
    await waitFor(() => expect(gateway.checkme.pictureOf(sharedId, 'milk')).toEqual(jpegBytes(1)));
  });

  it('one that cannot be loaded shows as soon as the connection is back; one that is gone shows as none', async () => {
    gateway.checkme.seed(sharedId, ['milk', 'bread']);
    gateway.checkme.givePicture(sharedId, 'milk', jpegBytes(1));
    gateway.checkme.givePicture(sharedId, 'bread', jpegBytes(2));
    const breadId = gateway.checkme.items(sharedId)[1].picture as string;
    gateway.checkme.fail('GET', new RegExp(`pictures/(?!${breadId})`), 503);
    gateway.checkme.fail('GET', new RegExp(breadId), 404);
    openPage(`#/l/${sharedId}`);
    await item('milk');
    await waitFor(() => expect(small('bread')).not.toBeInTheDocument());
    await user.click(small('milk') as HTMLElement);
    const large = within(await screen.findByRole('dialog', { name: 'milk' }));
    expect(await large.findByText('The picture cannot be loaded now. It shows here as soon as the server can be reached.')).toBeInTheDocument();
    act(() => void window.dispatchEvent(new Event('online')));
    expect(await large.findByRole('img', { name: 'Picture of milk' })).toBeInTheDocument();
    expect(pictureCalls()).toEqual(['GET', 'GET', 'GET']);
  });

  it('is loaded only once its row comes near the screen', async () => {
    let comeNear = (): void => {};
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(tell: (entries: { isIntersecting: boolean }[]) => void) {
          comeNear = () => tell([{ isIntersecting: true }]);
        }
        observe(): void {}
        disconnect(): void {}
      },
    );
    gateway.checkme.seed(sharedId, ['milk']);
    gateway.checkme.givePicture(sharedId, 'milk', jpegBytes(1));
    const page = openPage(`#/l/${sharedId}`);
    await item('milk');
    await act(() => page.account.sendUnsent());
    expect(pictureCalls()).toEqual([]);
    act(() => comeNear());
    await waitFor(() => expect(small('milk')?.querySelector('img')).toBeInTheDocument());
    expect(pictureCalls()).toEqual(['GET']);
  });

  it('says that the list has no room for one, until it was read', async () => {
    gateway.checkme.seed(sharedId, ['milk']);
    gateway.checkme.maxPictureBytes = 0;
    openPage(`#/l/${sharedId}`);
    await item('milk');
    const dialog = await editor('milk');
    pick('the camera');
    const text = 'This list has no room for more pictures. Not saved: the picture of milk. Remove other pictures, then add it again.';
    expect(await dialog.findByText(text)).toBeInTheDocument();
    expect(dialog.queryByText(kept)).not.toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    await noDialog();
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByText(kept)).not.toBeInTheDocument();
    expect(small('milk')).not.toBeInTheDocument();
    await user.click(await button('Close'));
    expect(screen.queryByText(text)).not.toBeInTheDocument();
  });

  it('nothing of it is left on the device after signing out', async () => {
    const home = gateway.household('Home', ['Ana']);
    gateway.list(sharedId, home, ['milk']);
    await signInAs('Ana');
    await user.click(await screen.findByRole('link', { name: /^Groceries/ }));
    await item('milk');
    await give('milk');
    await waitFor(() => expect(gateway.checkme.pictureIds(sharedId)).toHaveLength(1));
    const databases = async () => (await indexedDB.databases()).map((x) => x.name ?? '').filter((x) => x.startsWith('checkme-pictures@'));
    expect(await databases()).toHaveLength(1);
    await choose('Sign out');
    await confirm('Sign out');
    await signInButton();
    await waitFor(async () => expect(await databases()).toEqual([]));
  });
});

it.each([
  ['bg', 'Редактирай milk', 'Направи снимка', 'Избери снимка', 'Премахни снимката', 'Снимка от камерата', 'Запази', 'Покажи снимката на milk'],
  ['es', 'Editar milk', 'Hacer una foto', 'Elegir una foto', 'Quitar la foto', 'Foto de la cámara', 'Guardar', 'Ver la foto de milk'],
])('is worded in %s', async (language, edit, take, chooseOne, remove, fromCamera, save, show) => {
  localStorage.setItem(languageKey, language);
  gateway.checkme.seed(sharedId, ['milk']);
  openPage(`#/l/${sharedId}`);
  await user.click(await button(edit));
  await button(take);
  await button(chooseOne);
  fireEvent.change(screen.getByLabelText(fromCamera), { target: { files: [cameraFile()] } });
  await button(remove);
  await user.click(await button(save));
  expect(await button(show)).toBeInTheDocument();
});

describe('an item added again under a name the list has had', () => {
  const words = {
    en: ['Edit milk', 'Remove', 'Add or search', 'There is an earlier picture of milk.', 'Use it', 'Show the picture of milk'],
    bg: ['Редактирай milk', 'Премахни', 'Добави/търси', 'Има предишна снимка на milk.', 'Използвай я', 'Покажи снимката на milk'],
    es: ['Editar milk', 'Quitar', 'Añadir o buscar', 'Hay una foto anterior de milk.', 'Usarla', 'Ver la foto de milk'],
  } as const;
  const onServer = () => gateway.checkme.pictureOf(sharedId, 'milk');
  /** Milk with a picture is removed and added again. */
  const addAgain = async ([edit, remove, field, , , show]: (typeof words)[keyof typeof words] = words.en) => {
    gateway.checkme.seed(sharedId, ['milk']);
    gateway.checkme.givePicture(sharedId, 'milk', jpegBytes(5));
    openPage(`#/l/${sharedId}`);
    await waitFor(async () => expect((await button(show)).querySelector('img')).toBeInTheDocument());
    await user.click(await button(edit));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: remove }));
    await noDialog();
    await waitFor(() => expect(gateway.checkme.pictureIds(sharedId)).toEqual([]));
    await user.type(await screen.findByLabelText(field), 'milk{Enter}');
  };

  it.each(['en', 'bg', 'es'] as const)('offers the earlier picture, in %s, and takes it only on a tap', async (language) => {
    localStorage.setItem(languageKey, language);
    await addAgain(words[language]);
    const [, , , text, use, show] = words[language];
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: show })).not.toBeInTheDocument();
    expect(onServer()).toBeUndefined();
    await user.click(await button(use));
    await waitFor(() => expect(onServer()).toEqual(jpegBytes(5))); // as it was, not drawn anew
    expect(await button(show)).toBeInTheDocument();
    expect(screen.queryByText(text)).not.toBeInTheDocument();
    expect(drawn).toEqual([]);
  });

  it('has the offer in its dialog too, after it was closed on the list, until it has a picture', async () => {
    await addAgain();
    const text = words.en[3];
    await screen.findByText(text);
    await user.click(await button('Close'));
    await waitFor(() => expect(screen.queryByText(text)).not.toBeInTheDocument());
    const dialog = await editor('milk');
    expect(await dialog.findByText(text)).toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Use it' }));
    expect(await dialog.findByText(kept)).toBeInTheDocument();
    expect(dialog.queryByText(text)).not.toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(onServer()).toBeUndefined());
  });

  it('has none on a list of this device only', async () => {
    openPage('');
    await add('milk');
    await give('milk');
    await user.click((await editor('milk')).getByRole('button', { name: 'Remove' }));
    await noDialog();
    await add('milk');
    const dialog = await editor('milk');
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 50))));
    expect(dialog.queryByText(words.en[3])).not.toBeInTheDocument();
  });

  it('has none in a build without photo recognition', async () => {
    vi.stubGlobal('__FEATURE_RECOGNITION__', false);
    await addAgain();
    await item('milk');
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 50))));
    expect(screen.queryByText(words.en[3])).not.toBeInTheDocument();
  });
});
