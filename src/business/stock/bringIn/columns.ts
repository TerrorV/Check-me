// Which column of a spreadsheet is what, and what a line of it says to InventoryService (INV-117).
import type { Unit } from '../../../store/types';
import { inBaseUnit } from '../../../inventory/shortage';
import type { ImportRow } from '../stockClient';
import type { CsvLine } from './csv';
import { guessDecimal, isAmbiguous, readNumber, readUnit, splitUnit, withoutCurrency, type DecimalSign } from './numbers';

export const fields = ['name', 'amount', 'unit', 'place', 'threshold', 'price'] as const;
export type Field = (typeof fields)[number];
const numeric = ['amount', 'threshold', 'price'] as const;

/** The position of the column that each is in; null: the spreadsheet does not say it. */
export type Columns = Readonly<Record<Field, number | null>>;

/** What a line says, as it is written there or as it was put right here. */
export type RowText = Readonly<Record<Field, string>>;

export interface DraftRow {
  /** Its number in the file. */
  readonly line: number;
  readonly text: RowText;
}

/** ` price ` is the whole word, ` pri` how one begins. In English, Bulgarian and Spanish, whatever the language of the portal is. */
const headings: Readonly<Record<Field, RegExp>> = {
  price: / (?:price|cost|цена|себестойност|precio|coste|costo)/,
  threshold: / (?:threshold|min|reorder|праг|мин|umbral|mín)/,
  place: / (?:place|location|shelf|storage|stored|warehouse|място|локация|рафт|lugar|ubicaci|almac|estante|sitio)| склад /,
  unit: / (?:unit|measure|uom|мярка|мерна|единица|unidad|medida)| (?:м ка|ед|ud) /,
  amount: / (?:amount|quantity|qty|count |stock|on hand|колич|кол|налич|cantidad|existencias|cant)| (?:к во|брой|бр) /,
  name: / (?:name|item|product|material|ingredient|article|description|име|наименование|продукт|материал|артикул|стока|суровин|съставка|описание|nombre|artículo|articulo|ingrediente|descripci)/,
};

/** What has the words of another column in it: what something sells for, its number, or what the price is for. */
const notThese = / (?:sell|sale|retail|продажн|venta|pvp|currency|валута|moneda|expir|barcode|баркод|sku|code|код|número|numero|number|номер|№|price unit)| (?:no|nr|id) /;

const heading = (cell: string): string =>
  ` ${cell
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}№]+/gu, ' ')
    .trim()} `;

const fieldOf = (cell: string): Field | null => {
  const text = heading(cell);
  return notThese.test(text) ? null : ((Object.keys(headings) as Field[]).find((field) => headings[field].test(text)) ?? null);
};

const isNumeric = (cell: string): boolean => readNumber(splitUnit(withoutCurrency(cell)).number, '.') !== null;

/** The first line has the names of the columns: a word for one of them, and no number. */
export function guessHeading(lines: readonly CsvLine[]): boolean {
  const [first, ...rest] = lines;
  if (first === undefined || first.cells.some(isNumeric)) {
    return false;
  }
  return first.cells.some((cell) => fieldOf(cell) !== null) || first.cells.some((_, i) => rest.length > 0 && rest.every(({ cells }) => isNumeric(cells[i] ?? '')));
}

/** By the names of the columns, else by what is in them: the first text is the name, the first number the amount. */
export function guessColumns(lines: readonly CsvLine[], hasHeading: boolean): Columns {
  const columns: Record<Field, number | null> = { name: null, amount: null, unit: null, place: null, threshold: null, price: null };
  const rows = (hasHeading ? lines.slice(1) : lines).slice(0, 50).map(({ cells }) => cells);
  if (hasHeading) {
    lines[0].cells.forEach((cell, i) => {
      const field = fieldOf(cell);
      if (field !== null) {
        columns[field] ??= i;
      }
    });
  }
  const width = Math.max(0, ...rows.map((cells) => cells.length));
  const free = (): number[] => Array.from({ length: width }, (_, i) => i).filter((i) => !Object.values(columns).includes(i) && !(hasHeading && notThese.test(heading(lines[0].cells[i] ?? ''))));
  const mostly = (i: number, is: (cell: string) => boolean): boolean => {
    const filled = rows.map((cells) => cells[i] ?? '').filter((cell) => cell !== '');
    return filled.length > 0 && filled.filter(is).length > filled.length / 2;
  };
  columns.unit ??= free().find((i) => mostly(i, (cell) => readUnit(cell) !== null)) ?? null;
  columns.name ??= free().find((i) => mostly(i, (cell) => !isNumeric(cell))) ?? null;
  if (!hasHeading) {
    columns.amount ??= free().find((i) => mostly(i, isNumeric)) ?? null;
  }
  return columns;
}

