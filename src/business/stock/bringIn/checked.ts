// The rows of a spreadsheet with what each would do: what this device cannot read, and what InventoryService says (INV-117).
import type { DecimalSign } from './numbers';
import { readRow, type DraftRow, type Field } from './columns';
import type { ImportedRow, ImportReason, ImportResult } from '../stockClient';

export interface RowProblem {
  readonly field: Field;
  readonly reason: ImportReason;
}

export interface CheckedRow {
  readonly draft: DraftRow;
  readonly status: ImportedRow['status'];
  /** Undefined while the server has not said. */
  readonly answer: ImportedRow | undefined;
  readonly problems: readonly RowProblem[];
}

export const rowFilters = ['wrong', 'lowers', 'new', 'changed', 'unchanged'] as const;
export type RowFilter = (typeof rowFilters)[number];

/** `result`: the answer to these rows, in their order. */
export function checkRows(drafts: readonly DraftRow[], decimal: DecimalSign, result: ImportResult): CheckedRow[] {
  return drafts.map((draft, i) => {
    const answer = result.rows.at(i);
    const { problems: own } = readRow(draft, decimal);
    // A cell that could not be read was not sent, so the server has nothing against it.
    const problems = [...own, ...(answer?.errors ?? []).filter(({ field }) => !own.some((x) => x.field === field))];
    return { draft, answer, problems, status: problems.length > 0 ? 'wrong' : (answer?.status ?? 'wrong') };
  });
}

export const isIn = ({ status, answer }: CheckedRow, filter: RowFilter): boolean => (filter === 'lowers' ? status !== 'wrong' && answer?.lowersAmount === true : status === filter);

/** The rows whose lower amount was said to be right, by their line, as they were shown then. */
export type Agreed = ReadonlyMap<number, CheckedRow>;

export const agreeTo = (rows: readonly CheckedRow[]): Agreed => new Map(rows.filter((row) => isIn(row, 'lowers')).map((row) => [row.draft.line, row]));

/** Every row that lowers an amount was agreed to: the same item to the same amount, and no more taken away than was shown. */
export const isAgreed = (rows: readonly CheckedRow[], agreed: Agreed): boolean =>
  rows
    .filter((row) => isIn(row, 'lowers'))
    .every(({ draft, answer }) => {
      const said = agreed.get(draft.line)?.answer;
      const [was, is] = [said?.before, answer?.before];
      return said?.name === answer?.name && said?.after?.amount === answer?.after?.amount && was != null && is != null && was.unit === is.unit && is.amount <= was.amount;
    });

/** What needs a look comes first: the wrong ones, then those that lower an amount; else as in the file. */
export function inOrder(rows: readonly CheckedRow[]): CheckedRow[] {
  const rank = (row: CheckedRow): number => (isIn(row, 'wrong') ? 0 : isIn(row, 'lowers') ? 1 : 2);
  return [...rows].sort((a, b) => rank(a) - rank(b) || a.draft.line - b.draft.line);
}
