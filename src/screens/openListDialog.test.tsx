// The open-list dialog's QR code (CM-088). Its text field is tested with the whole app in App.test.tsx.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LanguageProvider } from '../i18n/LanguageProvider';
import { languageKey } from '../i18n/languages';
import { shareLink } from '../routing/shareLink';
import { readQrCode } from '../test/readQrCode';
import { OpenListDialog } from './OpenListDialog';

const listId = '254aff23-20dd-4438-a07c-1569d28eb70e';

function renderDialog(currentLink: string | null) {
  return render(
    <LanguageProvider>
      <OpenListDialog currentLink={currentLink} onOpen={() => undefined} onClose={() => undefined} />
    </LanguageProvider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'sendBeacon');
});

describe('the QR code of the open list', () => {
  it.each([
    shareLink(listId),
    shareLink(listId, { origin: 'https://checkme.example', pathname: '/' }),
    shareLink(listId, { origin: 'https://lists.a-rather-long-name.checkme.example:8443', pathname: '/shopping/list/' }),
  ])('holds exactly the share link %s, which stays as text', async (link) => {
    renderDialog(link);

    const code = await screen.findByRole('img', { name: 'QR code with the link to this list' });
    expect(await readQrCode(code)).toEqual([link]);
    expect(screen.getByTestId('share-link').textContent).toBe(link);
  });

  it('has four light modules on every side', async () => {
    renderDialog(shareLink(listId));

    const code = await screen.findByRole('img');
    const size = Number(code.getAttribute('viewBox')?.split(' ')[2]);
    const runs = [...(code.querySelector('path')?.getAttribute('d') ?? '').matchAll(/M(\d+) (\d+)h(\d+)/g)].map((m) => ({
      left: Number(m[1]),
      row: Number(m[2]),
      right: Number(m[1]) + Number(m[3]),
    }));
    expect(Math.min(...runs.map((x) => x.left))).toBe(4);
    expect(Math.min(...runs.map((x) => x.row))).toBe(4);
    expect(Math.max(...runs.map((x) => x.right))).toBe(size - 4);
    expect(Math.max(...runs.map((x) => x.row)) + 1).toBe(size - 4);
  });

  it('is drawn without a network request', async () => {
    const request = vi.fn(() => {
      throw new Error('no requests');
    });
    vi.stubGlobal('fetch', request);
    vi.stubGlobal('Image', request);
    vi.stubGlobal('WebSocket', request);
    vi.stubGlobal('EventSource', request);
    vi.spyOn(XMLHttpRequest.prototype, 'open').mockImplementation(request);
    // jsdom has none.
    Object.defineProperty(navigator, 'sendBeacon', { value: request, configurable: true });

    renderDialog(shareLink(listId));
    await screen.findByRole('img');

    expect(request).not.toHaveBeenCalled();
    // Nor does the page get anything a browser would load by itself.
    const loading = 'img, image, use, iframe, object, embed, script, link, [src], [href], [style*="url("]';
    expect(document.body.querySelectorAll(loading)).toHaveLength(0);
  });

  it('is not there while no list is open', async () => {
    renderDialog(null);

    expect(await screen.findByRole('textbox', { name: 'List ID or share link' })).toHaveFocus();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('leaves the field without focus, so that no keyboard covers the code', async () => {
    renderDialog(shareLink(listId));

    expect(await screen.findByRole('textbox', { name: 'List ID or share link' })).not.toHaveFocus();
  });

  it.each([
    ['bg', 'QR код с връзката към този списък', 'Сканирай кода с друг телефон, за да отвориш списъка на него.'],
    ['es', 'Código QR con el enlace de esta lista', 'Escanea el código con otro móvil para abrir la lista en él.'],
  ])('is described in %s', async (language, name, hint) => {
    localStorage.setItem(languageKey, language);
    renderDialog(shareLink(listId));

    expect(await screen.findByRole('img', { name })).toBeInTheDocument();
    expect(screen.getByText(hint)).toBeInTheDocument();
  });
});
