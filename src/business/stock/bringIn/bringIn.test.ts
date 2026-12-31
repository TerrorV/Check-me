// Reading a spreadsheet: its letters, separators and numbers, and the guess which column is what (CM-137).
import { describe, expect, it } from 'vitest';
import { ambiguousNumber, decimalOf, guessColumns, guessHeading, readRow, rowsOf, type RowText } from './columns';
import { decode, guessEncoding, guessSeparator, isWorkbook, parseCsv, readLines } from './csv';
import { guessDecimal, readNumber, readUnit, splitUnit, withoutCurrency } from './numbers';
import { inWindows1251 } from '../../../test/windows1251';
import { fromFile, fromText, maxBytes, withEncoding, withSeparator } from './sheet';

const inWindows1252 = (text: string) => Uint8Array.from([...text].map((letter) => letter.charCodeAt(0)));
const cellsOf = (text: string) => fromText(text).lines.map(({ cells }) => cells);

describe('the letters', () => {
  it('are guessed from the bytes', () => {
    expect(guessEncoding(new TextEncoder().encode('Име;Количество\nБрашно;3'))).toBe('utf-8');
    const bulgarian = inWindows1251('Име;Количество\nБрашно;3');
    expect(guessEncoding(bulgarian)).toBe('windows-1251');
    expect(decode(bulgarian, 'windows-1251')).toBe('Име;Количество\nБрашно;3');
    const spanish = inWindows1252('Nombre;Ubicación\nAzúcar;Almacén\nPiña;Baño');
    expect(guessEncoding(spanish)).toBe('windows-1252');
    expect(decode(spanish, 'windows-1252')).toContain('Azúcar');
    expect(guessEncoding(Uint8Array.from([0xff, 0xfe, 0x41, 0]))).toBe('utf-16le');
    expect(guessEncoding(new TextEncoder().encode('Name,Amount'))).toBe('utf-8');
  });

  it('of a workbook are none', () => {
    expect(isWorkbook(Uint8Array.from([0x50, 0x4b, 3, 4, 20]))).toBe(true);
    expect(isWorkbook(new TextEncoder().encode('PK;1'))).toBe(false);
  });
});

describe('the cells', () => {
  it('may have quotes, separators and line breaks in them, and count as a spreadsheet counts', () => {
    expect(parseCsv('Name,Note\r\n"Flour, white","2 ""big"" bags\nfrom Ivo"\r\n\r\nSalt,', ',')).toEqual([
      { line: 1, cells: ['Name', 'Note'] },
      { line: 2, cells: ['Flour, white', '2 "big" bags\nfrom Ivo'] },
      { line: 4, cells: ['Salt', ''] },
    ]);
  });

  it('do not end the file with a quote that is never closed', () => {
    expect(parseCsv('5" pipe;3\n"Best flour;2', ';').map(({ cells }) => cells)).toEqual([['5" pipe', '3'], ['"Best flour', '2']]);
  });

  it.each([
    ['Name;Amount;Price\nFlour;1,5;0,80\nSalt;2,5;0,40', ';'],
    ['Name,Amount\nFlour,1.5\nSalt,2', ','],
    ['Name\tAmount\nFlour, white\t1,5\nSalt\t2', '\t'],
    ['Flour\nSalt', ';'],
    ['sep=,\nFlour;x,1', ','],
  ])('of %j are parted by %j', (text, separator) => expect(guessSeparator(text)).toBe(separator));

  it('leave out the line that only names the separator, and the mark at the start', () => {
    expect(readLines('﻿sep=;\r\nName;Amount\r\nFlour;3', ';')).toEqual([{ line: 2, cells: ['Name', 'Amount'] }, { line: 3, cells: ['Flour', '3'] }]);
  });
});

describe('a number', () => {
  it.each([
    ['3', 3], ['1,5', 1.5], ['1.5', 1.5], ['0,125', 0.125], ['1 500', 1500], ['1 500,25', 1500.25], ['1.500,25', 1500.25],
    ['1,500.25', 1500.25], ['1.500.000', 1_500_000], ['-2', -2], ['.5', 0.5], ['2.', 2], ["1'500", 1500], ['1234,5678', 1234.5678],
    ['', null], ['three', null], ['1,2,3', null], ['1.5.2', null], ['12-3', null], ['1 5', null],
  ])('%j is %j', (text, value) => {
    expect(readNumber(text, ',')).toBe(value);
    expect(readNumber(text, '.')).toBe(value);
  });

  it('with three digits after its only sign is what the others say, or the user', () => {
    expect([readNumber('1.500', ','), readNumber('1.500', '.')]).toEqual([1500, 1.5]);
    expect([readNumber('1,500', ','), readNumber('1,500', '.')]).toEqual([1.5, 1500]);
    expect(guessDecimal(['1.500', '2,5'])).toBe(',');
    expect(guessDecimal(['1.500', '2.25'])).toBe('.');
    expect(guessDecimal(['1.500.000'])).toBe(',');
    expect(guessDecimal(['1.500', '3'])).toBeNull();
  });

  it('may have its unit or the word for euros beside it', () => {
    expect(splitUnit('500 g')).toEqual({ number: '500', unit: 'g' });
    expect(splitUnit('1,5кг')).toEqual({ number: '1,5', unit: 'кг' });
    expect(['кг', 'Kilo', 'uds.', 'БР.', 'L', 'box'].map(readUnit)).toEqual(['kg', 'kg', 'pcs', 'pcs', 'l', null]);
    expect(['2,40 €', '€2.40', '2 EUR', '3 лв'].map(withoutCurrency)).toEqual(['2,40', '2.40', '2', '3 лв']);
  });
});

