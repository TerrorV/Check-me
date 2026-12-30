import { useId, useRef } from 'react';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { dayOf } from '../receipts/day';
import { describeSpan, expiryDay, formatExpiry, spansToOffer, type Expiry, type Span } from './expiry';

interface ExpiryFieldProps {
  readonly value: Expiry;
  /** How long the item kept the last time; offered first. */
  readonly last: Span | null;
  /** Whether to say that the typed date is wrong. */
  readonly isWrong: boolean;
  readonly onChange: (value: Expiry) => void;
}

/** The best-before date of what is put in: one tap for "3 days", "A week" or "A month", or a date. A second tap takes it back. */
export function ExpiryField({ value, last, isWrong, onChange }: ExpiryFieldProps) {
  const texts = useTexts();
  const { t } = texts;
  const id = useId();
  const dateField = useRef<HTMLInputElement>(null);
  const day = expiryDay(value);
  return (
    <Stack spacing={0.5}>
      <Typography variant="body2" color="text.secondary" id={id}>
        {t('inventory.expiry.title')}
      </Typography>
      <ToggleButtonGroup
        exclusive
        size="small"
        aria-labelledby={id}
        value={value.choice}
        onChange={(_, choice: Expiry['choice']) => {
          onChange({ choice, typed: '' });
          if (choice === 'date') {
            setTimeout(() => dateField.current?.focus()); // once it is there
          }
        }}
        // They do not fit in one row, so each has a border of its own.
        sx={{ flexWrap: 'wrap', gap: 0.75, '&& > button': { m: 0, border: 1, borderColor: 'divider', borderRadius: 1 } }}
      >
        {spansToOffer(last, value.choice).map((span) => (
          <ToggleButton key={span} value={span} sx={{ textTransform: 'none' }}>
            {span === last ? t('inventory.expiry.asLast', { span: describeSpan(span, texts) }) : describeSpan(span, texts)}
          </ToggleButton>
        ))}
        <ToggleButton value="date" sx={{ textTransform: 'none' }}>
          {t('inventory.expiry.date')}
        </ToggleButton>
      </ToggleButtonGroup>
      {value.choice === 'date' ? (
        <TextField
          type="date"
          size="small"
          inputRef={dateField}
          label={t('inventory.expiry.bestBefore')}
          value={value.typed}
          onChange={(e) => onChange({ choice: 'date', typed: e.target.value })}
          error={isWrong}
          helperText={isWrong ? t('inventory.expiry.wrong') : undefined}
          sx={{ '&&': { mt: 1.5 } }}
          slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: dayOf(new Date()), max: '9999-12-31' } }}
        />
      ) : (
        <Typography variant="body2" aria-live="polite">
          {day !== null && t('inventory.expiry.until', { date: formatExpiry(day, texts) })}
        </Typography>
      )}
    </Stack>
  );
}
