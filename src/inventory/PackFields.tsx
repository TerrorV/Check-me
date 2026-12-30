import { useId } from 'react';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { Unit } from '../store/types';
import type { StockItem } from './client';
import { useInsightsTexts } from './insightsTexts';
import { packUnits, type PackDraft, type PackProblems, type PackUnit } from './packSize';
import { unitText } from './stockFormat';

interface PackFieldsProps {
  readonly asked: PackUnit;
  readonly item: StockItem;
  readonly value: PackDraft;
  readonly problems?: PackProblems;
  readonly autoFocus?: boolean;
  readonly onChange: (value: PackDraft) => void;
}

/** "How much is in a pack?", with a field for the answer. */
export function PackFields({ asked, item, value, problems = {}, autoFocus, onChange }: PackFieldsProps) {
  const texts = useTexts();
  const t = useInsightsTexts();
  const id = useId();
  return (
    <Stack spacing={1} role="group" aria-labelledby={id}>
      <div>
        <Typography id={id} variant="subtitle2" component="p">
          {t(`insights.pack.${asked}`)}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
          {t('insights.pack.once', { name: item.name })}
        </Typography>
      </div>
      <Stack direction="row" sx={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 1 }}>
        <TextField
          size="small"
          label={texts.t('amount.quantity')}
          autoComplete="off"
          autoFocus={autoFocus}
          value={value.quantity}
          onChange={(e) => onChange({ ...value, quantity: e.target.value })}
          error={problems.quantity !== undefined}
          helperText={problems.quantity}
          sx={{ width: '8rem' }}
          slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 13 } }}
        />
        <ToggleButtonGroup
          exclusive
          size="small"
          aria-label={texts.t('amount.unit')}
          data-wrong={problems.unit !== undefined || undefined}
          value={value.unit}
          onChange={(_, unit: Unit | null) => unit !== null && onChange({ ...value, unit })}
        >
          {packUnits(item).map((unit) => (
            <ToggleButton key={unit} value={unit} sx={{ textTransform: 'none', px: 1.5 }}>
              {unitText(unit, 2, texts)}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Stack>
      {problems.unit !== undefined && (
        <Typography variant="body2" color="error" role="alert">
          {problems.unit}
        </Typography>
      )}
    </Stack>
  );
}
