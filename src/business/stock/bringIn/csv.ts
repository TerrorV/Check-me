// Reads what a spreadsheet gives away: a CSV file, in whatever letters and with whatever separator that program wrote it, or
// cells that were copied and pasted.

/** `utf-16le` is what Excel calls "Unicode text"; the other two are what it writes as plain CSV in Bulgaria and in Spain. */
export const encodings = ['utf-8', 'windows-1251', 'windows-1252', 'utf-16le'] as const;
export type Encoding = (typeof encodings)[number];

export const separators = [';', ',', '\t'] as const;
export type Separator = (typeof separators)[number];

const startsWith = (bytes: Uint8Array, ...start: readonly number[]): boolean => start.every((byte, i) => bytes[i] === byte);

/** A workbook of Excel (.xlsx, .ods, or the old .xls) and not text. */
export const isWorkbook = (bytes: Uint8Array): boolean => startsWith(bytes, 0x50, 0x4b, 0x03, 0x04) || startsWith(bytes, 0xd0, 0xcf, 0x11, 0xe0);

/**
 * Bytes that are no UTF-8 are from Windows, which does not say from which one. In Cyrillic nearly every letter is above
 * 0xBF, so they stand beside each other; in Spanish an accented one stands between plain letters.
 */
function isCyrillic(bytes: Uint8Array): boolean {
  let [together, alone] = [0, 0];
  bytes.forEach((byte, i) => {
    if (byte >= 0xc0) {
      if ((bytes[i - 1] ?? 0) >= 0xc0 || (bytes[i + 1] ?? 0) >= 0xc0) {
        together += 1;
      } else {
        alone += 1;
      }
    }
  });
  return together > alone;
}

/** Which letters these bytes are most likely in. */
export function guessEncoding(bytes: Uint8Array): Encoding {
  if (startsWith(bytes, 0xff, 0xfe)) {
    return 'utf-16le';
  }
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return 'utf-8';
  } catch {
    return isCyrillic(bytes) ? 'windows-1251' : 'windows-1252';
  }
}

export const decode = (bytes: Uint8Array, encoding: Encoding): string => new TextDecoder(encoding).decode(bytes);

export interface CsvLine {
  /** Its number in the file, from 1 on, as a spreadsheet counts: one with a line break in a cell is one. */
  readonly line: number;
  readonly cells: readonly string[];
}

/** The lines with something in them. As RFC 4180 has it: a cell in quotes may have separators, line breaks and doubled quotes in it. */
export function parseCsv(text: string, separator: Separator): CsvLine[] {
  const lines: CsvLine[] = [];
  let cells: string[] = [];
  let line = 1;
  let at = 0;
  const endLine = (): void => {
    if (cells.some((cell) => cell !== '')) {
      lines.push({ line, cells });
    }
    cells = [];
    line += 1;
  };
  while (at < text.length) {
    let cell = '';
    const quoted = text[at] === '"' ? /"((?:[^"]|"")*)"/y : null;
    if (quoted !== null) {
      quoted.lastIndex = at;
      const found = quoted.exec(text);
      // One that is never closed is no quote, such as in `"Best" flour` or 5" of pipe.
      if (found !== null) {
        cell = found[1].replaceAll('""', '"');
        at = quoted.lastIndex;
      }
    }
    const start = at;
    while (at < text.length && text[at] !== separator && text[at] !== '\n' && text[at] !== '\r') {
      at += 1;
    }
    cells.push((cell + text.slice(start, at)).trim());
    if (text[at] === separator) {
      at += 1;
      if (at === text.length) {
        cells.push('');
      }
      continue;
    }
    at += text.startsWith('\r\n', at) ? 2 : 1;
    endLine();
  }
  if (cells.length > 0) {
    endLine();
  }
  return lines;
}

/** Excel writes and reads this first line: which separator follows. */
const saysSeparator = /^\uFEFF?"?sep=([;,\t])"?\r?\n/i;

/** The separator that gives the most lines the same number of cells; when two do, the one that is no decimal sign as well. */
export function guessSeparator(text: string): Separator {
  const said = saysSeparator.exec(text)?.[1];
  if (said !== undefined) {
    return said as Separator;
  }
  const sample = text.slice(0, 20_000);
  const shareOf = (separator: Separator): number => {
    const counts = parseCsv(sample, separator).slice(0, 50).map(({ cells }) => cells.length);
    const times = new Map<number, number>();
    counts.filter((count) => count > 1).forEach((count) => times.set(count, (times.get(count) ?? 0) + 1));
    return Math.max(0, ...times.values()) / Math.max(1, counts.length);
  };
  const [best] = (['\t', ';', ','] as const).map((separator) => ({ separator, share: shareOf(separator) })).sort((a, b) => b.share - a.share);
  return best.share === 0 ? ';' : best.separator;
}

/** The lines of a file, without the one that only names the separator. */
export function readLines(text: string, separator: Separator): CsvLine[] {
  const said = saysSeparator.test(text);
  return parseCsv(text.replace(/^\uFEFF/, ''), separator).filter(({ line }) => !said || line > 1);
}