describe('the columns', () => {
  const guess = (text: string) => {
    const { lines, hasHeading, columns } = fromText(text);
    return { hasHeading, columns: Object.fromEntries(Object.entries(columns).map(([field, i]) => [field, i === null ? null : (lines[0].cells[i] ?? i)])) };
  };

  it.each([
    ['Item,Qty,Unit,Location,Min stock,Unit cost,Selling price\nFlour,3,kg,Shelf,1,0.80,2', ['Item', 'Qty', 'Unit', 'Location', 'Min stock', 'Unit cost']],
    ['№;Наименование;К-во;Мярка;Склад;Минимум;Ед. цена;Продажна цена\n1;Брашно;3;кг;Рафт;1;0,80;2', ['Наименование', 'К-во', 'Мярка', 'Склад', 'Минимум', 'Ед. цена']],
    ['Código;Nombre;Cantidad;Unidad;Ubicación;Mínimo;Coste;PVP\nA1;Harina;3;kg;Estante;1;0,80;2', ['Nombre', 'Cantidad', 'Unidad', 'Ubicación', 'Mínimo', 'Coste']],
    ['name,amount,unit,place,threshold,price,priceUnit,sellingPrice,currency,expires\nFlour,3,kg,Shelf,1,0.80,kg,2,EUR,', ['name', 'amount', 'unit', 'place', 'threshold', 'price']],
  ])('of %j are guessed by their names', (text, [name, amount, unit, place, threshold, price]) => {
    expect(guess(text)).toEqual({ hasHeading: true, columns: { name, amount, unit, place, threshold, price } });
  });

  it('without names are guessed by what is in them', () => {
    expect(guess('Flour\t3\tkg\nSalt\t500\tg')).toEqual({ hasHeading: false, columns: { name: 'Flour', amount: '3', unit: 'kg', place: null, threshold: null, price: null } });
  });

  it('give rows that keep their number in the file', () => {
    const lines = parseCsv('Name;Amount\n\nFlour;3\n;\nSalt;', ';');
    expect(rowsOf(lines, guessHeading(lines), guessColumns(lines, true)).map(({ line, text }) => [line, text.name, text.amount])).toEqual([[3, 'Flour', '3'], [5, 'Salt', '']]);
  });
});

describe('a row', () => {
  const draft = (part: Partial<RowText>) => ({ line: 2, text: { name: 'Flour', amount: '', unit: '', place: '', threshold: '', price: '', ...part } });

  it('says only what the spreadsheet says', () => {
    expect(readRow(draft({}), ',')).toEqual({ row: { name: 'Flour' }, problems: [] });
    expect(readRow(draft({ amount: '1,5', unit: 'кг', place: 'Рафт', threshold: '500 г', price: '0,80 €' }), ',')).toEqual({
      row: { name: 'Flour', amount: 1.5, unit: 'kg', place: 'Рафт', threshold: 0.5, price: 0.8 },
      problems: [],
    });
    expect(readRow(draft({ amount: '500 g' }), '.').row).toEqual({ name: 'Flour', amount: 500, unit: 'g' });
  });

  it('names each cell that cannot be read', () => {
    expect(readRow(draft({ amount: 'many', unit: 'kg', price: '2 USD' }), '.').problems).toEqual([{ field: 'amount', reason: 'invalidNumber' }, { field: 'price', reason: 'invalidNumber' }]);
    expect(readRow(draft({ amount: '3', unit: 'box' }), '.').problems).toEqual([{ field: 'unit', reason: 'unknownUnit' }]);
    expect(readRow(draft({ amount: '3 l', unit: 'kg' }), '.').problems).toEqual([{ field: 'amount', reason: 'invalidNumber' }]);
  });

  it('with an ambiguous number is one to ask about', () => {
    const rows = [draft({ amount: '3' }), draft({ amount: '1.500 g' })];
    expect(ambiguousNumber(rows)).toBe('1.500');
    expect(decimalOf(rows, ',')).toBe(',');
    expect(decimalOf([...rows, draft({ price: '0.85 €' })], ',')).toBe('.');
  });
});

describe('a sheet', () => {
  it('is read from a file, and again when the guess was wrong', async () => {
    const sheet = await fromFile(new File([inWindows1251('Име;Количество\nБрашно;3')], 'склад.csv'));
    if (typeof sheet === 'string') {
      throw new Error(sheet);
    }
    expect(sheet).toMatchObject({ name: 'склад.csv', encoding: 'windows-1251', separator: ';', hasHeading: true, columns: { name: 0, amount: 1 } });
    expect(withEncoding(sheet, 'windows-1252').lines[1].cells[0]).toBe('Áðàøíî');
    expect(withSeparator(sheet, ',').lines[1].cells).toEqual(['Брашно;3']);
  });

  it('is refused as a workbook, or when it is too large', async () => {
    expect(await fromFile(new File([Uint8Array.from([0x50, 0x4b, 3, 4])], 'stock.xlsx'))).toBe('workbook');
    expect(await fromFile(new File([new Uint8Array(maxBytes + 1)], 'stock.csv'))).toBe('tooLarge');
  });

  it('may be pasted cells', () => expect(cellsOf('Flour\t3\nSalt\t2\n')).toEqual([['Flour', '3'], ['Salt', '2']]));
});
