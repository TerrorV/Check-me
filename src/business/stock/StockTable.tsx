import { useId, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import Checkbox from '@mui/material/Checkbox';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TableSortLabel from '@mui/material/TableSortLabel';
import Typography from '@mui/material/Typography';
import { itemHash } from '../places';
import { Marks } from './Marks';
import { cellText, leftOf, type RowTexts } from './rowText';
import type { Column, Sorting, StockRow } from './stockRows';
import { useStockTexts } from './stockTexts';

export interface RowsProps {
  readonly label: string;
  readonly rows: readonly StockRow[];
  readonly columns: readonly Column[];
  readonly sorting: Sorting;
  readonly onSort: (by: Column) => void;
  /** Null for whoever changes nothing here. */
  readonly picked: ReadonlySet<number> | null;
  readonly onPick: (ids: readonly number[], isPicked: boolean) => void;
  /** Of all that match, also those that are not shown yet. */
  readonly allIds: readonly number[];
  readonly how: RowTexts;
}

type Part = 'pick' | 'name';

const isAmount = (column: Column): boolean => column !== 'name' && column !== 'place' && column !== 'soonest';
/** Too many columns for a tablet; the date shows under the name when it is near. */
const wideOnly = { display: { xs: 'none', lg: 'table-cell' } } as const;
/** So far go Page Up and Page Down. */
const page = 10;

/**
 * The products or the materials. One stop for the Tab key: from there the arrow keys go from row to row and between the
 * checkbox and the name, Space picks and Enter opens.
 */
export function StockTable({ label, rows, columns, sorting, onSort, picked, onPick, allIds, how }: RowsProps) {
  const t = useStockTexts();
  const hintId = useId();
  const body = useRef<HTMLTableSectionElement>(null);
  const [active, setActive] = useState<{ readonly id: number; readonly part: Part } | null>(null);
  const activeId = rows.some(({ item }) => item.id === active?.id) ? active?.id : rows[0]?.item.id;
  const activePart: Part = picked === null ? 'name' : (active?.part ?? 'name');
  const pickedHere = picked === null ? 0 : allIds.filter((id) => picked.has(id)).length;

  const go = (index: number, part: Part): void => {
    const row = rows[Math.min(Math.max(index, 0), rows.length - 1)];
    setActive({ id: row.item.id, part });
    body.current?.querySelector<HTMLElement>(`[data-row="${row.item.id}"] ${part === 'pick' ? 'input' : 'a'}`)?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    const index = rows.findIndex(({ item }) => String(item.id) === (event.target as HTMLElement).closest<HTMLElement>('[data-row]')?.dataset.row);
    if (index < 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const part: Part = event.target instanceof HTMLInputElement ? 'pick' : 'name';
    const to: Readonly<Record<string, () => void>> = {
      ArrowDown: () => go(index + 1, part),
      ArrowUp: () => go(index - 1, part),
      PageDown: () => go(index + page, part),
      PageUp: () => go(index - page, part),
      Home: () => go(0, part),
      End: () => go(rows.length - 1, part),
      ...(picked !== null && {
        ArrowLeft: () => go(index, 'pick'),
        ArrowRight: () => go(index, 'name'),
        ...(part === 'name' && { ' ': () => onPick([rows[index].item.id], !picked.has(rows[index].item.id)) }),
      }),
      ...(part === 'pick' && { Enter: () => window.location.assign(itemHash(rows[index].item.id)) }),
    };
    if (Object.hasOwn(to, event.key)) {
      event.preventDefault();
      to[event.key]();
    }
  };
  /** Anywhere in the row; a text that was marked to be copied is no tap. */
  const onClick = (event: MouseEvent<HTMLElement>, id: number): void => {
    if ((event.target as HTMLElement).closest('a, [data-pick]') === null && window.getSelection()?.isCollapsed !== false) {
      window.location.assign(itemHash(id));
    }
  };

  return (
    <div>
      <Typography id={hintId} variant="body2" color="text.secondary" sx={{ px: 1, pb: 0.5 }}>
        {t(picked === null ? 'stock.table.keys.open' : 'stock.table.keys')}
      </Typography>
      <TableContainer>
        <Table aria-label={label} aria-describedby={hintId} sx={{ '& .MuiTableCell-root': { px: 1, py: 0.5 } }}>
          <TableHead>
            <TableRow>
              {picked !== null && (
                <TableCell padding="checkbox">
                  <Checkbox
                    checked={pickedHere > 0 && pickedHere === allIds.length}
                    indeterminate={pickedHere > 0 && pickedHere < allIds.length}
                    onChange={() => onPick(allIds, pickedHere < allIds.length)}
                    slotProps={{ input: { 'aria-label': t('stock.table.all', { count: allIds.length }) } }}
                  />
                </TableCell>
              )}
              {columns.map((column) => {
                const isSorted = sorting.by === column;
                return (
                  <TableCell
                    key={column}
                    scope="col"
                    align={isAmount(column) ? 'right' : 'left'}
                    aria-sort={isSorted ? (sorting.isDown ? 'descending' : 'ascending') : undefined}
                    sx={column === 'soonest' ? wideOnly : undefined}
                  >
                    <TableSortLabel
                      active={isSorted}
                      direction={isSorted && sorting.isDown ? 'desc' : 'asc'}
                      onClick={() => onSort(column)}
                      sx={{ minHeight: 48, minWidth: 48 }}
                    >
                      {t(`stock.column.${column}`)}
                    </TableSortLabel>
                  </TableCell>
                );
              })}
            </TableRow>
          </TableHead>
          <TableBody ref={body} onKeyDown={onKeyDown}>
            {rows.map((row) => {
              const { id, name } = row.item;
              const isActive = id === activeId;
              const isPicked = picked?.has(id) === true;
              return (
                <TableRow key={id} data-row={id} hover selected={isPicked} onClick={(event) => onClick(event, id)} sx={{ cursor: 'pointer' }}>
                  {picked !== null && (
                    <TableCell padding="checkbox" data-pick>
                      <Checkbox
                        checked={isPicked}
                        onChange={(_, checked) => onPick([id], checked)}
                        onFocus={() => setActive({ id, part: 'pick' })}
                        slotProps={{ input: { 'aria-label': t('stock.pick', { name }), tabIndex: isActive && activePart === 'pick' ? 0 : -1 } }}
                      />
                    </TableCell>
                  )}
                  {columns.map((column) =>
                    column === 'name' ? (
                      <TableCell key={column} component="th" scope="row" sx={{ overflowWrap: 'anywhere', minWidth: 140 }}>
                        <Link
                          href={itemHash(id)}
                          color="inherit"
                          underline="hover"
                          tabIndex={isActive && activePart === 'name' ? 0 : -1}
                          onFocus={() => setActive({ id, part: 'name' })}
                          sx={{ display: 'flex', alignItems: 'center', minHeight: 48, fontWeight: 500 }}
                        >
                          {name}
                        </Link>
                        <Marks row={row} />
                      </TableCell>
                    ) : (
                      <TableCell
                        key={column}
                        align={isAmount(column) ? 'right' : 'left'}
                        sx={{ ...(column === 'place' && { overflowWrap: 'anywhere' }), ...(column === 'soonest' && wideOnly), ...(column === 'left' && leftOf(row, how)?.isLoss === true && { color: 'error.main' }) }}
                      >
                        {cellText(row, column, how)}
                      </TableCell>
                    ),
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
    </div>
  );
}
