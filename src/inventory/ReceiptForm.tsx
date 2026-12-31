import { useMemo } from 'react';
import List from '@mui/material/List';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { moneyText } from '../receipts/money';
import { maxNameLength } from '../store/types';
import type { StockItem } from './client';
import { useInsightsTexts } from './insightsTexts';
import { differentSum, packOf, packQuestion, type LineDraft, type ReceiptDraft, type ReceiptProblems } from './receiptDraft';
import { ReceiptLineRow } from './ReceiptLineRow';

interface ReceiptFormProps {
  readonly draft: ReceiptDraft;
  readonly currency: string;
  readonly problems: ReceiptProblems;
  readonly items: readonly StockItem[];
  /** The line as it was printed. */
  readonly nameOf: (lineId: number) => string;
  /** The IDs of the lines that show their fields. */
  readonly open: ReadonlySet<number>;
  readonly onOpen: (open: ReadonlySet<number>) => void;
  /** `settled`: what was wrong and is typed anew. */
  readonly onEdit: (change: Partial<ReceiptDraft>, settled: Partial<ReceiptProblems>) => void;
}

/** The fields of a receipt: shop, day, total, and each line with its price, amount and item. */
export function ReceiptForm({ draft, currency, problems, items, nameOf, open, onOpen, onEdit }: ReceiptFormProps) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const byName = useMemo(() => [...items].sort((a, b) => a.name.localeCompare(b.name)), [items]);
  const withoutProblems = (lineId: number): Partial<ReceiptProblems> => ({ lines: new Map([...problems.lines].filter(([id]) => id !== lineId)) });
  const editLine = (line: LineDraft): void => onEdit({ lines: draft.lines.map((x) => (x.id === line.id ? line : x)) }, withoutProblems(line.id));
  const toggle = (lineId: number): void => onOpen(new Set(open.has(lineId) ? [...open].filter((x) => x !== lineId) : [...open, lineId]));
  const different = differentSum(draft);
  return (
    <Stack spacing={2} sx={{ pt: 1 }}>
      <TextField
        size="small"
        label={t('insights.receipt.shop')}
        autoComplete="off"
        value={draft.shop}
        onChange={(e) => onEdit({ shop: e.target.value }, {})}
        slotProps={{ htmlInput: { maxLength: maxNameLength } }}
      />
      <TextField
        size="small"
        type="date"
        label={t('insights.receipt.day')}
        value={draft.day}
        onChange={(e) => onEdit({ day: e.target.value }, { day: undefined })}
        error={problems.day}
        helperText={problems.day ? t('insights.receipt.dayWrong') : undefined}
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: '9999-12-31' } }}
      />
      <TextField
        size="small"
        label={t('insights.receipt.total', { currency })}
        autoComplete="off"
        value={draft.total}
        onChange={(e) => onEdit({ total: e.target.value }, { total: undefined })}
        error={problems.total}
        helperText={problems.total ? t('insights.receipt.amountWrong') : undefined}
        slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 10 } }}
      />
      <section aria-labelledby="insights-receipt-lines">
        <Typography id="insights-receipt-lines" variant="subtitle1" component="h3">
          {t('insights.receipt.lines')}
        </Typography>
        {draft.lines.length === 0 ? (
          <Typography color="text.secondary">{t('insights.receipt.noLines')}</Typography>
        ) : (
          <List disablePadding aria-labelledby="insights-receipt-lines">
            {draft.lines.map((line) => {
              const question = packQuestion(line, items);
              return (
                <ReceiptLineRow
                  key={line.id}
                  name={nameOf(line.id)}
                  currency={currency}
                  line={line}
                  items={byName}
                  problems={problems.lines.get(line.id)}
                  pack={question === null ? null : packOf(draft, question)}
                  isOpen={open.has(line.id)}
                  onToggle={() => toggle(line.id)}
                  onChange={editLine}
                  onPack={(pack) => question !== null && onEdit({ packs: { ...draft.packs, [question.key]: pack } }, withoutProblems(line.id))}
                />
              );
            })}
          </List>
        )}
        {different !== null && draft.lines.length > 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {t('insights.receipt.sum', { sum: moneyText(different.sum, currency, texts), total: moneyText(different.total, currency, texts) })}
          </Typography>
        )}
      </section>
    </Stack>
  );
}
