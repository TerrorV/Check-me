// A spreadsheet on its way in: the file or the pasted cells, how they are read, and which column is what.
import { decode, guessEncoding, guessSeparator, isWorkbook, readLines, type CsvLine, type Encoding, type Separator } from './csv';
import { guessColumns, guessHeading, type Columns } from './columns';

export interface Sheet {
  /** Of the file; null for pasted cells. */
  readonly name: string | null;
  /** Null for pasted cells, whose letters are right already. */
  readonly bytes: Uint8Array | null;
  readonly encoding: Encoding;
  readonly text: string;
  readonly separator: Separator;
  readonly lines: readonly CsvLine[];
  readonly hasHeading: boolean;
  readonly columns: Columns;
}

export const maxBytes = 5 * 1024 * 1024;

const withLines = (sheet: Pick<Sheet, 'name' | 'bytes' | 'encoding' | 'text' | 'separator'>): Sheet => {
  const lines = readLines(sheet.text, sheet.separator);
  const hasHeading = guessHeading(lines);
  return { ...sheet, lines, hasHeading, columns: guessColumns(lines, hasHeading) };
};

export const fromText = (text: string): Sheet => withLines({ name: null, bytes: null, encoding: 'utf-8', text, separator: guessSeparator(text) });

/** What is wrong with a file before anything of it is read as text. */
export type FileProblem = 'tooLarge' | 'workbook' | 'unreadable';

export async function fromFile(file: File): Promise<Sheet | FileProblem> {
  if (file.size > maxBytes) {
    return 'tooLarge';
  }
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return 'unreadable'; // it was moved or changed since
  }
  if (isWorkbook(bytes)) {
    return 'workbook';
  }
  const encoding = guessEncoding(bytes);
  const text = decode(bytes, encoding);
  return withLines({ name: file.name, bytes, encoding, text, separator: guessSeparator(text) });
}

/** The user knows the letters better. */
export function withEncoding(sheet: Sheet, encoding: Encoding): Sheet {
  const read = sheet.bytes === null ? sheet : withLines({ ...sheet, encoding, text: decode(sheet.bytes, encoding) });
  return { ...read, encoding };
}

export const withSeparator = (sheet: Sheet, separator: Separator): Sheet => withLines({ ...sheet, separator });

export const withHeading = (sheet: Sheet, hasHeading: boolean): Sheet => ({ ...sheet, hasHeading });

/** How many columns there are. */
export const widthOf = ({ lines }: Sheet): number => lines.reduce((most, { cells }) => Math.max(most, cells.length), 0);

/** The first few things that a column says. */
export const examplesOf = ({ lines, hasHeading }: Sheet, column: number): readonly string[] =>
  [...new Set((hasHeading ? lines.slice(1) : lines).slice(0, 50).map(({ cells }) => cells[column] ?? ''))].filter((cell) => cell !== '').slice(0, 3);