/** The lines with what the chosen columns say; one that says nothing there is left out. */
export function rowsOf(lines: readonly CsvLine[], hasHeading: boolean, columns: Columns): DraftRow[] {
  return (hasHeading ? lines.slice(1) : lines).flatMap(({ line, cells }) => {
    const text = Object.fromEntries(fields.map((field) => [field, columns[field] === null ? '' : (cells[columns[field]] ?? '')])) as Record<Field, string>;
    return fields.some((field) => text[field] !== '') ? [{ line, text }] : [];
  });
}

const numbersOf = (rows: readonly DraftRow[]): string[] => rows.flatMap(({ text }) => numeric.map((field) => text[field]).filter((cell) => cell !== ''));

/** One that can be read in two ways, such as 1.500, to ask about; null when there is none. */
export const ambiguousNumber = (rows: readonly DraftRow[]): string | null => numbersOf(rows).map((cell) => splitUnit(withoutCurrency(cell)).number).find(isAmbiguous) ?? null;

export const decimalOf = (rows: readonly DraftRow[], otherwise: DecimalSign): DecimalSign => guessDecimal(numbersOf(rows).map(withoutCurrency)) ?? otherwise;

/** What is wrong with a cell before InventoryService has seen it. */
export interface CellProblem {
  readonly field: Field;
  readonly reason: 'invalidNumber' | 'unknownUnit';
}

export interface ReadRow {
  readonly row: ImportRow;
  readonly problems: readonly CellProblem[];
}

/** In the row's unit, for an amount that is written with one of its own. */
function inUnit(text: string, unit: Unit, decimal: DecimalSign): number | null {
  const { number, unit: written } = splitUnit(text);
  const quantity = readNumber(number, decimal);
  const own = written === '' ? unit : readUnit(written);
  const converted = quantity === null || own === null ? null : inBaseUnit({ itemId: 0, quantity, unit: own }, { baseUnit: unit });
  return converted === null ? null : Math.round(converted * 1e9) / 1e9;
}

/** What to send of a row. A cell that cannot be read is not sent: the row is wrong then, whatever the server says about the rest. */
export function readRow({ text }: DraftRow, decimal: DecimalSign): ReadRow {
  const problems: CellProblem[] = [];
  const known = readUnit(text.unit);
  if (text.unit !== '' && known === null) {
    problems.push({ field: 'unit', reason: 'unknownUnit' });
  }
  // Without a column for it the amounts can have it: "500 g".
  const unit = text.unit !== '' ? known : (readUnit(splitUnit(text.amount).unit) ?? readUnit(splitUnit(text.threshold).unit));
  const numberOf = (field: 'amount' | 'threshold' | 'price'): number | undefined => {
    if (text[field] === '') {
      return undefined;
    }
    const value = field === 'price' ? readNumber(withoutCurrency(text.price), decimal) : inUnit(text[field], unit ?? 'pcs', decimal);
    // With an unknown unit nothing can be said about an amount that has one.
    if (value === null && !(field !== 'price' && unit === null && text.unit !== '')) {
      problems.push({ field, reason: 'invalidNumber' });
    }
    return value ?? undefined;
  };
  const [amount, threshold, price] = [numberOf('amount'), numberOf('threshold'), numberOf('price')];
  return {
    row: {
      name: text.name,
      ...(amount !== undefined && { amount }),
      ...(unit !== null && { unit }),
      ...(text.place !== '' && { place: text.place }),
      ...(threshold !== undefined && { threshold }),
      ...(price !== undefined && { price }),
    },
    problems,
  };
}
