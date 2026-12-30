import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import type { PeriodLength } from './client';
import { useInsightsTexts } from './insightsTexts';

const periodLengths: readonly PeriodLength[] = ['week', 'month'];
const spans = [3, 6, 12] as const;
export type Months = (typeof spans)[number];

/** What the charts compare, and how far back they go. */
export interface Periods {
  readonly by: PeriodLength;
  readonly months: Months;
}

interface PeriodChoiceProps {
  readonly value: Periods;
  readonly onChange: (value: Periods) => void;
}

export function PeriodChoice({ value, onChange }: PeriodChoiceProps) {
  const t = useInsightsTexts();
  const choice = { size: 'small', exclusive: true, color: 'primary' } as const;
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
      <ToggleButtonGroup {...choice} aria-label={t('insights.by')} value={value.by} onChange={(_, by: PeriodLength | null) => by !== null && onChange({ ...value, by })}>
        {periodLengths.map((x) => (
          <ToggleButton key={x} value={x} sx={{ textTransform: 'none' }}>
            {t(`insights.by.${x}`)}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <ToggleButtonGroup {...choice} aria-label={t('insights.span')} value={value.months} onChange={(_, months: Months | null) => months !== null && onChange({ ...value, months })}>
        {spans.map((x) => (
          <ToggleButton key={x} value={x} sx={{ textTransform: 'none' }}>
            {t('insights.span.months', { count: x })}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </Box>
  );
}

interface InsightsSectionProps {
  readonly id: string;
  readonly title: string;
  readonly level?: 'h2' | 'h3';
  /** What changed most, or what stands out. */
  readonly sentence?: string;
  /** What is counted. */
  readonly how?: string;
  readonly children?: ReactNode;
}

/** A part of the page, with what it says in a sentence above it. */
export function InsightsSection({ id, title, level = 'h2', sentence, how, children }: InsightsSectionProps) {
  return (
    <Stack component="section" spacing={1.5} aria-labelledby={id}>
      <div>
        <Typography id={id} variant="subtitle1" component={level}>
          {title}
        </Typography>
        {sentence !== undefined && <Typography sx={{ overflowWrap: 'anywhere' }}>{sentence}</Typography>}
        {how !== undefined && (
          <Typography variant="body2" color="text.secondary">
            {how}
          </Typography>
        )}
      </div>
      {children}
    </Stack>
  );
}

/** A button for what has no row yet. */
export function ShowAll({ count, onClick }: { readonly count: number; readonly onClick: () => void }) {
  const t = useInsightsTexts();
  return (
    <Box>
      <Button onClick={onClick}>{t('insights.showAll', { count })}</Button>
    </Box>
  );
}
