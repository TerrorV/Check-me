import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import PhotoCameraRounded from '@mui/icons-material/PhotoCameraRounded';
import PhotoLibraryRounded from '@mui/icons-material/PhotoLibraryRounded';
import { useTexts } from '../i18n/context';
import { preparePicture } from './preparePicture';
import { usePicture } from './usePicture';

interface PictureFieldProps {
  readonly name: string;
  /** The picture as it will be: the ID of the item's own, one that was chosen just now, or null for none. */
  readonly picture: string | Blob | null;
  readonly onChange: (picture: Blob | null) => void;
  /** A photo is being made smaller; it is not `picture` yet. */
  readonly busy: boolean;
  readonly onBusyChange: (busy: boolean) => void;
}

/** Takes, chooses, replaces or removes the picture of an item. */
export function PictureField({ name, picture, onChange, busy, onBusyChange }: PictureFieldProps) {
  const { t } = useTexts();
  const view = usePicture(picture);
  const [unreadable, setUnreadable] = useState(false);
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const isGone = useRef(false);
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);

  const picked = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const input = event.target;
    const file = input.files?.[0];
    if (file === undefined) {
      return;
    }
    setUnreadable(false);
    onBusyChange(true);
    const smaller = await preparePicture(file);
    input.value = ''; // so that the same file can be chosen again
    if (isGone.current) {
      return;
    }
    onBusyChange(false);
    if (smaller === null) {
      setUnreadable(true);
    } else {
      onChange(smaller);
    }
  };

  const hasPicture = picture !== null && view.state !== 'missing';
  return (
    <Box role="group" aria-label={t('picture.heading')} sx={{ mt: 1 }}>
      <Typography variant="body2" color="text.secondary" aria-hidden>
        {t('picture.heading')}
      </Typography>
      {view.state === 'ready' && hasPicture && (
        <Box
          component="img"
          src={view.url}
          alt={t('picture.of', { name })}
          sx={{ display: 'block', maxWidth: '100%', maxHeight: 160, objectFit: 'contain', borderRadius: 1, my: 1 }}
        />
      )}
      {view.state === 'unavailable' && hasPicture && (
        <Alert severity="info" sx={{ my: 1 }}>
          {t('picture.unavailable')}
        </Alert>
      )}
      {unreadable && (
        <Alert severity="error" sx={{ my: 1 }}>
          {t('picture.unreadable')}
        </Alert>
      )}
      <Box aria-live="polite">
        {busy && (
          <Stack direction="row" spacing={2} sx={{ alignItems: 'center', py: 1 }}>
            <CircularProgress size={20} aria-hidden />
            <Typography variant="body2">{t('picture.shrinking')}</Typography>
          </Stack>
        )}
      </Box>
      <Stack direction="row" useFlexGap spacing={1} sx={{ flexWrap: 'wrap', mt: 0.5 }}>
        <Button size="small" disabled={busy} startIcon={<PhotoCameraRounded />} onClick={() => cameraInput.current?.click()}>
          {t('picture.take')}
        </Button>
        <Button size="small" disabled={busy} startIcon={<PhotoLibraryRounded />} onClick={() => fileInput.current?.click()}>
          {t('picture.choose')}
        </Button>
        {hasPicture && (
          <Button size="small" color="error" disabled={busy} startIcon={<DeleteOutlineRounded />} onClick={() => onChange(null)}>
            {t('picture.remove')}
          </Button>
        )}
      </Stack>
      <input
        ref={cameraInput}
        type="file"
        hidden
        accept="image/*"
        capture="environment"
        aria-label={t('picture.fromCamera')}
        onChange={(e) => void picked(e)}
      />
      <input ref={fileInput} type="file" hidden accept="image/*" aria-label={t('picture.fromDevice')} onChange={(e) => void picked(e)} />
    </Box>
  );
}
