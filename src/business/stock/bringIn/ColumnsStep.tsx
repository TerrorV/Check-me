import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormLabel from '@mui/material/FormLabel';
import MenuItem from '@mui/material/MenuItem';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { Problem } from '../../../inventory/failures';
import { ProblemAlert } from '../../../inventory/ProblemAlert';
import { useTexts } from '../../../i18n/context';
import { maxRows } from '../stockClient';
import { useStockTexts } from '../stockTexts';
import { ambiguousNumber, fields, rowsOf } from './columns';
import { encodings, separators, type Encoding, type Separator } from './csv';
import { readNumber, type DecimalSign } from './numbers';
import { examplesOf, widthOf, withEncoding, withHeading, withSeparator, type Sheet } from './sheet';

interface ColumnsStepProps {
  readonly sheet: Sheet;
  readonly onSheet: (sheet: Sheet) => void;
  readonly decimal: DecimalSign;
  readonly onDecimal: (decimal: DecimalSign) => void;
  readonly busy: boolean;
  readonly problem: Problem | null;
  readonly onCheck: () => void;
  readonly onBack: () => void;
}

const none = 'none';

/** Which column is what, with a guess made; and how the file is to be read, for when that guess is wrong. */
export function ColumnsStep({ sheet, onSheet, decimal, onDecimal, busy, problem, onCheck, onBack }: ColumnsStepProps) {
  const texts = useTexts();
  const t = useStockTexts();
  const { name, bytes, encoding, separator, lines, hasHeading, columns } = sheet;
  const all = Array.from({ length: widthOf(sheet) }, (_, i) => i);
  const labelOf = (column: number): string => {
    const heading = hasHeading ? (lines[0]?.cells[column] ?? '') : '';
    return heading === '' ? t('stock.in.column', { number: column + 1 }) : heading;
  };
  const rows = rowsOf(lines, hasHeading, columns);
  const ambiguous = ambiguousNumber(rows);
  const others = all.filter((column) => !Object.values(columns).includes(column));
  const examples = (column: number): string => t('stock.in.examples', { examples: examplesOf(sheet, column).join('; ') });

  return (
    <Stack
      component="form"
      noValidate
      spacing={2.5}
      onSubmit={(event) => {
        event.preventDefault();
        onCheck();
      }}
    >
      <Typography sx={{ overflowWrap: 'anywhere' }}>
        {name === null ? t('stock.in.rowsPasted', { count: rows.length }) : t('stock.in.rowsOf', { count: rows.length, name })} {t('stock.in.match')}
      </Typography>
      <Box role="group" aria-label={t('stock.in.columns')} sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' } }}>
        {fields.map((field) => {
          const column = columns[field];
          return (
            <TextField
              key={field}
              select
              label={t(`stock.field.${field}`)}
              value={column === null ? none : String(column)}
              onChange={(e) => onSheet({ ...sheet, columns: { ...columns, [field]: e.target.value === none ? null : Number(e.target.value) } })}
              helperText={column !== null && examplesOf(sheet, column).length > 0 ? examples(column) : field === 'price' ? t('stock.in.priceHelp') : ' '}
              slotProps={{ formHelperText: { sx: { overflowWrap: 'anywhere' } } }}
            >
              <MenuItem value={none}>{t('stock.in.noColumn')}</MenuItem>
              {all.map((one) => (
                <MenuItem key={one} value={String(one)} sx={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
                  {labelOf(one)}
                </MenuItem>
              ))}
            </TextField>
          );
        })}
      </Box>
      {others.length > 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
          {t('stock.in.others', { names: texts.formatList(others.map(labelOf)) })}
        </Typography>
      )}
      {ambiguous !== null && (
        <FormControl>
          <FormLabel id="decimal-label">{t('stock.in.decimal', { number: ambiguous })}</FormLabel>
          <RadioGroup aria-labelledby="decimal-label" value={decimal} onChange={(_, value) => onDecimal(value as DecimalSign)}>
            {([',', '.'] as const).map((sign) => (
              <FormControlLabel key={sign} value={sign} control={<Radio />} label={texts.formatNumber(readNumber(ambiguous, sign) ?? 0)} />
            ))}
          </RadioGroup>
        </FormControl>
      )}
      <Box role="group" aria-label={t('stock.in.reading')}>
        <FormControlLabel control={<Checkbox checked={hasHeading} onChange={(_, checked) => onSheet(withHeading(sheet, checked))} />} label={t('stock.in.heading')} />
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, mt: 1 }}>
          <TextField select size="small" label={t('stock.in.separator')} value={separator} onChange={(e) => onSheet(withSeparator(sheet, e.target.value as Separator))} sx={{ minWidth: 180, flex: '1 1 180px' }}>
            {separators.map((one) => (
              <MenuItem key={one} value={one}>
                {t(one === ';' ? 'stock.in.separator.semicolon' : one === ',' ? 'stock.in.separator.comma' : 'stock.in.separator.tab')}
              </MenuItem>
            ))}
          </TextField>
          {bytes !== null && (
            <TextField select size="small" label={t('stock.in.letters')} value={encoding} onChange={(e) => onSheet(withEncoding(sheet, e.target.value as Encoding))} sx={{ minWidth: 180, flex: '1 1 180px' }}>
              {encodings.map((one) => (
                <MenuItem key={one} value={one} sx={{ whiteSpace: 'normal' }}>
                  {t(`stock.in.letters.${one}`)}
                </MenuItem>
              ))}
            </TextField>
          )}
        </Box>
      </Box>
      {columns.name === null && <Alert severity="info">{t('stock.in.nameMissing')}</Alert>}
      {rows.length > maxRows && <Alert severity="error">{t('stock.in.tooMany', { count: rows.length, most: texts.formatNumber(maxRows) })}</Alert>}
      {problem !== null && <ProblemAlert problem={problem} />}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        <Button type="submit" variant="contained" disabled={busy || columns.name === null || rows.length === 0 || rows.length > maxRows}>
          {t(busy ? 'stock.in.checking' : 'stock.in.check')}
        </Button>
        <Button disabled={busy} onClick={onBack}>
          {t('stock.in.another')}
        </Button>
      </Box>
    </Stack>
  );
}
