import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import { useTexts } from '../i18n/context';
import { isReceiptDay, toDate } from '../receipts/day';
import { moneyText, parseMoney } from '../receipts/money';
import { maxNameLength } from '../store/types';
import { differentSum, type ReceiptDraft, type ReceiptErrors, type ScannedReceipt } from './receiptSheet';

interface ReceiptCardProps {
  readonly scanned: ScannedReceipt;
  readonly draft: ReceiptDraft;
  readonly errors: ReceiptErrors;
  readonly isOpen: boolean;
  /** The household keeps prices, as far as this device was told. */
  readonly keeps: boolean;
  readonly onToggle: () => void;
  readonly onChange: (change: Partial<ReceiptDraft>) => void;
  readonly onKeep: (keeps: boolean) => void;
}

/** The shop, the day and the total of a receipt at the top of the sheet, all of them to be changed by a tap. */
export function ReceiptCard({ scanned, draft, errors, isOpen, keeps, onToggle, onChange, onKeep }: ReceiptCardProps) {
  const texts = useTexts();
  const { t, formatDate } = texts;
  if (!keeps) {
    return (
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 1, px: 1 }}>
        <Typography variant="body2" color="text.secondary">
          {t('recognition.receipt.notKept')}
        </Typography>
        <Button size="small" onClick={() => onKeep(true)}>
          {t('recognition.receipt.keep')}
        </Button>
      </Box>
    );
  }
  const shop = draft.shop.trim() || t('recognition.receipt.title');
  const day = isReceiptDay(draft.day) ? formatDate(toDate(draft.day)) : null;
  const amount = parseMoney(draft.total);
  const total = amount == null ? null : moneyText(amount, draft.currency, texts);
  const different = differentSum(scanned, draft);
  return (
    <Paper variant="outlined" component="section" aria-label={t('recognition.receipt.title')}>
      <ListItemButton
        aria-expanded={isOpen}
        aria-label={t('recognition.receipt.edit', { what: [shop, day, total].filter((part) => part !== null).join(', ') })}
        onClick={onToggle}
        sx={{ px: 1.5, gap: 1 }}
      >
        <ListItemText primary={shop} secondary={day} slotProps={{ primary: { sx: { overflowWrap: 'anywhere' } } }} />
        {total !== null && (
          <Typography component="span" variant="subtitle1" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
            {total}
          </Typography>
        )}
        <ExpandMoreRounded color="action" sx={{ transform: isOpen ? 'rotate(180deg)' : 'none' }} />
      </ListItemButton>
      {isOpen && (
        <Stack spacing={1.5} sx={{ px: 1.5, py: 1 }}>
          <TextField
            size="small"
            fullWidth
            label={t('recognition.receipt.shop')}
            autoComplete="off"
            value={draft.shop}
            onChange={(e) => onChange({ shop: e.target.value })}
            slotProps={{ htmlInput: { maxLength: maxNameLength } }}
          />
          <TextField
            size="small"
            fullWidth
            type="date"
            label={t('recognition.receipt.day')}
            value={draft.day}
            onChange={(e) => onChange({ day: e.target.value })}
            error={errors.day}
            helperText={errors.day ? t('recognition.receipt.dayWrong') : scanned.day === '' && draft.day === '' ? t('recognition.receipt.notRead') : undefined}
            slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: '9999-12-31' } }}
          />
          <Stack direction="row" spacing={1}>
            <TextField
              size="small"
              label={t('recognition.receipt.total')}
              autoComplete="off"
              value={draft.total}
              onChange={(e) => onChange({ total: e.target.value })}
              error={errors.total}
              helperText={errors.total ? t('recognition.receipt.amountWrong') : scanned.total === undefined && draft.total === '' ? t('recognition.receipt.notRead') : undefined}
              sx={{ flex: '3 1 0' }}
              slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 10 } }}
            />
            <TextField
              size="small"
              label={t('recognition.receipt.currency')}
              autoComplete="off"
              value={draft.currency}
              onChange={(e) => onChange({ currency: e.target.value.toUpperCase() })}
              error={errors.currency}
              helperText={errors.currency ? t('recognition.receipt.currencyWrong') : undefined}
              sx={{ flex: '2 1 0' }}
              slotProps={{ htmlInput: { maxLength: 3, autoCapitalize: 'characters' } }}
            />
          </Stack>
        </Stack>
      )}
      <Box sx={{ px: 1.5, pb: 1 }}>
        {different !== null && (
          <Typography variant="body2" color="text.secondary">
            {t('recognition.receipt.sum', { sum: moneyText(different.sum, draft.currency, texts), total: moneyText(different.total, draft.currency, texts) })}
          </Typography>
        )}
        <Typography variant="body2" color="text.secondary">
          {t('recognition.receipt.note')}
        </Typography>
        <Button size="small" sx={{ ml: -0.5 }} onClick={() => onKeep(false)}>
          {t('recognition.receipt.dontKeep')}
        </Button>
      </Box>
    </Paper>
  );
}
