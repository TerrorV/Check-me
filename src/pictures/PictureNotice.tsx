import Alert, { type AlertProps } from '@mui/material/Alert';
import Button from '@mui/material/Button';
import { useTexts } from '../i18n/context';
import type { PictureChange } from './usePictureKeeper';

interface PictureNoticeProps {
  readonly change: PictureChange;
  readonly onClose?: () => void;
  readonly sx?: AlertProps['sx'];
}

/** Says what became of a picture, with the way back or on; nothing while it is still being worked on. */
export function PictureNotice({ change, onClose, sx }: PictureNoticeProps) {
  const { t } = useTexts();
  const { name } = change;
  const button = (label: string, onClick: () => void) => (
    <Button color="inherit" size="small" onClick={onClick} sx={{ whiteSpace: 'nowrap' }}>
      {label}
    </Button>
  );
  const wraps = { overflowWrap: 'anywhere', ...sx } as const;
  switch (change.state) {
    case 'preparing':
    case 'saving':
      return null;
    case 'kept':
    case 'removed':
      return (
        <Alert severity="success" role="status" sx={wraps} action={change.undo === null ? undefined : button(t('picture.undo'), change.undo)}>
          {t(change.state === 'kept' ? 'picture.kept' : 'picture.removed', { name })}
          {change.undo === null && ` ${t('picture.noUndo')}`}
        </Alert>
      );
    case 'undone':
      return (
        <Alert severity="info" role="status" sx={wraps}>
          {t('picture.undone', { name })}
        </Alert>
      );
    case 'notSaved':
      return (
        <Alert severity="error" sx={wraps} action={button(t('common.tryAgain'), change.retry)}>
          {t('picture.notSaved')}
        </Alert>
      );
    case 'unreadable':
    case 'lost':
      return (
        <Alert severity={change.state === 'lost' ? 'warning' : 'error'} sx={wraps} onClose={onClose}>
          {t(change.state === 'lost' ? 'picture.lost' : 'picture.unreadable')}
        </Alert>
      );
  }
}
