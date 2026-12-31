import { useId } from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import Collapse from '@mui/material/Collapse';
import ListItemButton from '@mui/material/ListItemButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import ExpandMoreRounded from '@mui/icons-material/ExpandMoreRounded';
import { useTexts } from '../i18n/context';
import { moneyText, parseMoney } from '../receipts/money';
import { parseAmount } from '../screens/amount';
import { AmountFields } from '../screens/AmountFields';
import type { StockItem } from './client';
import { useInsightsTexts } from './insightsTexts';
import { PackFields } from './PackFields';
import type { PackDraft } from './packSize';
import { linkedTo, packQuestion, type LineDraft, type LineProblems } from './receiptDraft';
import { formatQuantity } from './stockFormat';

interface ReceiptLineRowProps {
  /** As it was printed. */
  readonly name: string;
  readonly currency: string;
  readonly line: LineDraft;
  /** By name. */
  readonly items: readonly StockItem[];
  readonly problems?: LineProblems;
  /** The answer to "How much is in a pack?" as far as it is typed. */
  readonly pack: PackDraft | null;
  readonly isOpen: boolean;
  readonly onToggle: () => void;
  readonly onChange: (line: LineDraft) => void;
  readonly onPack: (pack: PackDraft) => void;
}

/** A line of a receipt; a tap opens its fields: the price, how much it was, and which item. */
export function ReceiptLineRow({ name, currency, line, items, problems = {}, pack, isOpen, onToggle, onChange, onPack }: ReceiptLineRowProps) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const id = useId();
  const item = items.find((x) => x.id === line.itemId) ?? null;
  const question = packQuestion(line, items);
  const amount = parseAmount(line.quantity, line.unit);
  const price = parseMoney(line.price);
  return (
    <li>
      <ListItemButton aria-expanded={isOpen} aria-controls={isOpen ? id : undefined} disableGutters onClick={onToggle} sx={{ gap: 1, alignItems: 'flex-start' }}>
        <Stack sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography component="span" sx={{ overflowWrap: 'anywhere' }}>
            {name}
          </Typography>
          <Typography component="span" variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
            {[
              ...(amount.ok && amount.amount !== null ? [formatQuantity(amount.amount.quantity, amount.amount.unit ?? '', texts)] : []),
              item?.name ?? t('insights.receipt.notLinked'),
            ].join(' · ')}
          </Typography>
          {question !== null && !isOpen && (
            <Typography component="span" variant="body2" sx={{ fontWeight: 'fontWeightMedium' }}>
              {t(`insights.pack.${question.asked}`)}
            </Typography>
          )}
        </Stack>
        <Typography component="span" color={typeof price === 'number' ? undefined : 'text.secondary'} sx={{ whiteSpace: 'nowrap' }}>
          {typeof price === 'number' ? moneyText(price, currency, texts) : t('insights.receipt.noPrice')}
        </Typography>
        <ExpandMoreRounded color="action" sx={{ transform: isOpen ? 'rotate(180deg)' : 'none' }} />
      </ListItemButton>
      <Collapse in={isOpen} unmountOnExit>
        <Stack id={id} role="group" aria-label={name} spacing={2} sx={{ pt: 1, pb: 2 }}>
          <TextField
            size="small"
            label={t('insights.receipt.price', { currency })}
            autoComplete="off"
            value={line.price}
            onChange={(e) => onChange({ ...line, price: e.target.value })}
            error={problems.price}
            helperText={problems.price ? t('insights.receipt.amountWrong') : undefined}
            slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 10 } }}
          />
          <AmountFields
            quantity={line.quantity}
            unit={line.unit}
            error={problems.quantity ?? null}
            onQuantityChange={(quantity) => onChange({ ...line, quantity })}
            onUnitChange={(unit) => onChange({ ...line, unit })}
          />
          <Autocomplete
            size="small"
            options={items}
            value={item}
            onChange={(_, next) => onChange(linkedTo(line, next))}
            getOptionLabel={(option) => option.name}
            getOptionKey={(option) => option.id}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => <TextField {...params} label={texts.t('inventory.item')} helperText={item === null ? t('insights.receipt.link') : undefined} />}
          />
          {question !== null && pack !== null && <PackFields asked={question.asked} item={question.item} value={pack} problems={problems.pack} onChange={onPack} />}
        </Stack>
      </Collapse>
    </li>
  );
}
