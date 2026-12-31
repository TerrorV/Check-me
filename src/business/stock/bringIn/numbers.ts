// Numbers and units as people write them in a spreadsheet: "1,5", "1.500,25", "1 500", "500 g", "3 бр.", "2,40 €".
import type { Unit } from '../../../store/types';

export type DecimalSign = '.' | ',';

/** Three digits after the only sign there is: 1.500 is one and a half, or one thousand five hundred. */
export const isAmbiguous = (text: string): boolean => /^[+-]?[1-9]\d{0,2}[.,]\d{3}$/.test(text.trim());

/** Null for what is no number. `decimal` settles only what is ambiguous: 3.5 is three and a half whatever it says. */
export function readNumber(text: string, decimal: DecimalSign): number | null {
  const found = /^([+-]?)([\d.,\s'’]*\d[.,]?)$/.exec(text.trim());
  if (found === null) {
    return null;
  }
  const [, sign, digits] = found;
  // Spaces and apostrophes only part thousands.
  const plain = /^\d{1,3}(?:[\s'’]\d{3})+(?:[.,]\d*)?$/.test(digits) ? digits.replace(/[\s'’]/g, '') : digits;
  const marks = plain.match(/[.,]/g) ?? [];
  const last = marks.at(-1);
  const isDecimal = marks.length > 0 && (marks.some((mark) => mark !== last) ? true : marks.length > 1 ? false : isAmbiguous(plain) ? last === decimal : true);
  const cut = isDecimal ? plain.lastIndexOf(last as string) : plain.length;
  const whole = plain.slice(0, cut);
  const decimals = plain.slice(cut + 1);
  const isWhole = /^\d*$/.test(whole) || /^\d{1,3}(?:([.,])\d{3})(?:\1\d{3})*$/.test(whole);
  // The sign between the thousands is not the decimal sign too.
  if (!isWhole || !/^\d*$/.test(decimals) || (isDecimal && whole.includes(last as string))) {
    return null;
  }
  return Number(`${sign}${whole.replace(/\D/g, '') || '0'}.${decimals || '0'}`);
}

/** The sign most of these numbers have where it cannot be another one; null when none of them says. */
export function guessDecimal(cells: readonly string[]): DecimalSign | null {
  let commas = 0;
  for (const cell of cells) {
    const number = splitUnit(cell).number;
    if (isAmbiguous(number)) {
      continue;
    }
    const [comma, point] = [number.lastIndexOf(','), number.lastIndexOf('.')];
    if (readNumber(number, ',') !== null && comma !== point) {
      const isGrouped = (number.match(/[.,]/g)?.length ?? 0) > 1 && Math.min(comma, point) === -1;
      // 1.500.000 has no decimals, so its sign is the other one.
      commas += comma > point !== isGrouped ? 1 : -1;
    }
  }
  return commas === 0 ? null : commas > 0 ? ',' : '.';
}

const words: Readonly<Record<Unit, readonly string[]>> = {
  pcs: ['pcs', 'pc', 'piece', 'pieces', 'pce', 'ea', 'each', 'unit', 'units', 'бр', 'брой', 'броя', 'бройка', 'бройки', 'ud', 'uds', 'unidad', 'unidades', 'u', 'pza', 'pzas', 'pieza', 'piezas'],
  g: ['g', 'gr', 'gram', 'grams', 'г', 'гр', 'грам', 'грама', 'gramo', 'gramos'],
  kg: ['kg', 'kgs', 'kilo', 'kilos', 'kilogram', 'kilograms', 'кг', 'кило', 'килограм', 'килограма', 'kilogramo', 'kilogramos'],
  ml: ['ml', 'мл', 'милилитър', 'милилитра', 'mililitro', 'mililitros', 'millilitre', 'milliliter'],
  l: ['l', 'lt', 'ltr', 'liter', 'liters', 'litre', 'litres', 'л', 'литър', 'литра', 'litro', 'litros'],
};
const unitByWord = new Map((Object.entries(words) as [Unit, readonly string[]][]).flatMap(([unit, all]) => all.map((word) => [word, unit] as const)));

/** "кг", "Kilo", "uds." as InventoryService has it; null for a word that is none of its units. */
export const readUnit = (text: string): Unit | null => unitByWord.get(text.trim().toLocaleLowerCase().replace(/\.$/, '')) ?? null;

/** "500 g" is a number and a unit; what is not said is ''. */
export function splitUnit(text: string): { readonly number: string; readonly unit: string } {
  const [, number, unit] = /^(.*?\d[.,]?)\s*([\p{L}.]*)$/u.exec(text.trim()) ?? [];
  return number === undefined ? { number: text.trim(), unit: '' } : { number, unit };
}

/** An amount of money without the word for euros. In another currency it is no number here. */
export const withoutCurrency = (text: string): string => text.trim().replace(/^(?:€|eur)\s*|\s*(?:€|eur|евро|euros?)\.?$/giu, '');
