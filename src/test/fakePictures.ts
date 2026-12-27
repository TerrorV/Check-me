// Pictures in the component tests. jsdom has neither pictures nor a canvas; what a real browser makes of a photo, and that
// nothing of the camera is left in it, is tested in e2e/pictures.e2e.ts.
import { vi } from 'vitest';

/** A small file the servers take for a JPEG, told apart by its last byte. */
export const jpegBytes = (n: number): Uint8Array<ArrayBuffer> => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, n]);

export const cameraFile = (name = 'photo.jpg'): File => new File(['Exif GPS 42.6977 23.3219', name], name, { type: 'image/jpeg' });

/**
 * Makes photos readable: the n-th one that is drawn becomes `jpegBytes(n)`. A file named *.txt is no picture. Gives the
 * sizes they were drawn at. End it with vi.unstubAllGlobals() and vi.restoreAllMocks().
 */
export function fakePictures(): { readonly drawn: string[] } {
  const drawn: string[] = [];
  const files = new Map<string, Blob>();
  let urls = 0;
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL: (blob: Blob) => {
        const url = `blob:${++urls}`;
        files.set(url, blob);
        return url;
      },
      revokeObjectURL: (url: string) => files.delete(url),
    }),
  );
  vi.stubGlobal(
    'Image',
    class {
      src = '';
      naturalWidth = 4000;
      naturalHeight = 3000;
      decode = async () => {
        const file = files.get(this.src);
        if (file instanceof File && file.name.endsWith('.txt')) {
          throw new DOMException('no', 'EncodingError');
        }
      };
    },
  );
  const context = { fillStyle: '', fillRect: () => {}, drawImage: () => {} };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as null);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done) {
    drawn.push(`${this.width}x${this.height}`);
    done(new Blob([jpegBytes(drawn.length)], { type: 'image/jpeg' }));
  });
  return { drawn };
}
