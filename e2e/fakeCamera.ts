import { closeSync, openSync, writeSync } from 'node:fs';

// A video for Chromium's fake camera (--use-file-for-fake-video-capture): EAN-13 barcodes or given pictures shown one
// after the other, as raw Y4M, so no picture or video tool is needed. Chromium plays it in a loop.

export const width = 640;
export const height = 480;
/** Of a video that is a picture in more detail, for a photo. */
const large = { width: 2592, height: 1944 };
const framesPerSecond = 5;
const modulePixels = 4;

// EAN-13: the first digit says which of the next six use the G code; the last six use the R code.
const leftCodes = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const parities = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const invert = (code: string): string => [...code].map((bit) => (bit === '1' ? '0' : '1')).join('');
const reverse = (code: string): string => [...code].reverse().join('');

/** The 95 modules of the code, 1 for a bar. */
function modules(barcode: string): string {
  const digits = [...barcode].map(Number);
  const left = digits.slice(1, 7).map((digit, i) => {
    const code = leftCodes[digit];
    return parities[digits[0]][i] === 'L' ? code : reverse(invert(code));
  });
  const right = digits.slice(7).map((digit) => invert(leftCodes[digit]));
  return `101${left.join('')}01010${right.join('')}101`;
}

/** One grey-scale frame: the given picture, the barcode in the middle of a white picture, or only white. */
function frame({ barcode, picture }: Scene): Buffer {
  const pixels = Buffer.alloc((width * height * 3) / 2, 128);
  if (picture !== undefined) {
    // Video brightness goes from 16 (black) to 235 (white).
    picture.forEach((grey, i) => (pixels[i] = 16 + Math.round((grey * 219) / 255)));
    return pixels;
  }
  pixels.fill(235, 0, width * height);
  if (barcode !== null) {
    const bars = modules(barcode);
    const left = Math.floor((width - bars.length * modulePixels) / 2);
    for (let y = height / 4; y < (height * 3) / 4; y += 1) {
      [...bars].forEach((bar, i) => {
        if (bar === '1') {
          const start = y * width + left + i * modulePixels;
          pixels.fill(16, start, start + modulePixels);
        }
      });
    }
  }
  return pixels;
}

export interface Scene {
  /** 13 digits, or null for a picture without a barcode. */
  readonly barcode: string | null;
  /** Shown instead: `width` x `height` grey values from 0 to 255, row by row. */
  readonly picture?: readonly number[];
  readonly seconds: number;
}

/** A receipt of grey lines on a dark table, in the size a camera gives when it is asked for its best. */
export function writePhotoVideo(path: string): void {
  const pixels = Buffer.alloc((large.width * large.height * 3) / 2, 128);
  pixels.fill(70, 0, large.width * large.height);
  const fill = (grey: number, left: number, top: number, right: number, bottom: number): void => {
    for (let y = top; y < bottom; y += 1) {
      pixels.fill(grey, y * large.width + left, y * large.width + right);
    }
  };
  fill(225, 900, 150, 1700, 1800);
  for (let top = 250; top < 1700; top += 60) {
    fill(60, 960, top, 1200 + ((top * 7) % 180), top + 18);
    fill(60, 1540, top, 1640, top + 18);
  }
  const file = openSync(path, 'w');
  try {
    writeSync(file, `YUV4MPEG2 W${large.width} H${large.height} F${framesPerSecond}:1 Ip A1:1 C420jpeg\n`);
    for (let i = 0; i < 2; i += 1) {
      writeSync(file, 'FRAME\n');
      writeSync(file, pixels);
    }
  } finally {
    closeSync(file);
  }
}

export function writeCameraVideo(path: string, scenes: readonly Scene[]): void {
  const file = openSync(path, 'w');
  try {
    writeSync(file, `YUV4MPEG2 W${width} H${height} F${framesPerSecond}:1 Ip A1:1 C420jpeg\n`);
    for (const scene of scenes) {
      const pixels = frame(scene);
      for (let i = 0; i < scene.seconds * framesPerSecond; i += 1) {
        writeSync(file, 'FRAME\n');
        writeSync(file, pixels);
      }
    }
  } finally {
    closeSync(file);
  }
}
