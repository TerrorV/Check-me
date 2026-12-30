import { useId, useState } from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import CheckRounded from '@mui/icons-material/CheckRounded';
import { useTexts } from '../i18n/context';
import { foodGroups, type FoodGroup, type InventoryApi } from './client';
import { describeFailure, type Problem } from './failures';
import { ProblemAlert } from './ProblemAlert';

interface FoodGroupDialogProps {
  readonly api: InventoryApi;
  /** The product, as it is in the basket. */
  readonly name: string;
  /** Null while nobody has said it. */
  readonly group: FoodGroup | null;
  readonly onSorted: (group: FoodGroup) => void;
  readonly onClose: () => void;
}

/** Says to which food group a product belongs; that counts for the whole household, and for earlier purchases too. */
export function FoodGroupDialog({ api, name, group, onSorted, onClose }: FoodGroupDialogProps) {
  const texts = useTexts();
  const { t } = texts;
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);

  const choose = async (chosen: FoodGroup): Promise<void> => {
    if (busy) {
      return;
    }
    setBusy(true);
    setProblem(null);
    const result = await api.setFoodGroup(name, chosen);
    setBusy(false);
    if (result.ok) {
      onSorted(chosen);
    } else {
      setProblem(describeFailure(result, texts));
    }
  };

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="xs" aria-labelledby={id}>
      <DialogTitle id={id} sx={{ overflowWrap: 'anywhere' }}>
        {t('inventory.basket.sort', { name })}
      </DialogTitle>
      <DialogContent sx={{ px: 1 }}>
        <List disablePadding aria-labelledby={id}>
          {foodGroups.map((x) => (
            <ListItem key={x} disablePadding>
              <ListItemButton selected={x === group} aria-current={x === group ? 'true' : undefined} onClick={() => void choose(x)}>
                <ListItemText primary={t(`inventory.basket.group.${x}`)} />
                {x === group && <CheckRounded />}
              </ListItemButton>
            </ListItem>
          ))}
        </List>
      </DialogContent>
      {problem !== null && <ProblemAlert problem={problem} sx={{ mx: 2 }} />}
      <DialogActions>
        <Button disabled={busy} onClick={onClose}>
          {t('common.cancel')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
