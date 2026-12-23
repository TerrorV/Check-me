import { useId } from 'react';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemText from '@mui/material/ListItemText';
import CheckRounded from '@mui/icons-material/CheckRounded';
import { useTexts } from '../i18n/context';
import { storeHash } from './route';
import type { StoreView } from './types';

interface SectionPickerProps {
  readonly store: StoreView;
  readonly itemName: string;
  /** Where the item is now; null when that is not known. */
  readonly currentId: string | null;
  readonly onPick: (sectionId: string) => void;
  readonly onClose: () => void;
}

/** Asks in which section of the store an item is; one tap answers. */
export function SectionPicker({ store, itemName, currentId, onPick, onClose }: SectionPickerProps) {
  const { t } = useTexts();
  const titleId = useId();
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby={titleId}>
      <DialogTitle id={titleId} sx={{ overflowWrap: 'anywhere' }}>
        {t('stores.place.title', { name: itemName })}
      </DialogTitle>
      <DialogContent sx={{ px: 1 }}>
        {store.sections.length === 0 ? (
          <DialogContentText sx={{ px: 2 }}>{t('stores.sections.none')}</DialogContentText>
        ) : (
          <List disablePadding aria-label={t('stores.sections')}>
            {store.sections.map((section) => (
              <ListItem key={section.id} disablePadding>
                <ListItemButton
                  selected={section.id === currentId}
                  aria-current={section.id === currentId ? 'true' : undefined}
                  onClick={() => onPick(section.id)}
                >
                  <ListItemText primary={section.name} sx={{ overflowWrap: 'anywhere' }} />
                  {section.id === currentId && <CheckRounded color="primary" />}
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        )}
      </DialogContent>
      <DialogActions>
        {store.sections.length === 0 && (
          <Button component="a" href={storeHash(store.id)}>
            {t('stores.place.addSections')}
          </Button>
        )}
        <Button onClick={onClose}>{t('common.cancel')}</Button>
      </DialogActions>
    </Dialog>
  );
}
