import { useId, useState } from 'react';
import FormControlLabel from '@mui/material/FormControlLabel';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import { useTexts } from '../i18n/context';
import { wantsQuestions, writeWantsQuestions } from './questions';

/** "No questions": whether "Do you still have flour?" may come up on this device. */
export function QuestionsSwitch({ householdId }: { readonly householdId: string | null }) {
  const { t } = useTexts();
  const id = useId();
  const [isOff, setIsOff] = useState(() => !wantsQuestions(householdId));
  return (
    <section aria-labelledby={`${id}-title`}>
      <Typography id={`${id}-title`} variant="subtitle1" component="h2">
        {t('inventory.forecast.title')}
      </Typography>
      <FormControlLabel
        control={
          <Switch
            checked={isOff}
            onChange={(_, checked) => {
              if (writeWantsQuestions(householdId, !checked)) {
                setIsOff(checked);
              }
            }}
            slotProps={{ input: { 'aria-describedby': `${id}-text` } }}
          />
        }
        label={t('inventory.forecast.noQuestions')}
      />
      <Typography id={`${id}-text`} variant="body2" color="text.secondary">
        {t('inventory.forecast.noQuestions.text')}
      </Typography>
    </section>
  );
}
