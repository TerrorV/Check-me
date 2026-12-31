import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import Checkbox from '@mui/material/Checkbox';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import Typography from '@mui/material/Typography';
import ArrowDownwardRounded from '@mui/icons-material/ArrowDownwardRounded';
import ArrowUpwardRounded from '@mui/icons-material/ArrowUpwardRounded';
import { itemHash } from '../places';
import { Marks } from './Marks';
import { cellText, nothing } from './rowText';
import type { Column } from './stockRows';
import type { RowsProps } from './StockTable';
import { useStockTexts } from './stockTexts';
import { labelled } from './words';

/** The same as the table, for a phone: a card for each, which opens it. */
export function StockCards({ label, rows, columns, sorting, onSort, picked, onPick, how }: RowsProps) {
  const t = useStockTexts();
  const others = columns.filter((column) => column !== 'name' && column !== 'amount');
  return (
    <>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
        <TextField select size="small" label={t('stock.sort')} value={sorting.by} onChange={(e) => onSort(e.target.value as Column)} sx={{ minWidth: 200 }}>
          {columns.map((column) => (
            <MenuItem key={column} value={column}>
              {t(`stock.column.${column}`)}
            </MenuItem>
          ))}
        </TextField>
        {/* The same column once more turns the order round, as in the table. */}
        <ToggleButton value="down" size="small" selected={sorting.isDown} aria-label={t('stock.sort.down')} onChange={() => onSort(sorting.by)} sx={{ minWidth: 48, minHeight: 48 }}>
          {sorting.isDown ? <ArrowDownwardRounded /> : <ArrowUpwardRounded />}
        </ToggleButton>
      </Box>
      <Box component="ul" aria-label={label} sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 1, gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' } }}>
        {rows.map((row) => {
          const { id, name } = row.item;
          const facts = others.map((column) => ({ column, text: cellText(row, column, how) })).filter(({ text }) => text !== nothing);
          return (
            <Card key={id} component="li" variant="outlined" sx={{ display: 'flex', alignItems: 'flex-start' }}>
              {picked !== null && (
                <Checkbox checked={picked.has(id)} onChange={(_, checked) => onPick([id], checked)} slotProps={{ input: { 'aria-label': t('stock.pick', { name }) } }} />
              )}
              <CardActionArea href={itemHash(id)} sx={{ flex: 1, minWidth: 0, p: 1.5, ...(picked !== null && { pl: 0.5 }) }}>
                <Box component="span" sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 2 }}>
                  <Typography component="span" sx={{ fontWeight: 500, overflowWrap: 'anywhere' }}>
                    {name}
                  </Typography>
                  <Typography component="span">{cellText(row, 'amount', how)}</Typography>
                </Box>
                {facts.map(({ column, text }) => (
                  <Typography key={column} component="span" variant="body2" color="text.secondary" sx={{ display: 'block', overflowWrap: 'anywhere' }}>
                    {labelled(t(`stock.column.${column}`), text)}
                  </Typography>
                ))}
                <Marks row={row} />
              </CardActionArea>
            </Card>
          );
        })}
      </Box>
    </>
  );
}
