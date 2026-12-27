import { useId } from 'react';
import Alert from '@mui/material/Alert';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import { useTexts } from '../i18n/context';
import type { HouseholdDocument } from './api';

type Access = HouseholdDocument['access'];

interface AccessChoiceProps {
  readonly kind: HouseholdDocument['kind'];
  readonly householdName: string;
  readonly value: Access;
  /** What it is now, if anyone else can have it already. */
  readonly before: Access | null;
  readonly onChange: (access: Access) => void;
}

/** Who may open a list or a store, and what that lets them do. */
export function AccessChoice({ kind, householdName, value, before, onChange }: AccessChoiceProps) {
  const { t } = useTexts();
  const id = useId();
  const choices = [
    { access: 'members', label: t('documents.access.members'), text: t('documents.access.members.text', { household: householdName }) },
    {
      access: 'link',
      label: t('documents.access.link'),
      text: t(kind === 'list' ? 'documents.access.link.list' : 'documents.access.link.store'),
    },
  ] as const;
  return (
    <FormControl fullWidth>
      <FormLabel id={id}>{t('documents.access')}</FormLabel>
      <RadioGroup aria-labelledby={id} value={value} onChange={(_, chosen) => onChange(chosen as Access)}>
        {choices.map(({ access, label, text }) => (
          <div key={access}>
            <FormControlLabel value={access} control={<Radio slotProps={{ input: { 'aria-describedby': `${id}-${access}` } }} />} label={label} />
            <FormHelperText id={`${id}-${access}`} sx={{ ml: 4, mt: 0, mb: 1, mr: 0, overflowWrap: 'anywhere' }}>
              {text}
            </FormHelperText>
          </div>
        ))}
      </RadioGroup>
      <div role="status">
        {before === 'link' && value === 'members' && <Alert severity="info">{t('documents.access.closes')}</Alert>}
      </div>
    </FormControl>
  );
}
