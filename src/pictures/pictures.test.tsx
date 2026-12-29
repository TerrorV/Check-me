// The picture of an item on screen (CM-104, PLAN.md D24): the whole app with the real stores on IndexedDB and a fake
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

  it('is chosen, replaced and removed; nothing changes before Save', async () => {
    openPage('');
    await add('milk');
    let dialog = await editor('milk');
    expect(dialog.queryByRole('button', { name: 'Remove picture' })).not.toBeInTheDocument();
    pick('this device');
    await dialog.findByRole('img');
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    await noDialog();
    expect(small('milk')).not.toBeInTheDocument();

    await give('milk');
    const first = small('milk')?.querySelector('img')?.src;
    dialog = await editor('milk');
    await dialog.findByRole('img');
    await user.click(dialog.getByRole('button', { name: 'Remove picture' }));
    expect(dialog.queryByRole('img')).not.toBeInTheDocument();
    pick('this device'); // after all
    await dialog.findByRole('img');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    await noDialog();
    await waitFor(() => expect(small('milk')?.querySelector('img')).toBeInTheDocument());
    expect(small('milk')?.querySelector('img')?.src).not.toBe(first);

    dialog = await editor('milk');
    await user.click(await dialog.findByRole('button', { name: 'Remove picture' }));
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

  it('cannot be left out by saving while it is made smaller', async () => {
    let finish = (): void => {};
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementationOnce((done) => {
      finish = () => done(new Blob([jpegBytes(1)], { type: 'image/jpeg' }));
    });
    openPage('');
    await add('milk');
    const dialog = await editor('milk');
    pick('the camera');
    expect(await dialog.findByText('Making the picture smaller…')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.type(dialog.getByLabelText('Name'), '{Enter}');
    act(() => finish());
    await dialog.findByRole('img');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    await noDialog();
    expect(small('milk')).toBeInTheDocument();
  });

  it('that the device has no space for is not lost silently', async () => {
    openPage('');
    await add('milk');
    const dialog = await editor('milk');
    pick('the camera');
    await dialog.findByRole('img');
    const { put } = IDBObjectStore.prototype;
    const full = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === 'pictures') {
        throw new DOMException('full', 'QuotaExceededError');
      }
      return put.apply(this, args);
    });
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(await dialog.findByText('The picture could not be saved on this device. It may have no space left.')).toBeInTheDocument();
    full.mockRestore();
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    await noDialog();
    await waitFor(() => expect(small('milk')?.querySelector('img')).toBeInTheDocument());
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
    await dialog.findByRole('img');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    const text = 'This list has no room for more pictures. Not saved: the picture of milk. Remove other pictures, then add it again.';
    expect(await screen.findByText(text)).toBeInTheDocument();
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
