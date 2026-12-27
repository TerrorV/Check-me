/// <reference lib="dom" />
import type { Page } from '@playwright/test';

// A photo as a phone makes it: held upright, so stored lying on its side with a note to turn it, and with the camera's
// name, the time and the place in its Exif data.

export const cameraMaker = 'SecretCameraMaker';
export const takenAt = '2026:12:24 18:30:00';
/** 42° 41' 51.72" N, as the file has it: three fractions of 32 bits each. */
const latitude: readonly [number, number][] = [
  [42, 1],
  [41, 1],
  [5172, 100],
];
const longitude: readonly [number, number][] = [
  [23, 1],
  [19, 1],
  [1932, 100],
];

const fractions = (values: readonly [number, number][]): Buffer => {
  const bytes = Buffer.alloc(values.length * 8);
  values.forEach(([top, bottom], i) => {
    bytes.writeUInt32LE(top, i * 8);
    bytes.writeUInt32LE(bottom, i * 8 + 4);
  });
  return bytes;
};
/** The place as bytes, to look for in a file. */
export const placeBytes: readonly Buffer[] = [fractions(latitude), fractions(longitude)];

type Field = readonly [tag: number, type: number, count: number, value: Buffer];

/** One directory of a TIFF file at this offset: values of more than 4 bytes follow it. */
function directory(offset: number, fields: readonly Field[]): Buffer {
  const head = Buffer.alloc(2 + fields.length * 12 + 4);
  head.writeUInt16LE(fields.length, 0);
  const values: Buffer[] = [];
  let next = offset + head.length;
  fields.forEach(([tag, type, count, value], i) => {
    const at = 2 + i * 12;
    head.writeUInt16LE(tag, at);
    head.writeUInt16LE(type, at + 2);
    head.writeUInt32LE(count, at + 4);
    if (value.length <= 4) {
      value.copy(head, at + 8);
    } else {
      head.writeUInt32LE(next, at + 8);
      const padded = Buffer.concat([value, Buffer.alloc(value.length % 2)]);
      values.push(padded);
      next += padded.length;
    }
  });
  return Buffer.concat([head, ...values]);
}

function exif(): Buffer {
  const text = (value: string): Buffer => Buffer.from(`${value}\0`, 'latin1');
  const short = (value: number): Buffer => Buffer.from([value, 0]);
  const long = (value: number): Buffer => {
    const bytes = Buffer.alloc(4);
    bytes.writeUInt32LE(value);
    return bytes;
  };
  const main = (gpsAt: number): Buffer =>
    directory(8, [
      [0x010f, 2, cameraMaker.length + 1, text(cameraMaker)],
      [0x0112, 3, 1, short(6)], // to be turned a quarter clockwise
      [0x0132, 2, takenAt.length + 1, text(takenAt)],
      [0x8825, 4, 1, long(gpsAt)],
    ]);
  const gpsAt = 8 + main(0).length;
  const gps = directory(gpsAt, [
    [1, 2, 2, text('N')],
    [2, 5, 3, fractions(latitude)],
    [3, 2, 2, text('E')],
    [4, 5, 3, fractions(longitude)],
  ]);
  return Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), Buffer.from('II*\0', 'latin1'), long(8), main(gpsAt), gps]);
}

/** What the browser itself makes of a coloured area: nothing of a camera can be in it. */
export async function plainJpeg(page: Page, colour: string, width: number, height: number): Promise<Buffer> {
  const base64 = await page.evaluate(
    ([fill, w, h]) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext('2d') as CanvasRenderingContext2D;
      context.fillStyle = fill;
      context.fillRect(0, 0, w, h);
      return canvas.toDataURL('image/jpeg').split(',')[1];
    },
    [colour, width, height] as const,
  );
  return Buffer.from(base64, 'base64');
}

/** A JPEG of this colour, `width` x `height` as it is stored; on screen it is the other way round. */
export async function cameraPhoto(page: Page, colour: string, width = 4000, height = 3000): Promise<Buffer> {
  const plain = await plainJpeg(page, colour, width, height);
  const data = exif();
  const segment = Buffer.concat([Buffer.from([0xff, 0xe1, (data.length + 2) >> 8, (data.length + 2) & 0xff]), data]);
  return Buffer.concat([plain.subarray(0, 2), segment, plain.subarray(2)]);
}

/** A JPEG's size as it is stored, and its segments with application data or a comment, such as 0xe1 with Exif data. */
export function readJpeg(bytes: Buffer): { readonly segments: readonly { readonly marker: number; readonly data: string }[]; readonly width: number; readonly height: number } {
  const segments: { marker: number; data: string }[] = [];
  let [width, height] = [0, 0];
  for (let at = 2; bytes[at] === 0xff && bytes[at + 1] !== 0xda; at += 2 + bytes.readUInt16BE(at + 2)) {
    const marker = bytes[at + 1];
    if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) {
      segments.push({ marker, data: bytes.toString('latin1', at + 4, at + 2 + bytes.readUInt16BE(at + 2)) });
    }
    if (marker >= 0xc0 && marker <= 0xc2) {
      height = bytes.readUInt16BE(at + 5);
      width = bytes.readUInt16BE(at + 7);
    }
  }
  return { segments, width, height };
}
