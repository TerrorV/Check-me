import { useId, useState } from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormLabel from '@mui/material/FormLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Typography from '@mui/material/Typography';
import { useSharedTexts } from '../i18n/context';
import type { Role } from './api';
import { useHouseholdTexts } from './householdTexts';

const choices = [
  { role: 'staff', name: 'household.staff', does: 'household.invite.as.staff' },
  { role: 'member', name: 'household.member', does: 'household.invite.as.member' },
] as const;

interface InviteRoleDialogProps {
  readonly problem: string | null;
  readonly busy: boolean;
  readonly onChoose: (role: Role) => void;
  readonly onClose: () => void;
}

/** Before an invitation to a business: what those who join will do. As staff, unless told otherwise: that shows them no prices. */
export function InviteRoleDialog({ problem, busy, onChoose, onClose }: InviteRoleDialogProps) {
  const { t: shared } = useSharedTexts();
  const t = useHouseholdTexts();
  const id = useId();
  const [role, setRole] = useState<Role>('staff');
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby={`${id}-title`}>
      <DialogTitle id={`${id}-title`}>{t('household.invite')}</DialogTitle>
      <DialogContent>
        <FormControl>
          <FormLabel id={`${id}-role`}>{t('household.invite.as')}</FormLabel>
          <RadioGroup aria-labelledby={`${id}-role`} value={role} onChange={(_, value) => setRole(value as Role)}>
            {choices.map((choice) => (
              <FormControlLabel
                key={choice.role}
                value={choice.role}
                control={<Radio />}
                label={
                  <>
                    {t(choice.name)}
                    <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
                      {t(choice.does)}
                    </Typography>
                  </>
                }
                sx={{ mt: 1 }}
              />
            ))}
          </RadioGroup>
        </FormControl>
        {problem !== null && <Alert severity="error">{problem}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{shared('common.cancel')}</Button>
        <Button variant="contained" disabled={busy} onClick={() => onChoose(role)}>
          {t('household.invite.create')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
