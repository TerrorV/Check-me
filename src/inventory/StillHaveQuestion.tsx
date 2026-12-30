import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import type { ForecastQuestion } from './client';
import type { OutlookActions } from './useOutlook';

const answers = ['enough', 'little', 'none'] as const;

interface StillHaveQuestionProps {
  readonly ask: ForecastQuestion;
  readonly outlook: OutlookActions;
  /** The question is the title already. */
  readonly labelledBy?: string;
}

/** The one question of the day, "Do you still have flour?". It need not be answered. */
export function StillHaveQuestion({ ask, outlook, labelledBy }: StillHaveQuestionProps) {
  const { t } = useTexts();
  return (
    <Box role="group" aria-labelledby={labelledBy ?? 'still-have'}>
      {labelledBy === undefined && (
        <Typography id="still-have" sx={{ px: 2, pt: 1, overflowWrap: 'anywhere' }}>
          {t('inventory.forecast.ask', { name: ask.name })}
        </Typography>
      )}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', px: 1, pb: 0.5 }}>
        {answers.map((answer) => (
          <Button key={answer} disabled={outlook.isBusy} onClick={() => void outlook.answer(ask, answer)}>
            {t(`inventory.forecast.ask.${answer}`)}
          </Button>
        ))}
      </Box>
    </Box>
  );
}
