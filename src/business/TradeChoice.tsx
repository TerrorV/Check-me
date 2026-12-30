import { useId } from 'react';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import { useBusinessTexts } from './texts';
import { trades, type Trade } from './trades';

interface TradeChoiceProps {
  readonly trade: Trade | null;
  readonly onChange: (trade: Trade) => void;
}

/** “What do you do?” */
export function TradeChoice({ trade, onChange }: TradeChoiceProps) {
  const { t } = useBusinessTexts();
  const id = useId();
  return (
    <FormControl>
      <FormLabel id={id}>{t('business.trade')}</FormLabel>
      <RadioGroup aria-labelledby={id} aria-describedby={`${id}-hint`} value={trade} onChange={(_, value) => onChange(value as Trade)}>
        {trades.map((x) => (
          <FormControlLabel key={x} value={x} control={<Radio />} label={t(`business.trade.${x}`)} />
        ))}
      </RadioGroup>
      <FormHelperText id={`${id}-hint`} sx={{ mx: 0 }}>
        {t('business.trade.hint')}
      </FormHelperText>
    </FormControl>
  );
}
