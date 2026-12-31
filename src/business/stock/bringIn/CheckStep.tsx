import { useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import WarningAmberRounded from '@mui/icons-material/WarningAmberRounded';
import type { Problem } from '../../../inventory/failures';
import { householdCurrency } from '../../../inventory/insightsClient';
import { unitPriceText } from '../../../inventory/priceFormat';
import { ProblemAlert } from '../../../inventory/ProblemAlert';
import { formatQuantity } from '../../../inventory/stockFormat';
import { useTexts } from '../../../i18n/context';
import type { Texts } from '../../../i18n/messages';
import { ConfirmDialog } from '../../../screens/ConfirmDialog';
import type { ImportField, ImportValues } from '../stockClient';
import { counted, labelled } from '../words';
import { useStockTexts, type TranslateStock } from '../stockTexts';
import { inOrder, isIn, rowFilters, type CheckedRow, type RowFilter } from './checked';
import type { DraftRow } from './columns';
import type { DecimalSign } from './numbers';
import { problemText } from './problemText';
import { RowDialog } from './RowDialog';

interface CheckStepProps {
  readonly rows: readonly CheckedRow[];
  readonly decimal: DecimalSign;
  readonly busy: 'checking' | 'applying' | null;
  readonly problem: Problem | null;
  /** The last check was of other rows than these. */
  readonly isOld: boolean;
  /** Something was put right here, and would be lost. */
  readonly isEdited: boolean;
  readonly onRows: (rows: readonly DraftRow[]) => void;
  readonly onCheck: () => void;
  /** Yes was said to every amount that these rows lower. */
  readonly mayLower: boolean;
  readonly onMayLower: (mayLower: boolean) => void;
  readonly onApply: () => void;
  readonly onBack: () => void;
}

const pageSize = 100;

function valueOf(field: ImportField, values: ImportValues | null, texts: Texts): string | null {
  if (values === null) {
    return null;
  }
  switch (field) {
    case 'amount':
      return formatQuantity(values.amount, values.unit, texts);
    case 'threshold':
      return values.threshold === null ? null : formatQuantity(values.threshold, values.unit, texts);
    case 'price':
      return values.price === null ? null : unitPriceText(values.price, householdCurrency, values.priceUnit, texts);
    case 'place':
      return values.place;
    default:
      return null;
  }
}

/** "In stock: 3 kg (was 2 kg)", a line for each thing that the row changes. */
function changesOf({ answer }: CheckedRow, texts: Texts, t: TranslateStock): string[] {
  if (answer === undefined) {
    return [];
  }
  const { before, after, changes, makesPlace, status } = answer;
  // A new item says what it is counted in even when it has nothing in stock yet.
  const shown: readonly ImportField[] = status === 'new' ? [...new Set<ImportField>(['amount', ...changes])] : changes;
  return shown.flatMap((field) => {
    const now = valueOf(field, after, texts);
    if (now === null) {
      return [];
    }
    const was = valueOf(field, before, texts);
    const value = field === 'place' && makesPlace ? t('stock.in.newPlace', { place: now }) : now;
    const name = t(`stock.field.${field}`);
    return [status === 'new' ? labelled(name, value) : t('stock.in.was', { name, value, before: was ?? t('stock.in.wasNone') })];
  });
}

/** What every row would do, those that need a look first; nothing is written until "Bring in". */
export function CheckStep({ rows, decimal, busy, problem, isOld, isEdited, mayLower, onRows, onCheck, onMayLower, onApply, onBack }: CheckStepProps) {
  const texts = useTexts();
  const t = useStockTexts();
  const [filter, setFilter] = useState<RowFilter | null>(null);
  const [limit, setLimit] = useState(pageSize);
  const [open, setOpen] = useState<CheckedRow | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);

  const count = (one: RowFilter): number => rows.filter((row) => isIn(row, one)).length;
  const [wrong, lowers, written] = [count('wrong'), count('lowers'), count('new') + count('changed')];
  // The last wrong one was put right: then there is nothing more to see under that.
  const shownFilter = filter !== null && count(filter) > 0 ? filter : null;
  const shown = inOrder(shownFilter === null ? rows : rows.filter((row) => isIn(row, shownFilter)));
  const drafts = rows.map(({ draft }) => draft);
  const isReady = busy === null && !isOld && wrong === 0 && written > 0 && (lowers === 0 || mayLower);

  return (
    <Stack spacing={2}>
      <Typography role="status">{t(wrong > 0 ? 'stock.in.someWrong' : written === 0 ? 'stock.in.allSame' : 'stock.in.allRight', { count: wrong > 0 ? wrong : written, all: rows.length })}</Typography>
      {busy !== null && <LinearProgress aria-label={t(busy === 'checking' ? 'stock.in.checking' : 'stock.in.applying')} />}
      <ToggleButtonGroup
        exclusive
        size="small"
        color="primary"
        value={shownFilter}
        aria-label={t('stock.filter')}
        onChange={(_, value: RowFilter | null) => {
          setFilter(value);
          setLimit(pageSize);
        }}
        sx={{ flexWrap: 'wrap' }}
      >
        {rowFilters
          .filter((one) => count(one) > 0)
          .map((one) => (
            <ToggleButton key={one} value={one} sx={{ textTransform: 'none' }}>
              {counted(t(`stock.in.status.${one}`), count(one), texts)}
            </ToggleButton>
          ))}
      </ToggleButtonGroup>
      {wrong > 0 && (
        <Box>
          <Button variant="outlined" disabled={busy !== null || wrong === rows.length} onClick={() => onRows(rows.filter((row) => !isIn(row, 'wrong')).map(({ draft }) => draft))}>
            {t('stock.in.leaveWrong', { count: wrong })}
          </Button>
        </Box>
      )}
      <Box component="ul" aria-label={t('stock.in.rows')} sx={{ listStyle: 'none', m: 0, p: 0 }}>
        {shown.slice(0, limit).map((row) => {
          const { draft, status, problems } = row;
          const name = draft.text.name === '' ? t('stock.in.row', { number: draft.line }) : draft.text.name;
          const isLower = isIn(row, 'lowers');
          return (
            <Box
              key={draft.line}
              component="li"
              sx={{ display: 'flex', alignItems: 'center', gap: 1, py: 1, borderBottom: '1px solid', borderColor: 'divider' }}
            >
              <Box sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1 }}>
                  <Typography variant="body2" color="text.secondary">
                    {draft.line}
                  </Typography>
                  <Typography sx={{ fontWeight: 500, minWidth: 0 }}>{name}</Typography>
                  <Chip size="small" variant={status === 'unchanged' ? 'outlined' : 'filled'} color={status === 'wrong' ? 'error' : 'default'} icon={isLower ? <WarningAmberRounded color="warning" /> : undefined} label={t(`stock.in.status.${isLower ? 'lowers' : status}`)} />
                </Box>
                {problems.map((one) => (
                  <Typography key={one.field} variant="body2" color="error">
                    {labelled(t(`stock.field.${one.field}`), problemText(one, draft.text, texts, t))}
                  </Typography>
                ))}
                {status !== 'wrong' &&
                  changesOf(row, texts, t).map((text) => (
                    <Typography key={text} variant="body2" color="text.secondary">
                      {text}
                    </Typography>
                  ))}
              </Box>
              <Button
                size="small"
                variant={status === 'wrong' ? 'outlined' : 'text'}
                disabled={busy !== null}
                aria-label={t(status === 'wrong' ? 'stock.in.putRightOne' : 'stock.in.changeOne', { name, number: draft.line })}
                onClick={() => setOpen(row)}
              >
                {t(status === 'wrong' ? 'stock.in.putRight' : 'stock.in.change')}
              </Button>
            </Box>
          );
        })}
      </Box>
      {shown.length > limit && (
        <Box>
          <Button variant="outlined" onClick={() => setLimit(limit + pageSize)}>
            {t('stock.showMore')}
          </Button>
        </Box>
      )}
      {lowers > 0 && (
        <Alert severity="warning">
          <FormControlLabel control={<Checkbox checked={mayLower} onChange={(_, checked) => onMayLower(checked)} />} label={t('stock.in.mayLower', { count: lowers })} />
        </Alert>
      )}
      {problem !== null && <ProblemAlert problem={problem} />}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        {isOld ? (
          <Button variant="contained" disabled={busy !== null} onClick={onCheck}>
            {t('stock.in.checkAgain')}
          </Button>
        ) : (
          <Button variant="contained" disabled={!isReady} onClick={onApply}>
            {t('stock.in.apply', { count: written })}
          </Button>
        )}
        <Button disabled={busy !== null} onClick={() => (isEdited ? setIsLeaving(true) : onBack())}>
          {t('stock.in.back')}
        </Button>
      </Box>
      {open !== null && (
        <RowDialog
          row={open}
          decimal={decimal}
          onSaved={(text) => {
            setOpen(null);
            onRows(drafts.map((draft) => (draft === open.draft ? { ...draft, text } : draft)));
          }}
          onLeaveOut={() => {
            setOpen(null);
            onRows(drafts.filter((draft) => draft !== open.draft));
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {isLeaving && <ConfirmDialog title={t('stock.in.back')} lines={[t('stock.in.backLoses')]} confirmLabel={t('stock.in.backAnyway')} onConfirm={onBack} onClose={() => setIsLeaving(false)} />}
    </Stack>
  );
}
