import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import { useTexts } from '../i18n/context';
import { moneyText, parseMoney, sumOf } from '../receipts/money';
import type { PaidProduct } from './photoLines';

/** The prices one line of the sheet shows. */
export interface LinePrices {
  readonly products: readonly PaidProduct[];
  /** The texts of all price fields, by product. */
  readonly prices: Readonly<Record<string, string>>;
  readonly currency: string;
  readonly isOpen: boolean;
  /** The products whose price is no amount. */
  readonly wrong: ReadonlySet<string>;
  readonly onToggle: () => void;
  readonly onChange: (product: string, price: string) => void;
}

/** What was paid for a line; tapped, it can be changed. */
export function PriceButton({ name, line }: { readonly name: string; readonly line: LinePrices }) {
  const texts = useTexts();
  const { t } = texts;
  const { products, prices, currency, isOpen, onToggle } = line;
  const known = products.flatMap(({ key }) => parseMoney(prices[key]) ?? []);
  const price = known.length === products.length ? moneyText(sumOf(known), currency, texts) : t('recognition.receipt.noPrice');
  return (
    <Button
      color="inherit"
      aria-label={t('recognition.receipt.changePrice', { name, price })}
      aria-expanded={isOpen}
      onClick={onToggle}
      sx={{ flexShrink: 0, minWidth: 48, minHeight: 48, px: 1, textTransform: 'none', fontWeight: 400, fontVariantNumeric: 'tabular-nums' }}
    >
      {price}
    </Button>
  );
}

/** The fields behind it: one for each product the line is about. */
export function PriceFields({ line }: { readonly line: LinePrices }) {
  const { t } = useTexts();
  const { products, prices, currency, wrong, onToggle, onChange } = line;
  return (
    <Stack spacing={1.5} sx={{ width: '100%', pl: { xs: 2, sm: 7 }, pr: 2, py: 1 }}>
      {products.map(({ key, seen }, i) => (
        <TextField
          key={key}
          size="small"
          fullWidth
          autoFocus={i === 0}
          autoComplete="off"
          label={products.length === 1 ? t('recognition.receipt.priceIn', { currency }) : t('recognition.receipt.priceOf', { name: seen.name, currency })}
          value={prices[key]}
          onChange={(e) => onChange(key, e.target.value)}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => e.key === 'Enter' && onToggle()}
          error={wrong.has(key)}
          helperText={wrong.has(key) ? t('recognition.receipt.amountWrong') : undefined}
          slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 10 } }}
        />
      ))}
    </Stack>
  );
}
