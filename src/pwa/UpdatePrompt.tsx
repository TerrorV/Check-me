import { useSyncExternalStore } from 'react';
import Button from '@mui/material/Button';
import Snackbar from '@mui/material/Snackbar';
import { brand } from '../brand';
import { useTexts } from '../i18n/context';
import type { AppUpdates } from './appUpdates';

/** "New version" prompt: shown while a new version waits; Reload switches to it. */
export function UpdatePrompt({ updates }: { readonly updates: AppUpdates }) {
  const { t } = useTexts();
  const ready = useSyncExternalStore(
    (listener) => updates.subscribe(listener),
    () => updates.updateReady(),
  );

  return (
    <Snackbar
      open={ready}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      message={t('update.ready', { name: brand.name })}
      action={
        <>
          <Button color="inherit" size="small" onClick={() => updates.dismiss()}>
            {t('update.later')}
          </Button>
          <Button color="secondary" size="small" variant="contained" onClick={() => void updates.update()}>
            {t('update.reload')}
          </Button>
        </>
      }
    />
  );
}
